import Foundation
import AVFoundation
var bad = 0; func check(_ n: String, _ ok: Bool, _ note: String = "") { if !ok { bad += 1 }; print(ok ? "PASS" : "FAIL", n, note) }
let fs = 48000.0
/// Nine seconds of a General MIDI instrument from macOS's own synthesizer, made without playing it.
func render(_ prog: UInt8, drums: Bool = false) -> [Float]? {
    let d = AudioComponentDescription(componentType: kAudioUnitType_MusicDevice, componentSubType: kAudioUnitSubType_DLSSynth, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0), e = AVAudioEngine(), m = AVAudioUnitMIDIInstrument(audioComponentDescription: d); e.attach(m); e.connect(m, to: e.mainMixerNode, format: nil)
    let f = AVAudioFormat(standardFormatWithSampleRate: fs, channels: 1)!; guard (try? e.enableManualRenderingMode(.offline, format: f, maximumFrameCount: 4800)) != nil, (try? e.start()) != nil else { return nil }; let ch: UInt8 = drums ? 9 : 0; m.sendProgramChange(prog, onChannel: ch)
    let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: 4800)!, notes: [UInt8] = drums ? [36, 42, 38, 42, 36, 46, 38, 49] : [48, 55, 60, 64, 67, 64, 60, 55]; var i = 0, out: [Float] = []
    for step in 0..<90 { if step % 3 == 0 { m.startNote(notes[i % 8], withVelocity: 100, onChannel: ch); if i > 1 { m.stopNote(notes[(i - 2) % 8], onChannel: ch) }; i += 1 }; guard (try? e.renderOffline(4800, to: b)) == .success else { return nil }; out += UnsafeBufferPointer(start: b.floatChannelData![0], count: 4800) }; e.stop(); return out
}
func hear(_ x: [Float]) -> (top: [(String, Double)], n: Int)? { guard let e = Ears(fs) else { return nil }; var s: [String: Double] = [:], n = 0; e.onHeard = { n += 1; for (k, v) in $0 { s[k, default: 0] += v } }; for v in x { e.feed(v, v) }; return (s.map { ($0.key, $0.value / Double(max(1, n))) }.sorted { $0.1 > $1.1 }, n) }
guard Ears(fs) != nil else { print("SKIP: macOS's sound classifier isn't available here"); exit(0) }
for (name, prog, drums, want) in [("piano", UInt8(0), false, "Piano"), ("acoustic guitar", 25, false, "Guitar"), ("distorted guitar", 30, false, "Guitar"), ("synth lead", 81, false, "Synthesizer"), ("trumpet", 56, false, "Brass"), ("drum kit", 0, true, "Drums")] {
    guard let x = render(prog, drums: drums) else { print("SKIP \(name): no synthesizer"); continue }; let h = hear(x)!; check("\(name) is heard as \(want)", h.top.first?.0 == want && h.n >= 3, h.top.prefix(3).map { "\($0.0) \(Int($0.1 * 100))%" }.joined(separator: ", ")) }
check("silence says nothing", hear([Float](repeating: 0, count: Int(fs * 6)))!.top.isEmpty)
do { let x = render(0) ?? [], t = Date(); _ = hear(x); print(String(format: "INFO listening uses %.2f%% of one core", Date().timeIntervalSince(t) / 9 * 100)) }
print(bad == 0 ? "ALL PASS" : "\(bad) FAILED"); exit(bad == 0 ? 0 : 1)
