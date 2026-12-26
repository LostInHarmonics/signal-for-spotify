import Foundation
import AudioToolbox
import Accelerate

/// Slows music down while it plays.
///
/// Spotify only delivers songs at normal speed, so slowed sound falls behind. What has been heard from Spotify but not played yet waits here,
/// in memory only. When about five seconds have gathered, the page moves Spotify back a little. What Spotify then repeats is thrown away until the
/// exact place where the waiting sound ends comes past again; there the two are joined. So nothing is skipped or heard twice.
///
/// `feed` and `pull` run on the audio thread: no allocation, no blocking. Everything else runs on the engine's queue.
final class Slow {
    static let high = 5.0, floor = 1.2          // seconds waiting that ask for a move back, and what should be left just before the join
    static let look = 0.4                       // seconds of sound compared to find the join
    static let early = 0.3, late = 1.5          // how far the join may be from where it is expected
    /// How far Spotify should go back, in seconds.
    static func back(_ rate: Double) -> Double { max(2, (high - floor) / rate - 2) }

    let fs: Double, size: Int, mask: Int
    private let main: UnsafeMutablePointer<Float>, side: UnsafeMutablePointer<Float>    // interleaved stereo. Untouched pages cost no memory.
    private let n = UnsafeMutablePointer<Int>.allocate(capacity: 8)
    private var wr: Int { get { n[0] } set { n[0] = newValue } }           // frames written to and read from `main`, and written to `side`
    private var rd: Int { get { n[1] } set { n[1] = newValue } }
    private var aside: Int { get { n[2] } set { n[2] = newValue } }
    private var mode: Int { get { OSMemoryBarrier(); return n[3] } set { OSMemoryBarrier(); n[3] = newValue; OSMemoryBarrier() } }     // 0 gathering, 1 waiting for the join, 2 join at n[4]
    private var skip: Int { get { n[5] } set { n[5] = newValue } }         // frames to ignore after the listener jumped
    private var order: Int { get { OSMemoryBarrier(); return n[6] } set { OSMemoryBarrier(); n[6] = newValue; OSMemoryBarrier() } }    // from the queue: 1 start waiting, 2 forget everything
    private var missed: Int { get { n[7] } set { n[7] = newValue } }
    private var units: [AudioUnit?] = [nil, nil]          // keeps the pitch; lets it fall like a record
    private(set) var failure: UnitFailure?
    private(set) var rate = 1.0, keep = true
    var active: Bool { rate < 1 }
    var hold = false                                       // the listener paused
    private var primed = false, gate: Float = 0, using = 0, stamp = 0.0, asked = 0.0, tried = 0
    private let abl = AudioBufferList.allocate(maximumBuffers: 2)
    /// Stretching can raise peaks a little, so it plays 1 dB lower instead of cutting them off.
    static let trim: Float = 0.891

    init(_ fs: Double) {
        self.fs = fs; var p = 1; while Double(p) < 40 * max(fs, 8000) { p <<= 1 }; size = p; mask = p - 1
        main = calloc(p * 2, 4)!.assumingMemoryBound(to: Float.self); side = calloc(p * 2, 4)!.assumingMemoryBound(to: Float.self); n.initialize(repeating: 0, count: 8)
        for (i, kind) in [kAudioUnitSubType_NewTimePitch, kAudioUnitSubType_Varispeed].enumerated() { open(i, kind) }
    }
    deinit { for u in units { if let u { AudioUnitUninitialize(u); AudioComponentInstanceDispose(u) } }; Darwin.free(main); Darwin.free(side); n.deallocate(); Darwin.free(abl.unsafeMutablePointer) }

    private func open(_ i: Int, _ kind: OSType) {
        switch openUnit(kind, fs, Unmanaged.passUnretained(self).toOpaque(), { ref, _, _, _, frames, list in
            let s = Unmanaged<Slow>.fromOpaque(ref).takeUnretainedValue(), b = UnsafeMutableAudioBufferListPointer(list!)
            s.take(b[0].mData!.assumingMemoryBound(to: Float.self), b[1].mData!.assumingMemoryBound(to: Float.self), Int(frames)); return noErr
        }) { case .success(let u): units[i] = u; case .failure(let e): failure = e }
    }

    // ---- the engine's queue
    func set(_ r: Double, keep k: Bool) {
        let r = r.isFinite ? min(max(r, 0.5), 1) : 1; if r >= 1 || !active { flush(0) }; rate = failure == nil ? r : 1; keep = k
        if let u = units[0] { AudioUnitSetParameter(u, kNewTimePitchParam_Rate, kAudioUnitScope_Global, 0, Float(rate), 0) }
        if let u = units[1] { AudioUnitSetParameter(u, kVarispeedParam_PlaybackRate, kAudioUnitScope_Global, 0, Float(rate), 0) }
    }
    /// The listener went somewhere else. Spotify needs a moment, so what still arrives from before is ignored.
    func flush(_ seconds: Double = 0.12) { skip = Int(seconds * fs); order = 2 }
    var behind: Double { Double(max(0, wr - rd)) / fs }
    var waiting: Bool { mode != 0 || order == 1 }
    var gaps: Int { missed }
    /// How many joins were exact, how many were made by time alone, and how alike the last one was (1 is identical).
    private(set) var exact = 0, guessed = 0, alike = 0.0
    /// Seconds the page should move Spotify back, or nil while there is no need.
    var ask: Double? { active && !waiting && !hold && behind >= Self.high ? Self.back(rate) : nil }
    /// The page has moved Spotify back by this much.
    func moved(_ seconds: Double) { guard active, !waiting, seconds >= 1 else { return }; asked = seconds; tried = 0; order = 1 }

    /// Looks for the join. Called regularly; does nothing unless one is due. Returns true when it gave up on an exact match.
    @discardableResult func search() -> Bool {
        guard mode == 1 else { return false }
        let have = aside, len = Int(Self.look * fs), end = wr
        let from = max(0, Int((asked - Self.early) * fs) - len), last = Int((asked + Self.late) * fs), upto = min(have, last) - len      // where a match may start
        guard upto > from, upto - tried > Int(0.2 * fs) || have >= last else { return false }
        tried = upto
        let step = max(1, Int(fs / 6000)), tl = len / step, sl = (upto - from) / step + tl
        func mono(_ p: UnsafeMutablePointer<Float>, _ at: Int, _ m: Int) -> Float { let i = (at & m) * 2; return p[i] + p[i + 1] }
        var t = [Float](repeating: 0, count: tl), s = [Float](repeating: 0, count: sl)
        for i in 0..<tl { var v: Float = 0; for k in 0..<step { v += mono(main, end - len + i * step + k, mask) }; t[i] = v }
        for i in 0..<sl where from + (i + 1) * step <= have { var v: Float = 0; for k in 0..<step { v += mono(side, from + i * step + k, mask) }; s[i] = v }
        func dot(_ a: [Float]) -> Float { vDSP.sumOfSquares(a) }
        let et = dot(t); if et < 1e-7 * Float(tl) { return finish(Int(asked * fs) + len / 4, have, last) }     // silence has nothing to compare
        var c = [Float](repeating: 0, count: sl - tl + 1); vDSP_conv(s, 1, t, 1, &c, 1, vDSP_Length(c.count), vDSP_Length(tl))
        var e = vDSP.sumOfSquares(s[0..<tl]), best: Float = -1, at = 0
        for i in c.indices { let q = c[i] / max(sqrt(et * max(e, 1e-12)), 1e-9); if q > best { best = q; at = i }; if i + tl < sl { e += s[i + tl] * s[i + tl] - s[i] * s[i] } }
        guard best > 0.6 else { return finish(Int(asked * fs) + len / 4, have, last) }
        // The same again around the best place, now with every sample
        let mid = from + at * step, lo = max(0, mid - 3 * step), hi = min(upto, mid + 3 * step), fine = len
        var ft = [Float](repeating: 0, count: fine); for i in 0..<fine { ft[i] = mono(main, end - fine + i, mask) }
        let ef = dot(ft); var top: Float = -1, place = mid
        for j in lo...max(lo, hi) { var x: Float = 0, y: Float = 0; let b = j + len - fine; for i in 0..<fine { let v = mono(side, b + i, mask); x += v * ft[i]; y += v * v }; let q = x / max(sqrt(ef * y), 1e-9); if q > top { top = q; place = j } }
        // Music repeats itself. Only an all but perfect match is taken early; otherwise the best one in the whole stretch wins.
        guard top > 0.9998 || (have >= last && top > 0.8) else { return finish(Int(asked * fs) + len / 4, have, last) }
        exact += 1; alike = Double(top); n[4] = place + len; mode = 2; return false
    }
    /// No exact match: once the whole search is over, join where it should be.
    private func finish(_ at: Int, _ have: Int, _ last: Int) -> Bool { guard have >= last else { return false }; guessed += 1; n[4] = min(at, have); mode = 2; return true }

    // ---- the audio thread
    func feed(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ count: Int) {
        switch order {
        case 2: rd = wr; primed = false; gate = 0; order = 0; mode = 0
        case 1: aside = 0; order = 0; mode = 1
        default: break
        }
        if hold { return }
        var i = 0; if skip > 0 { let k = min(skip, count); skip -= k; i = k }
        if mode == 1 { while i < count, aside < size { let k = aside * 2; side[k] = l[i]; side[k + 1] = r[i]; aside += 1; i += 1 }; return }
        if mode == 2 {
            let at = n[4], x = min(480, at, max(0, wr - rd - 1))
            for k in 0..<x { let g = Float(k + 1) / Float(x + 1), a = ((wr - x + k) & mask) * 2, b = (at - x + k) * 2; main[a] += (side[b] - main[a]) * g; main[a + 1] += (side[b + 1] - main[a + 1]) * g }
            var j = at; while j < aside { put(side[j * 2], side[j * 2 + 1]); j += 1 }
            mode = 0
        }
        while i < count { put(l[i], r[i]); i += 1 }
    }
    @inline(__always) private func put(_ a: Float, _ b: Float) { if wr - rd >= size - 1 { return }; let k = (wr & mask) * 2; main[k] = a; main[k + 1] = b; wr += 1 }
    /// The next waiting frames in their original speed. Not private, so a test can compare them with the song.
    func take(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ count: Int) {
        let have = min(count, wr - rd); for i in 0..<have { let k = ((rd + i) & mask) * 2; l[i] = main[k]; r[i] = main[k + 1] }; rd += have
        if have < count { for i in have..<count { l[i] = 0; r[i] = 0 }; missed += count - have; primed = false }
    }
    func pull(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ count: Int) {
        let want = keep ? 0 : 1; if want != using { using = want; if let u = units[want] { AudioUnitReset(u, kAudioUnitScope_Global, 0) }; gate = 0 }
        if !primed && wr - rd >= Int(0.25 * fs) + count { primed = true; gate = 0 }
        guard primed, !(hold && gate <= 0), let u = units[using] else { memset(l, 0, count * 4); memset(r, 0, count * 4); return }
        abl[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(count * 4), mData: l); abl[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(count * 4), mData: r)
        var ts = AudioTimeStamp(); ts.mSampleTime = stamp; ts.mFlags = .sampleTimeValid; var fl = AudioUnitRenderActionFlags(); stamp += Double(count)
        if AudioUnitRender(u, &fl, &ts, 0, UInt32(count), abl.unsafeMutablePointer) != noErr { memset(l, 0, count * 4); memset(r, 0, count * 4); return }
        if let a = abl[0].mData, a != UnsafeMutableRawPointer(l) { memcpy(l, a, count * 4) }; if let b = abl[1].mData, b != UnsafeMutableRawPointer(r) { memcpy(r, b, count * 4) }
        let d = Float(1 / (0.02 * fs)); for i in 0..<count { gate = hold ? max(0, gate - d) : min(1, gate + d); l[i] *= gate * Self.trim; r[i] *= gate * Self.trim }
    }
}
