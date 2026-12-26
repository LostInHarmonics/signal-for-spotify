import Foundation
import CoreAudio

/// Fits sound made at one clock to a device with another: it reads a little faster or slower so that about `target` samples stay waiting.
/// Two devices never run at exactly the same speed; without this the sound would crackle every few minutes.
struct Follower {
    let ratio: Double, target: Double; private(set) var pos = 0.0, speed: Double, smooth: Double
    init(from: Double, to: Double, target: Double) { ratio = from / to; speed = ratio; self.target = target; smooth = target }
    /// Call once a block with how much is waiting. At most half a percent off, which can't be heard.
    mutating func tune(_ waiting: Double) { smooth += (waiting - smooth) * 0.05; speed = ratio * (1 + min(max((smooth - target) / target * 0.01, -0.005), 0.005)) }
}

/// Plays a second mix on another output device, for listening ahead on headphones. Fed on the audio thread of the first device.
final class CueOut {
    private let ring = Ring(15), id: AudioObjectID; private var proc: AudioDeviceIOProcID?, f: Follower, hist = [Float](repeating: 0, count: 8), frac = 0.0, primed = false; private let need: Int
    /// 0...1, glides. Never more than the music itself.
    var gain: Double = 0.7; private var now = 0.0
    init?(_ id: AudioObjectID, from fs: Double) {
        guard let hz = prop(id, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0.0), hz > 0, prop(id, kAudioDevicePropertyDeviceIsAlive, kAudioObjectPropertyScopeGlobal, UInt32(0)) == 1 else { return nil }
        self.id = id; need = Int(0.09 * fs); f = Follower(from: fs, to: hz, target: 0.09 * fs)
        let e = AudioDeviceCreateIOProcIDWithBlock(&proc, id, nil) { [unowned self] _, _, _, out, _ in self.fill(UnsafeMutableAudioBufferListPointer(out)) }; guard e == noErr, let proc else { return nil }; guard AudioDeviceStart(id, proc) == noErr else { AudioDeviceDestroyIOProcID(id, proc); return nil }
    }
    deinit { stop() }
    func stop() { if let p = proc { AudioDeviceStop(id, p); AudioDeviceDestroyIOProcID(id, p); proc = nil } }
    func feed(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) { for i in 0..<n { ring.push(l[i], r[i]) } }
    private func fill(_ o: UnsafeMutableAudioBufferListPointer) {
        for b in o { if let d = b.mData { memset(d, 0, Int(b.mDataByteSize)) } }; let waiting = ring.count; if !primed { guard waiting >= need else { return }; primed = true }; if waiting < 64 { primed = false; return }; f.tune(Double(waiting))
        guard let first = o.first else { return }; let split = o.count >= 2 && first.mNumberChannels == 1, ch = Int(first.mNumberChannels), n = Int(first.mDataByteSize) / 4 / max(ch, 1), a = first.mData?.assumingMemoryBound(to: Float.self), b = split ? o[1].mData?.assumingMemoryBound(to: Float.self) : nil
        for i in 0..<n {
            frac += f.speed; while frac >= 1 { frac -= 1; let v = ring.pop() ?? (0, 0); hist[0] = hist[2]; hist[1] = hist[3]; hist[2] = hist[4]; hist[3] = hist[5]; hist[4] = hist[6]; hist[5] = hist[7]; hist[6] = v.0; hist[7] = v.1 }
            now += (gain - now) * 0.001; let t = Float(frac); func cubic(_ c: Int) -> Float { let p0 = hist[c], p1 = hist[2 + c], p2 = hist[4 + c], p3 = hist[6 + c]; return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))) }
            let x = min(max(cubic(0) * Float(now), -1), 1), y = min(max(cubic(1) * Float(now), -1), 1); if split { a?[i] = x; b?[i] = y } else if ch == 1 { a?[i] = (x + y) / 2 } else { a?[i * ch] = x; a?[i * ch + 1] = y }
        }
    }
    /// Every device that can play sound, without hidden and private ones. The id is a hash, as in `describe`.
    static func devices() -> [(id: AudioObjectID, info: [String: Any])] {
        list(system, kAudioHardwarePropertyDevices).compactMap { d in
            var a = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreams, mScope: kAudioObjectPropertyScopeOutput, mElement: kAudioObjectPropertyElementMain), n: UInt32 = 0; guard AudioObjectGetPropertyDataSize(d, &a, 0, nil, &n) == noErr, n > 0, let uid = text(d, kAudioDevicePropertyDeviceUID), !uid.hasPrefix("local.signal.audio"), prop(d, kAudioDevicePropertyIsHidden, kAudioObjectPropertyScopeGlobal, UInt32(0)) != 1 else { return nil }
            return (d, describe(d, uid, prop(d, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0.0) ?? 0)) }
    }
}
