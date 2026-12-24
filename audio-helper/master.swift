import Foundation
import Accelerate

struct MasterSettings: Equatable {
    struct Comp: Equatable { var on = false, threshold = -18.0, ratio = 2.0, attack = 15.0, release = 150.0, knee = 6.0, makeup = 0.0 }
    struct Band: Equatable { var threshold = -24.0, ratio = 2.0, gain = 0.0 }
    struct Dyn: Equatable { var on = false, freq = 3000.0, q = 1.5, threshold = -30.0, range = -6.0, attack = 5.0, release = 120.0 }
    struct Limit: Equatable { var on = false, ceiling = -1.0, release = 120.0 }
    var on = false, comp = Comp(), multi = false, bands = [Band](repeating: Band(), count: 4), splits = [120.0, 1000.0, 6000.0], dyn = [Dyn](repeating: Dyn(), count: 4), limit = Limit()
    var binaural = false, angle = 30.0, room = 0.25, delayL = 0.0, delayR = 0.0, trimL = 0.0, trimR = 0.0, mono = false, freeze = 0.0
    init() {}
    init(_ j: [String: Any]) {
        func n(_ o: [String: Any], _ k: String, _ a: Double, _ b: Double, _ d: Double) -> Double { guard let v = o[k] as? Double, v.isFinite else { return d }; return min(max(v, a), b) }
        on = j["on"] as? Bool ?? false; if let c = j["comp"] as? [String: Any] { comp = Comp(on: c["on"] as? Bool ?? false, threshold: n(c, "threshold", -60, 0, -18), ratio: n(c, "ratio", 1, 20, 2), attack: n(c, "attack", 0.1, 200, 15), release: n(c, "release", 10, 2000, 150), knee: n(c, "knee", 0, 24, 6), makeup: n(c, "makeup", 0, 12, 0)) }
        multi = j["multi"] as? Bool ?? false; if let l = j["bands"] as? [[String: Any]], l.count == 4 { bands = l.map { Band(threshold: n($0, "threshold", -60, 0, -24), ratio: n($0, "ratio", 1, 20, 2), gain: n($0, "gain", -12, 6, 0)) } }
        if let s = j["splits"] as? [Double], s.count == 3, s.allSatisfy(\.isFinite), s[0] < s[1], s[1] < s[2] { splits = [min(max(s[0], 40), 400), min(max(s[1], 450), 3000), min(max(s[2], 3500), 14000)] }
        if let l = j["dyn"] as? [[String: Any]] { for (i, d) in l.prefix(4).enumerated() { dyn[i] = Dyn(on: d["on"] as? Bool ?? false, freq: n(d, "freq", 30, 16000, 3000), q: n(d, "q", 0.3, 8, 1.5), threshold: n(d, "threshold", -70, 0, -30), range: n(d, "range", -18, 9, -6), attack: n(d, "attack", 0.5, 200, 5), release: n(d, "release", 10, 2000, 120)) } }
        if let l = j["limit"] as? [String: Any] { limit = Limit(on: l["on"] as? Bool ?? false, ceiling: n(l, "ceiling", -12, 0, -1), release: n(l, "release", 10, 2000, 120)) }
        binaural = j["binaural"] as? Bool ?? false; angle = n(j, "angle", 10, 80, 30); room = n(j, "room", 0, 1, 0.25); delayL = n(j, "delayL", 0, 20, 0); delayR = n(j, "delayR", 0, 20, 0); trimL = n(j, "trimL", -12, 0, 0); trimR = n(j, "trimR", -12, 0, 0); mono = j["mono"] as? Bool ?? false; freeze = n(j, "freeze", 0, 1, 0)
    }
    /// Anything that can make the sound louder brings the limiter with it.
    var guarded: Bool { limit.on || comp.on && comp.makeup > 0 || multi && bands.contains { $0.gain > 0 } || dyn.contains { $0.on && $0.range > 0 } || binaural || freeze > 0 }
}
extension Biquad {
    /// Lets one band through, 0 dB at its middle.
    static func band(_ f: Double, _ q: Double, _ fs: Double) -> Biquad { let w = 2 * Double.pi * min(f, fs * 0.45) / fs, al = sin(w) / (2 * q), a0 = 1 + al; return Biquad(b0: al / a0, b1: 0, b2: -al / a0, a1: -2 * cos(w) / a0, a2: (1 - al) / a0) }
    /// The phase of a fourth-order crossover without its split, so bands that were not split there still line up.
    static func allpass(_ f: Double, _ fs: Double) -> Biquad { let w = 2 * Double.pi * min(f, fs * 0.45) / fs, al = sin(w) / sqrt(2), a0 = 1 + al; return Biquad(b0: (1 - al) / a0, b1: -2 * cos(w) / a0, b2: 1, a1: -2 * cos(w) / a0, a2: (1 - al) / a0) }
}

/// Follows a level and says how much to turn down, in dB. The curve bends softly over the knee.
struct Squeeze {
    var over = 0.0; private var quiet = 0.0, up = 0.0, down = 0.0, threshold = 0.0, slope = 0.0, knee = 0.0
    mutating func set(_ t: Double, _ ratio: Double, _ attack: Double, _ release: Double, _ k: Double, _ fs: Double) { threshold = t; slope = 1 - 1 / ratio; knee = k; quiet = pow(10, (t - k / 2) / 20); up = 1 - exp(-1 / (attack / 1000 * fs)); down = 1 - exp(-1 / (release / 1000 * fs)) }
    /// `level`: linear peak. Returns the reduction in dB, 0 or less.
    @inline(__always) mutating func tick(_ level: Double) -> Double {
        if level <= quiet { over -= over * down; if over < 1e-6 { over = 0 }; return -over }        // below the knee nothing is asked for, so no logarithm is needed
        let x = 20 * log10(level) - threshold; let want = knee > 0 && abs(x) < knee / 2 ? slope * (x + knee / 2) * (x + knee / 2) / (2 * knee) : max(0, x) * slope
        over += (want - over) * (want > over ? up : down); return -over
    }
}

/// The last stage: dynamic EQ, multiband and normal compression, headphone simulation, channel tools and a limiter that looks ahead.
/// Runs on the audio thread; settings are picked up between blocks.
final class Master {
    let fs: Double; private var lock = os_unfair_lock(), next = MasterSettings(), fresh = false, set = MasterSettings()
    private var comp = Squeeze(), multi = [Squeeze](repeating: Squeeze(), count: 4), dyn = [Squeeze](repeating: Squeeze(), count: 4)
    private let f = UnsafeMutablePointer<Biquad>.allocate(capacity: 40)       // 0-3 dynamic bands, 4-9 crossover pairs, 10-11 phase, 12-23 the splits
    private let line: UnsafeMutablePointer<Double>, size: Int; private var at = 0          // channel delay and headphone paths
    private let ahead: Int, wait: UnsafeMutablePointer<Double>, need: UnsafeMutablePointer<Double>, box: UnsafeMutablePointer<Double>; private var pos = 0, sum = 0.0, held = 1.0, least = 1.0, leastAt = 0, falls = 0.0, tp = TruePeak()
    private var shadow = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0), dull = (0.0, 0.0), mix = (bin: 0.0, mono: 0.0, freeze: 0.0), lag = (l: 0.0, r: 0.0), gain = (l: 1.0, r: 1.0), lift = 1.0, bandGain = [1.0, 1.0, 1.0, 1.0]
    // the frozen moment
    private static let N = 4096; private let four = Fourier(12), past: UnsafeMutablePointer<Float>, mag: UnsafeMutablePointer<Float>, re: UnsafeMutablePointer<Float>, im: UnsafeMutablePointer<Float>, time: UnsafeMutablePointer<Float>, out: UnsafeMutablePointer<Float>, win: UnsafeMutablePointer<Float>; private var pAt = 0, frozen = false, oAt = 0, rnd = SplitMix(5)
    // what the page is told
    private(set) var turned = (comp: 0.0, limit: 0.0), bandsDown = [0.0, 0.0, 0.0, 0.0], dynNow = [0.0, 0.0, 0.0, 0.0]
    /// Samples of delay it adds. Always the same, so switching a part on or off never makes the sound jump.
    var delay: Int { ahead }
    /// Samples that had to be cut at full scale because the limiter was off.
    private(set) var cuts = 0
    init(_ fs: Double) {
        self.fs = fs; f.initialize(repeating: Biquad(), count: 40); size = Int(0.09 * fs); line = .allocate(capacity: size * 2); line.initialize(repeating: 0, count: size * 2); ahead = max(16, Int(0.004 * fs)); wait = .allocate(capacity: ahead * 2); wait.initialize(repeating: 0, count: ahead * 2); need = .allocate(capacity: ahead); need.initialize(repeating: 1, count: ahead); box = .allocate(capacity: ahead); box.initialize(repeating: 1, count: ahead); sum = Double(ahead)
        func room(_ n: Int) -> UnsafeMutablePointer<Float> { calloc(n, 4)!.assumingMemoryBound(to: Float.self) }; let N = Self.N; past = room(N * 2); mag = room(N); re = room(N / 2); im = room(N / 2); time = room(N); out = room(N * 2); win = room(N); for i in 0..<N { win[i] = Float(sqrt(0.5 - 0.5 * cos(2 * .pi * Double(i) / Double(N)))) }
    }
    deinit { f.deallocate(); line.deallocate(); wait.deallocate(); need.deallocate(); box.deallocate(); tp.free(); for p in [past, mag, re, im, time, out, win] { free(p) } }
    func apply(_ s: MasterSettings) { os_unfair_lock_lock(&lock); next = s; fresh = true; os_unfair_lock_unlock(&lock) }
    var report: [String: Any] { func r(_ x: Double) -> Double { (x * 10).rounded() / 10 }; return ["on": set.on, "comp": r(turned.comp), "limit": r(turned.limit), "bands": bandsDown.map(r), "dyn": dynNow.map(r), "guarded": set.guarded, "cuts": cuts] }

    private func take() {
        guard os_unfair_lock_trylock(&lock) else { return }; defer { os_unfair_lock_unlock(&lock) }; guard fresh else { return }; fresh = false; set = next
        comp.set(set.comp.threshold, set.comp.ratio, set.comp.attack, set.comp.release, set.comp.knee, fs); for i in 0..<4 { let speed = [40.0, 20, 10, 5][i]; multi[i].set(set.bands[i].threshold, set.bands[i].ratio, speed, speed * 8, 6, fs); let d = set.dyn[i]; dyn[i].set(d.threshold, 4, d.attack, d.release, 6, fs); f[i].take(.band(d.freq, d.q, fs)) }
        // each split is two filters in a row (24 dB an octave). Middle first, then both halves; every half also gets the phase of the split it doesn't go through
        for (k, hz) in [set.splits[1], set.splits[0], set.splits[2]].enumerated() { for j in 0..<2 { f[4 + k * 4 + j].take(.eq("lowpass", hz, 0, 0.7071, fs)); f[6 + k * 4 + j].take(.eq("highpass", hz, 0, 0.7071, fs)) } }
        f[20].take(.allpass(set.splits[2], fs)); f[21].take(.allpass(set.splits[0], fs)); falls = 1 - exp(-1 / (set.limit.release / 1000 * fs))
        if set.freeze > 0 && !frozen { capture() }; if set.freeze == 0 { frozen = false }
    }
    /// dB to a factor. Most of the time nothing is being turned down.
    @inline(__always) private func factor(_ dB: Double) -> Double { dB == 0 ? 1 : exp(dB * 0.11512925464970228) }
    @inline(__always) private func two(_ i: Int, _ x: (Double, Double)) -> (Double, Double) { (f[i + 1].left(f[i].left(x.0)), f[i + 1].right(f[i].right(x.1))) }
    /// A place in the past, worked out once for a whole block.
    private struct Tap { let w: Int, p: Double; init(_ samples: Double) { w = Int(samples); p = samples - Double(w) } }
    @inline(__always) private func back(_ t: Tap, _ c: Int) -> Double { var a = at - t.w; if a < 0 { a += size }; let b = a == 0 ? size - 1 : a - 1; return line[a * 2 + c] * (1 - t.p) + line[b * 2 + c] * t.p }
    @inline(__always) private func back(_ samples: Double, _ c: Int) -> Double { let w = Int(samples), p = samples - Double(w); var a = at - w; if a < 0 { a += size }; let b = a == 0 ? size - 1 : a - 1; return line[a * 2 + c] * (1 - p) + line[b * 2 + c] * p }

    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        take(); let k = 1 / (0.03 * fs), guarded = set.guarded, ceil = pow(10, (set.limit.on ? set.limit.ceiling : -0.3) / 20), makeup = set.comp.on ? pow(10, set.comp.makeup / 20) : 1, N = Self.N
        var most = (c: 0.0, l: 0.0), bd = [0.0, 0.0, 0.0, 0.0], dn = [0.0, 0.0, 0.0, 0.0]; let live = (0..<4).map { set.dyn[$0].on }, want = (0..<4).map { pow(10, set.bands[$0].gain / 20) }
        // a head about 17.5 cm wide: the far ear hears a speaker later and duller (Woodworth's delay, Brown and Duda's shadow)
        let th = set.angle * .pi / 180, itd = 0.0875 / 343 * (th + sin(th)) * fs, beta = 2 * 343 / 0.0875 / fs, near = 1 + cos(.pi / 2 - th), far = 1 + cos(.pi / 2 + th), norm = 1 / (1 + beta / 2)
        let late = Tap(itd), w0 = Tap(0.0071 * fs), w1 = Tap(0.0133 * fs), w2 = Tap(0.0213 * fs), w3 = Tap(0.0341 * fs), w4 = Tap(0.0079 * fs), w5 = Tap(0.0119 * fs), w6 = Tap(0.0233 * fs), w7 = Tap(0.0317 * fs)
        // the peak meter between samples only has to look where something could reach the ceiling
        let floor = guarded ? Float(ceil) : Float.greatestFiniteMagnitude, trim = (l: pow(10, set.trimL / 20), r: pow(10, set.trimR / 20)), wantLag = (l: set.delayL / 1000 * fs, r: set.delayR / 1000 * fs); var low = 1.0
        var sh = shadow; defer { shadow = sh }        // a local copy: the two ears change different parts of it at once
        for i in 0..<n {
            var x = (Double(l[i]), Double(r[i]))
            for d in 0..<4 where live[d] { let b = (f[d].left(x.0), f[d].right(x.1)), level = max(abs(b.0), abs(b.1)); let share = min(1, -dyn[d].tick(level) / 9), g = pow(10, set.dyn[d].range * share / 20) - 1; x.0 += b.0 * g; x.1 += b.1 * g; dn[d] = abs(set.dyn[d].range * share) > abs(dn[d]) ? set.dyn[d].range * share : dn[d] }
            if set.multi {
                var lo = two(4, x), hi = two(6, x); lo = (f[20].left(lo.0), f[20].right(lo.1)); hi = (f[21].left(hi.0), f[21].right(hi.1)); let b = [two(8, lo), two(10, lo), two(12, hi), two(14, hi)]; x = (0, 0)
                for q in 0..<4 { let v = b[q], d = multi[q].tick(max(abs(v.0), abs(v.1))); bandGain[q] += (want[q] - bandGain[q]) * k; let g = factor(d) * bandGain[q]; x.0 += v.0 * g; x.1 += v.1 * g; bd[q] = min(bd[q], d) }
            }
            if set.comp.on { let d = comp.tick(max(abs(x.0), abs(x.1))); lift += (makeup - lift) * k; let g = factor(d) * lift; x.0 *= g; x.1 *= g; most.c = min(most.c, d) } else { lift = 1 }
            // the last moment, for freezing
            past[pAt] = Float(x.0); past[N + pAt] = Float(x.1); pAt = pAt + 1 == N ? 0 : pAt + 1; mix.freeze += (set.freeze - mix.freeze) * k * 0.3
            if frozen || mix.freeze > 1e-4 { if oAt % (N / 4) == 0 { tone() }; let p = oAt % N, a = Double(out[p]), b = Double(out[N + p]); out[p] = 0; out[N + p] = 0; oAt += 1; x.0 = x.0 * (1 - mix.freeze) + a * mix.freeze; x.1 = x.1 * (1 - mix.freeze) + b * mix.freeze }
            at = at + 1 == size ? 0 : at + 1; line[at * 2] = x.0; line[at * 2 + 1] = x.1
            mix.bin += ((set.binaural ? 1 : 0) - mix.bin) * k
            if mix.bin > 1e-4 {
                func ear(_ same: Double, _ other: Double, _ a: inout Double, _ az: inout Double, _ b: inout Double, _ bz: inout Double) -> Double { let p = ((near + beta / 2) * same + (beta / 2 - near) * az - (beta / 2 - 1) * a) * norm; az = same; a = p; let q = ((far + beta / 2) * other + (beta / 2 - far) * bz - (beta / 2 - 1) * b) * norm; bz = other; b = q; return p + q }
                let lf = back(late, 0), rf = back(late, 1); var L = ear(x.0, rf, &sh.0, &sh.1, &sh.2, &sh.3), R = ear(x.1, lf, &sh.4, &sh.5, &sh.6, &sh.7)
                if set.room > 0 { let e = back(w0, 1) + 0.8 * back(w1, 0) + 0.6 * back(w2, 1) + 0.5 * back(w3, 0), g = back(w4, 0) + 0.8 * back(w5, 1) + 0.6 * back(w6, 0) + 0.5 * back(w7, 1); dull.0 += (e - dull.0) * 0.35; dull.1 += (g - dull.1) * 0.35; L += dull.0 * set.room * 0.4; R += dull.1 * set.room * 0.4 }
                let level = 0.5 / (1 + set.room * 0.25); x.0 += (L * level - x.0) * mix.bin; x.1 += (R * level - x.1) * mix.bin
            }
            mix.mono += ((set.mono ? 1 : 0) - mix.mono) * k; if mix.mono > 1e-4 { let m = (x.0 + x.1) / 2; x.0 += (m - x.0) * mix.mono; x.1 += (m - x.1) * mix.mono }
            lag.l += (wantLag.l - lag.l) * k * 0.2; lag.r += (wantLag.r - lag.r) * k * 0.2; if lag.l > 0.01 || lag.r > 0.01 { line[at * 2] = x.0; line[at * 2 + 1] = x.1; x = (back(max(0, lag.l), 0), back(max(0, lag.r), 1)) }
            gain.l += (trim.l - gain.l) * k; gain.r += (trim.r - gain.r) * k; x.0 *= gain.l; x.1 *= gain.r
            do {
                // the smallest gain needed over the next moments, then averaged over the same time: it arrives before the peak does, without a corner
                let t = tp.feed(Float(x.0), Float(x.1), floor), peak = max(abs(x.0), abs(x.1), Double(max(t.0, t.1))), g = guarded && peak > ceil ? ceil / peak : 1; need[pos] = g
                if g <= least { least = g; leastAt = pos } else if leastAt == pos { least = 1; for q in 0..<ahead where need[q] < least { least = need[q]; leastAt = q }; if least == 1 { leastAt = pos } }
                held = least < held ? least : held + (least - held) * falls; sum += held - box[pos]; box[pos] = held; let s = min(1, sum / Double(ahead)); let y = (wait[pos * 2], wait[pos * 2 + 1]); wait[pos * 2] = x.0; wait[pos * 2 + 1] = x.1; pos = pos + 1 == ahead ? 0 : pos + 1; x = (y.0 * s, y.1 * s); low = min(low, s)
            }
            if abs(x.0) > 1 || abs(x.1) > 1 { cuts += 1 }
            l[i] = Float(min(max(x.0, -1), 1)); r[i] = Float(min(max(x.1, -1), 1))
        }
        most.l = 20 * log10(max(low, 1e-6)); turned = (most.c, most.l); bandsDown = bd; dynNow = dn
    }
    private func capture() { let N = Self.N; for c in 0..<2 { for i in 0..<N { time[i] = past[c * N + (pAt + i) % N] * win[i] }; four.forward(time, re, im); for k in 1..<(N / 2) { mag[c * N / 2 + k] = hypotf(re[k], im[k]) }; mag[c * N / 2] = 0 }; frozen = true; oAt = 0; memset(out, 0, N * 8) }
    /// One more overlapping piece of the frozen moment, with new phases, so it lasts without repeating.
    private func tone() { let N = Self.N; let base = oAt; for c in 0..<2 { for k in 1..<(N / 2) { let a = Float(rnd.next() * .pi), m = mag[c * N / 2 + k]; re[k] = m * cosf(a); im[k] = m * sinf(a) }; re[0] = 0; im[0] = 0; four.back(re, im, time); for i in 0..<N { out[c * N + (base + i) % N] += time[i] * win[i] * 0.7 } } }
}

/// Looks at Spotify's untouched output. Music from a 16- or 24-bit file sits on a fixed grid of values; any change of volume, equalizer or sample rate moves it off.
/// So a full grid means the bits left Spotify unchanged. It says nothing about what macOS or the headphones do afterwards.
struct Exact {
    private var n = 0, on16 = 0, on24 = 0; private(set) var share16: Double?, share24: Double?
    @inline(__always) mutating func feed(_ x: Float) {
        let v = abs(x); guard v > 1e-4, v < 0.999 else { return }      // silence and full scale fit any grid
        n += 1; let a = Double(x) * 32768; if a == a.rounded() { on16 += 1 }; let b = Double(x) * 8388608; if b == b.rounded() { on24 += 1 }
        if n >= 60000 { share16 = Double(on16) / Double(n); share24 = Double(on24) / Double(n); n = 0; on16 = 0; on24 = 0 }
    }
    mutating func reset() { self = Exact() }
    /// "16", "24", "changed", or nil while there is too little sound to say.
    var verdict: String? { guard let a = share16, let b = share24 else { return nil }; return a > 0.999 ? "16" : b > 0.999 ? "24" : "changed" }
}
/// What is lost when both channels are played through one speaker, in dB for bass, middle and treble, and how alike the channels are (-1 to 1).
struct MonoCheck {
    private var f: [Biquad], e = [Double](repeating: 0, count: 9), n = 0; private let every: Int; private(set) var loss = [0.0, 0.0, 0.0], alike = 1.0, known = false
    init(_ fs: Double) { f = [.eq("lowpass", 200, 0, 0.7071, fs), .band(900, 0.35, fs), .eq("highpass", 4000, 0, 0.7071, fs)]; every = Int(fs / 2) }
    mutating func feed(_ l: Double, _ r: Double) {
        for i in 0..<3 { let a = f[i].left(l), b = f[i].right(r); e[i * 2] += (a * a + b * b) / 2; let m = (a + b) / 2; e[i * 2 + 1] += m * m }; e[6] += l * r; e[7] += l * l; e[8] += r * r; n += 1
        if n >= every { known = e[7] + e[8] > 1e-6 * Double(n); for i in 0..<3 { loss[i] = e[i * 2] > 1e-9 * Double(n) ? max(-40, 10 * log10(max(e[i * 2 + 1], 1e-12) / e[i * 2])) : 0 }; alike = e[7] * e[8] > 0 ? e[6] / sqrt(e[7] * e[8]) : 1; for i in e.indices { e[i] *= 0.3 }; n = Int(Double(n) * 0.3) }
    }
}
/// Sends test tones and a click through a copy of the whole chain, without playing them.
enum Bench {
    struct Tone { let hz: Double, gain: Double, thd: Double, noise: Double }
    /// Distortion in percent: thd counts harmonics 2 to 10, noise everything that isn't the tone.
    static func tone(_ hz: Double, _ fs: Double, _ run: (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int) -> Void) -> Tone {
        let p = 16, f = Fourier(p), N = f.n, bin = max(3, Int((hz / fs * Double(N)).rounded())), w = 2 * Double.pi * Double(bin) / Double(N), pre = Int(fs * 1.5) / 1024 * 1024, all = pre + N + 1024, amp = 0.5
        var l = (0..<all).map { Float(amp * sin(w * Double($0))) }, r = l; l.withUnsafeMutableBufferPointer { a in r.withUnsafeMutableBufferPointer { b in var i = 0; while i + 1024 <= all { run(a.baseAddress! + i, b.baseAddress! + i, 1024); i += 1024 } } }
        var x = (0..<N).map { l[pre + $0] }, re = [Float](repeating: 0, count: N / 2), im = re; f.forward(&x, &re, &im); func power(_ k: Int) -> Double { k > 0 && k < N / 2 ? Double(re[k] * re[k] + im[k] * im[k]) : 0 }
        let main = power(bin), total = (1..<(N / 2)).reduce(0.0) { $0 + power($1) }, harm = (2...10).reduce(0.0) { $0 + power(bin * $1) }; return Tone(hz: Double(bin) * fs / Double(N), gain: 10 * log10(max(main, 1e-30)) - 20 * log10(amp * Double(N)), thd: main > 0 ? sqrt(harm / main) * 100 : 0, noise: main > 0 ? sqrt(max(0, total - main) / main) * 100 : 0)
    }
    /// Seconds between a click going in and its loudest moment coming out.
    static func click(_ fs: Double, _ run: (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int) -> Void) -> Double { let all = Int(fs * 4) / 1024 * 1024, at = Int(fs) / 1024 * 1024; var l = [Float](repeating: 0, count: all); l[at] = 0.4; var r = l; l.withUnsafeMutableBufferPointer { a in r.withUnsafeMutableBufferPointer { b in var i = 0; while i + 1024 <= all { run(a.baseAddress! + i, b.baseAddress! + i, 1024); i += 1024 } } }; var top: Float = 0, best = at; for i in at..<all where abs(l[i]) > top { top = abs(l[i]); best = i }; return Double(best - at) / fs }
}
