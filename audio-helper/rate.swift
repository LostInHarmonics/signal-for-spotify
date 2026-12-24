import Foundation
import CoreAudio

/// Sets the output device to the sample rate of the music while it plays, and puts it back afterwards.
/// The old rate is also kept in a private file, so it is put back even if Signal Audio was stopped in between.
final class RateKeeper {
    struct Kept: Codable { let device: String, rate: Double }
    private let file: URL; private(set) var on = false, state = "off"; private var kept: Kept?, goal = 44100.0
    init(_ file: URL) { self.file = file; if let d = try? Data(contentsOf: file), let k = try? JSONDecoder().decode(Kept.self, from: d) { kept = k; restore() } }
    private static func find(_ uid: String) -> AudioObjectID? { list(system, kAudioHardwarePropertyDevices).first { text($0, kAudioDevicePropertyDeviceUID) == uid } }
    /// The rates a device offers, as ranges.
    static func offers(_ id: AudioObjectID) -> [AudioValueRange] {
        var a = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyAvailableNominalSampleRates, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), n: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(id, &a, 0, nil, &n) == noErr, n > 0 else { return [] }; var v = [AudioValueRange](repeating: AudioValueRange(), count: Int(n) / MemoryLayout<AudioValueRange>.size)
        return AudioObjectGetPropertyData(id, &a, 0, nil, &n, &v) == noErr ? v : []
    }
    /// The best rate a device can use for music at `goal`: the same, else an exact multiple, else nil (leave it alone).
    static func best(_ goal: Double, _ offers: [AudioValueRange]) -> Double? { for k in [1.0, 2, 4] where offers.contains(where: { $0.mMinimum <= goal * k + 0.5 && $0.mMaximum >= goal * k - 0.5 }) { return goal * k }; return nil }
    private static func change(_ id: AudioObjectID, _ hz: Double) -> Bool { var a = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyNominalSampleRate, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), v = hz; return AudioObjectSetPropertyData(id, &a, 0, nil, 8, &v) == noErr }
    private func remember(_ k: Kept?) { kept = k; if let k, let d = try? JSONEncoder().encode(k) { try? d.write(to: file, options: .atomic); try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path) } else { try? FileManager.default.removeItem(at: file) } }
    func set(_ on: Bool, _ goal: Double) { self.goal = goal.isFinite && goal >= 8000 && goal <= 384000 ? goal : 44100; guard on != self.on else { return }; self.on = on; if !on { restore(); state = "off" } }
    /// Call whenever playback or the output device changes.
    func follow(_ id: AudioObjectID, playing: Bool) {
        guard on else { return }; guard playing, id != 0, let uid = text(id, kAudioDevicePropertyDeviceUID) else { restore(); if state != "none" { state = "waiting" }; return }
        if let k = kept, k.device != uid { restore() }
        let now = prop(id, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0.0) ?? 0; guard let want = Self.best(goal, Self.offers(id)) else { state = "none"; return }
        if abs(now - want) < 1 { state = "matched"; return }
        if state == "matched" && kept != nil { state = "yours"; remember(nil); return }     // somebody chose another rate meanwhile: that is respected until playback starts again
        if state == "yours" { return }
        if Self.change(id, want) { remember(Kept(device: uid, rate: now)); state = "matched" } else { state = "refused" }
    }
    func restore() { guard let k = kept else { if state == "yours" { state = "waiting" }; return }; if let id = Self.find(k.device) { _ = Self.change(id, k.rate) }; remember(nil); state = "waiting" }
}
