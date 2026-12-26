import Foundation

/// Effects of one deck, each 0 (off) to 1.
struct FxSettings: Equatable {
    var echo = 0.0, reverb = 0.0, flanger = 0.0, gate = 0.0, beat = 0.5, echoBeats = 0.75, gateBeats = 0.5, flangerBeats = 16.0      // `beat`: seconds
    init() {}
    init(_ j: [String: Any]) {
        func n(_ k: String, _ a: Double, _ b: Double, _ d: Double) -> Double { guard let v = j[k] as? Double, v.isFinite else { return d }; return min(max(v, a), b) }
        echo = n("echo", 0, 1, 0); reverb = n("reverb", 0, 1, 0); flanger = n("flanger", 0, 1, 0); gate = n("gate", 0, 1, 0); beat = n("beat", 0.2, 2, 0.5); echoBeats = n("echoBeats", 0.125, 2, 0.75); gateBeats = n("gateBeats", 0.0625, 2, 0.5); flangerBeats = n("flangerBeats", 1, 64, 16)
    }
}

/// Echo, reverb, flanger and gate for one deck. Runs on the audio thread: no allocation. Amounts glide, so turning one on or off never clicks,
/// and an echo or reverb that is turned off still rings out.
final class Fx {
    let fs: Double; var want = FxSettings()
    private var echo = 0.0, reverb = 0.0, flanger = 0.0, gate = 0.0, level = 1.0, turn = 0.0, tail = 0, clock = 0.0
    private let delay: UnsafeMutablePointer<Float>, dLen: Int; private var dAt = 0
    private let sweep: UnsafeMutablePointer<Float>, sLen: Int; private var sAt = 0
    private static let combs = [1557, 1617, 1491, 1422], passes = [225, 556], spread = 23
    private let room: UnsafeMutablePointer<Float>, roomSize: Int; private let state = UnsafeMutablePointer<Double>.allocate(capacity: 8), at = UnsafeMutablePointer<Int>.allocate(capacity: 12), size = UnsafeMutablePointer<Int>.allocate(capacity: 12), start = UnsafeMutablePointer<Int>.allocate(capacity: 12)
    init(_ fs: Double) {
        self.fs = fs; dLen = Int(4 * fs); sLen = Int(0.02 * fs) + 4
        delay = calloc(dLen * 2, 4)!.assumingMemoryBound(to: Float.self); sweep = calloc(sLen * 2, 4)!.assumingMemoryBound(to: Float.self)
        var total = 0; for side in 0..<2 { for (i, n) in (Self.combs + Self.passes).enumerated() { let k = side * 6 + i, len = max(8, Int(Double(n + side * Self.spread) * fs / 44100)); size[k] = len; start[k] = total; at[k] = 0; total += len } }
        roomSize = total; room = calloc(total, 4)!.assumingMemoryBound(to: Float.self); state.initialize(repeating: 0, count: 8)
    }
    deinit { free(delay); free(sweep); free(room); state.deallocate(); at.deallocate(); size.deallocate(); start.deallocate() }
    var idle: Bool { want.echo == 0 && want.reverb == 0 && want.flanger == 0 && want.gate == 0 && echo < 1e-4 && reverb < 1e-4 && flanger < 1e-4 && gate < 1e-4 && tail <= 0 }
    /// Puts the gate's pulse on the beat: `s` seconds until the next one. `beats`: how many beats of a flanger sweep are already over then.
    func align(_ s: Double, _ beats: Double? = nil) { clock = -s; if let beats, want.beat > 0 { turn = ((beats - s / want.beat) / want.flangerBeats).truncatingRemainder(dividingBy: 1); if turn < 0 { turn += 1 } } }
    /// Changes the effects `samples` from now, exactly there.
    func later(_ s: FxSettings, _ samples: Int) { soon = s; wait = max(0, samples) }
    private var soon: FxSettings?, wait = 0

    private func hall(_ x: Double, _ side: Int) -> Double {
        var out = 0.0
        for c in 0..<4 { let k = side * 6 + c, p = start[k] + at[k], v = Double(room[p]); state[side * 4 + c] = v * 0.72 + state[side * 4 + c] * 0.28; room[p] = Float(x + state[side * 4 + c] * 0.86); at[k] = at[k] + 1 == size[k] ? 0 : at[k] + 1; out += v }
        for a in 4..<6 { let k = side * 6 + a, p = start[k] + at[k], v = Double(room[p]), y = v - out * 0.5; room[p] = Float(out + v * 0.5); at[k] = at[k] + 1 == size[k] ? 0 : at[k] + 1; out = y }
        return out
    }
    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        if let s = soon { if wait >= n { wait -= n } else { let w = wait; soon = nil; if w > 0 { run(l, r, w) }; want = s; run(l + w, r + w, n - w); return } }
        if idle { clock += Double(n) / fs; let t = turn + Double(n) / fs / max(0.05, want.beat * want.flangerBeats); turn = t - floor(t); return }
        if want.echo > 0 || want.reverb > 0 { tail = Int(9 * fs) } else { tail -= n }
        let turning = 1 / (max(0.05, want.beat * want.flangerBeats) * fs), step = min(dLen - 1, max(1, Int(want.beat * want.echoBeats * fs))), pulse = want.beat * want.gateBeats, k = 1 / (0.02 * fs), soft = 1 / (0.003 * fs)
        for i in 0..<n {
            echo += (want.echo - echo) * k; reverb += (want.reverb - reverb) * k; flanger += (want.flanger - flanger) * k; gate += (want.gate - gate) * k
            var x = Double(l[i]), y = Double(r[i])
            turn += turning; if turn >= 1 { turn -= 1 }
            if flanger > 1e-4 || want.flanger > 0 {
                sweep[sAt * 2] = Float(x); sweep[sAt * 2 + 1] = Float(y)
                let d = (0.0009 + 0.0032 * (1 - cos(2 * .pi * turn))) * fs, whole = Int(d), part = d - Double(whole), a = ((sAt - whole + sLen) % sLen) * 2, b = ((sAt - whole - 1 + sLen * 2) % sLen) * 2, m = flanger * 0.7
                x = x * (1 - m * 0.4) + (Double(sweep[a]) * (1 - part) + Double(sweep[b]) * part) * m; y = y * (1 - m * 0.4) + (Double(sweep[a + 1]) * (1 - part) + Double(sweep[b + 1]) * part) * m; sAt = sAt + 1 == sLen ? 0 : sAt + 1
            }
            clock += 1 / fs; var c = clock.truncatingRemainder(dividingBy: pulse); if c < 0 { c += pulse }
            level += ((c < pulse / 2 ? 1 : 1 - gate) - level) * soft * 1.5; if gate > 1e-4 || level < 0.9999 { x *= level; y *= level }
            let from = ((dAt - step + dLen) % dLen) * 2, ex = Double(delay[from]), ey = Double(delay[from + 1]); delay[dAt * 2] = Float(x * echo + ex * 0.58); delay[dAt * 2 + 1] = Float(y * echo + ey * 0.58); dAt = dAt + 1 == dLen ? 0 : dAt + 1
            let send = (x + y) * 0.5 * reverb * 0.16, p = hall(send, 0), q = hall(send, 1)
            l[i] = Float(x + ex * 0.65 + p); r[i] = Float(y + ey * 0.65 + q)
        }
    }
}

/// Compares when the drums hit on both decks, from the sound itself. Fed on the audio thread, read on the engine's queue.
/// Kicks are looked for in the bass and hats and snares in the treble; bass lines, pads and voices in between would only blur the picture.
final class Hits {
    static let rate = 400.0, span = 1600                      // steps a second, steps kept: 4 s
    private let data = UnsafeMutablePointer<Float>.allocate(capacity: span * 4), head = UnsafeMutablePointer<Int>.allocate(capacity: 1); private let per: Double
    private let f = UnsafeMutablePointer<Biquad>.allocate(capacity: 4); private var e = (0.0, 0.0, 0.0, 0.0), n = 0.0
    init(_ fs: Double) {
        per = fs / Self.rate; data.initialize(repeating: 0, count: Self.span * 4); head.pointee = 0; f.initialize(repeating: Biquad(), count: 4)
        f[0] = .eq("lowpass", 130, 0, 0.7, fs); f[1] = f[0]; f[2] = .eq("highpass", min(5000, fs * 0.3), 0, 0.7, fs); f[3] = f[2]
    }
    deinit { data.deallocate(); head.deallocate(); f.deallocate() }
    func clear() { head.pointee = 0; n = 0; e = (0, 0, 0, 0) }
    /// `a` the live deck, `b` the loop, both before their volume.
    @inline(__always) func feed(_ a: Double, _ b: Double) {
        let p = f[0].left(a), q = f[1].left(b), u = f[2].left(a), v = f[3].left(b); e.0 += p * p; e.1 += q * q; e.2 += u * u; e.3 += v * v; n += 1; if n < per { return }; n -= per
        let h = (head.pointee % Self.span) * 4; data[h] = Float(e.0); data[h + 1] = Float(e.1); data[h + 2] = Float(e.2); data[h + 3] = Float(e.3); e = (0, 0, 0, 0); OSMemoryBarrier(); head.pointee += 1
    }
    /// How suddenly one band gets louder at each step. `wide`: steps averaged first, long enough to cover a wave of that band.
    private func onsets(_ band: Int, _ h: Int, _ m: Int, _ wide: Int) -> [Double] {
        var x = (0..<m).map { Double(data[((h - m + $0) % Self.span) * 4 + band]) }; let top = max(1e-9, x.max()!)
        var run = 0.0; let raw = x; for i in 0..<m { run += raw[i]; if i >= wide { run -= raw[i - wide] }; x[i] = log10(max(0, run) / Double(wide) / top + 1e-3) }     // quieter than 30 dB below the loudest hit doesn't count
        var y = [Double](repeating: 0, count: m); for i in (wide + 4)..<m { y[i] = max(0, x[i] - x[i - 4]) }
        var z = y; for i in 2..<(m - 2) { z[i] = (y[i - 2] + 2 * y[i - 1] + 3 * y[i] + 2 * y[i + 1] + y[i + 2]) / 9 }
        let mean = z.reduce(0, +) / Double(m), power = sqrt(z.reduce(0) { $0 + ($1 - mean) * ($1 - mean) }); return power < 0.05 ? [] : z.map { ($0 - mean) / power }
    }
    /// Seconds the live deck is ahead of the loop, looking up to 90 ms either way, and how sure that is (0 to 1). Nil without enough sound.
    func compare() -> (ahead: Double, sure: Double)? {
        let h = head.pointee, m = Self.span - 60; guard h >= Self.span else { return nil }
        let reach = Int(0.09 * Self.rate); var c = [Double](repeating: 0, count: reach * 2 + 1), bands = 0.0
        for (x, y, wide) in [(0, 1, 6), (2, 3, 3)] {
            let a = onsets(x, h, m, wide), b = onsets(y, h, m, wide); if a.isEmpty || b.isEmpty { continue }; bands += 1
            for d in -reach...reach { var s = 0.0; for i in max(0, -d)..<min(m, m - d) { s += a[i] * b[i + d] }; c[d + reach] += s }
        }
        guard bands > 0 else { return nil }; for i in c.indices { c[i] /= bands }
        let best = c.indices.max { c[$0] < c[$1] }!; var fine = 0.0; if best > 0, best < c.count - 1 { let l = c[best - 1], r = c[best + 1], q = l - 2 * c[best] + r; if q < 0 { fine = (l - r) / (2 * q) } }
        return ((Double(best - reach) + fine) / Self.rate, max(0, min(1, c[best])))      // the loop's hits come `d` steps later, so the live deck is ahead by that much
    }
}
