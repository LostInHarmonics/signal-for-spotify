import Foundation
import Accelerate

/// What the page wants measured beyond loudness. Sent as {"analysis": {...}}; anything missing or out of range falls back to a safe value.
struct Analysis: Equatable {
    static let sizes = [1024, 2048, 4096, 8192, 16384, 32768], windows = ["hann", "hamming", "blackman", "blackman-harris", "flattop", "rectangular"], smoothings = [0, 3, 6, 12]
    var on = false               // nothing below is measured or sent while this is off
    var scope = false            // vectorscope points
    var sides = false            // mid and side spectra
    var fft = 8192
    var window = "hann"
    var smooth = 0               // 0, or n for 1/n octave
    var average = 0.0            // averaging time in ms, 0...5000
    var fall = 0.0               // fastest fall in dB per second, 0 = at once
    init() {}
    init(_ j: [String: Any]) {
        func num(_ k: String, _ a: Double, _ b: Double, _ d: Double) -> Double { guard let v = (j[k] as? NSNumber)?.doubleValue, v.isFinite else { return d }; return min(max(v, a), b) }
        on = j["on"] as? Bool ?? false; scope = j["scope"] as? Bool ?? false; sides = j["sides"] as? Bool ?? false
        let n = num("fft", 1024, 32768, 8192); fft = Self.sizes.min { abs(Double($0) - n) < abs(Double($1) - n) }!
        if let w = j["window"] as? String, Self.windows.contains(w) { window = w }
        let q = Int(num("smooth", 0, 12, 0)); smooth = Self.smoothings.contains(q) ? q : 0
        average = num("average", 0, 5000, 0); fall = num("fall", 0, 200, 0)
    }
}

/// Cosine-sum windows (periodic form). The first coefficient is also the coherent gain, which every level is divided by.
enum Window {
    static let terms: [String: [Double]] = ["rectangular": [1], "hann": [0.5, 0.5], "hamming": [0.54, 0.46], "blackman": [0.42, 0.5, 0.08], "blackman-harris": [0.35875, 0.48829, 0.14128, 0.01168],
                                            "flattop": [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368]]
    static func make(_ name: String, _ n: Int) -> [Float] { let t = terms[name] ?? terms["hann"]!; return (0..<n).map { i in var v = 0.0; for (k, a) in t.enumerated() { v += (k % 2 == 0 ? a : -a) * cos(2 * .pi * Double(k * i) / Double(n)) }; return Float(v) } }
    static func gain(_ name: String) -> Double { (terms[name] ?? terms["hann"]!)[0] }
}

/// Spectra of mid and side from one transform: mid goes in as the real part, side as the imaginary part, and symmetry separates them again.
final class Spectrum {
    let n: Int, window: String
    private let win: [Float], setup: FFTSetup, scale: Float, log2n: vDSP_Length
    private var re: [Float], im: [Float], zr: [Float], zi: [Float]
    /// Power per bin where a full-scale sine is 1. Index k is k * fs / n Hz.
    private(set) var mid: [Float], side: [Float]
    init(_ n: Int, _ window: String) {
        self.n = n; self.window = window; win = Window.make(window, n); log2n = vDSP_Length(n.trailingZeroBitCount); setup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))!
        let g = Float(2 / (Double(n) * Window.gain(window))); scale = g * g
        re = .init(repeating: 0, count: n); im = re; zr = re; zi = re; mid = .init(repeating: 0, count: n / 2); side = mid
    }
    deinit { vDSP_destroy_fftsetup(setup) }
    /// l and r: rings of `size` samples (a power of two); `at` is the next write position.
    func run(_ l: UnsafePointer<Float>, _ r: UnsafePointer<Float>, _ size: Int, _ at: Int) {
        let mask = size - 1, start = at - n + size
        for i in 0..<n { let p = (start + i) & mask, a = l[p], b = r[p], w = win[i] * 0.5; re[i] = (a + b) * w; im[i] = (a - b) * w }
        re.withUnsafeMutableBufferPointer { a in im.withUnsafeMutableBufferPointer { b in zr.withUnsafeMutableBufferPointer { c in zi.withUnsafeMutableBufferPointer { d in
            var x = DSPSplitComplex(realp: a.baseAddress!, imagp: b.baseAddress!); var y = DSPSplitComplex(realp: c.baseAddress!, imagp: d.baseAddress!); vDSP_fft_zop(setup, &x, 1, &y, 1, log2n, FFTDirection(FFT_FORWARD)) } } } }
        mid[0] = zr[0] * zr[0] * scale / 4; side[0] = zi[0] * zi[0] * scale / 4                         // 0 Hz has no mirror image
        for k in 1..<n / 2 {
            let j = n - k, a = zr[k], b = zi[k], c = zr[j], d = zi[j]
            let mr = (a + c) / 2, mi = (b - d) / 2, sr = (b + d) / 2, si = (c - a) / 2
            mid[k] = (mr * mr + mi * mi) * scale; side[k] = (sr * sr + si * si) * scale
        }
    }
}

/// Everything about the sound that is not loudness: spectra, stereo picture and tone. Holds the last 32,768 samples and nothing else.
final class Analyzer {
    static let points = 240, limit = 32768
    let fs: Double
    private(set) var options = Analysis()
    private let l: UnsafeMutablePointer<Float>, r: UnsafeMutablePointer<Float>; private var at = 0, since = 0, filled = 0
    private var main: Spectrum?, tone: Spectrum, avgMid: [Float] = [], avgSide: [Float] = [], shown: [String: [Double]] = [:], lastTone: [Float] = []
    private var pl: Float = 0, pr: Float = 0, ll = 0.0, rr = 0.0, lr = 0.0; private let keep: Double
    init(_ fs: Double) {
        self.fs = fs; keep = exp(-1 / (0.3 * fs)); tone = Spectrum(4096, "hann")
        l = .allocate(capacity: Self.limit); r = .allocate(capacity: Self.limit); l.initialize(repeating: 0, count: Self.limit); r.initialize(repeating: 0, count: Self.limit)
    }
    deinit { l.deallocate(); r.deallocate() }
    func set(_ o: Analysis) {
        if main == nil || main!.n != o.fft || main!.window != o.window { main = o.on ? Spectrum(o.fft, o.window) : nil }
        if o != options { avgMid = []; avgSide = []; shown = [:]; lastTone = [] }
        options = o
    }
    @inline(__always) func feed(_ a: Float, _ b: Float) {
        l[at] = a; r[at] = b; at = (at + 1) & (Self.limit - 1); since += 1
        pl = max(pl, abs(a)); pr = max(pr, abs(b))
        let x = Double(a), y = Double(b); ll = ll * keep + x * x; rr = rr * keep + y * y; lr = lr * keep + x * y                // the last 0.3 s, fading
    }

    /// Correlation of left and right: +1 the same, 0 unrelated, -1 opposite. Nil when a side is silent.
    var correlation: Double? { ll < 1e-7 || rr < 1e-7 ? nil : max(-1, min(1, lr / (ll * rr).squareRoot())) }
    /// Side level against mid and side together: 0 is mono, 0.5 is two unrelated channels, 1 is side only.
    var width: Double? { let m = max(0, ll + rr + 2 * lr).squareRoot(), s = max(0, ll + rr - 2 * lr).squareRoot(); return m + s < 1e-3 ? nil : s / (m + s) }

    private func db(_ p: Double) -> Double { p > 1e-14 ? 10 * log10(p) : -140 }
    /// 240 points from 20 Hz to 20 kHz. Without smoothing each point is the strongest bin in its range; with it, the mean power over 1/n octave.
    func curve(_ p: [Float], _ hz: Double, _ smooth: Int) -> [Double] {
        let top = p.count - 1, step = pow(1000.0, 1 / Double(Self.points - 1)); var sum: [Double] = []
        if smooth > 0 { sum = [0]; sum.reserveCapacity(p.count + 1); var s = 0.0; for v in p { s += Double(v); sum.append(s) } }
        let half = smooth > 0 ? pow(2, 0.5 / Double(smooth)) : step.squareRoot()
        return (0..<Self.points).map { i in
            let c = 20 * pow(step, Double(i)) / hz, lo = c / half, hi = c * half
            if c > Double(top) { return -140 }
            if hi - lo < 1 { let k = min(top - 1, Int(c)), t = c - Double(k); return db((Double(p[k]).squareRoot() * (1 - t) + Double(p[k + 1]).squareRoot() * t).squared) }
            let a = max(1, Int(lo.rounded(.up))), b = max(a, min(top, Int(hi)))
            if smooth > 0 { return db((sum[b + 1] - sum[a]) / Double(b - a + 1)) }
            var m: Float = 0; for k in a...b { m = max(m, p[k]) }; return db(Double(m))
        }
    }
    /// The clearest tones: local maxima, placed between bins by fitting a parabola to the levels in dB.
    func tones(_ p: [Float], _ hz: Double, _ count: Int = 6) -> [(hz: Double, db: Double)] {
        var out: [(Double, Double)] = []; let lo = max(2, Int(20 / hz)), hi = min(p.count - 2, Int(20000 / hz)); guard hi > lo else { return [] }
        for k in lo..<hi where p[k] > p[k - 1] && p[k] >= p[k + 1] && p[k] > 1e-8 { let a = db(Double(p[k - 1])), b = db(Double(p[k])), c = db(Double(p[k + 1])), q = a - 2 * b + c, d = q < 0 ? max(-0.5, min(0.5, 0.5 * (a - c) / q)) : 0; out.append(((Double(k) + d) * hz, b - 0.25 * (a - c) * d)) }
        out.sort { $0.1 > $1.1 }; var pick: [(hz: Double, db: Double)] = []
        for t in out where pick.count < count { if pick.allSatisfy({ abs(log2($0.hz / t.0)) > 1.0 / 12 }) { pick.append((t.0, t.1)) } }
        return pick
    }
    /// Centroid: power-weighted mean frequency. Rolloff: 85% of the power lies below it. Flux: how much of the spectrum is new since the last report.
    /// Always from a 4096-sample Hann window, so the numbers do not move when the display settings change.
    func features() -> (centroid: Double?, rolloff: Double?, flux: Double?) {
        tone.run(l, r, Self.limit, at); let hz = fs / 4096, a = Int(ceil(20 / hz)), b = min(2047, Int(20000 / hz)); var p = [Float](repeating: 0, count: 2048), sum = 0.0, by = 0.0
        for k in a...b { p[k] = tone.mid[k] + tone.side[k]; sum += Double(p[k]); by += Double(p[k]) * Double(k) * hz }
        guard sum > 1e-10 else { lastTone = []; return (nil, nil, nil) }
        var run = 0.0, roll = Double(b) * hz; for k in a...b { run += Double(p[k]); if run >= 0.85 * sum { roll = Double(k) * hz; break } }
        let m = p.map { $0.squareRoot() }, total = m.reduce(0) { $0 + Double($1) }; var up = 0.0
        if lastTone.count == m.count { for k in a...b { up += Double(max(0, m[k] - lastTone[k])) } }
        let flux = lastTone.count == m.count ? up / total : nil; lastTone = m
        return (by / sum, roll, flux)
    }

    /// Levels are whole tenths of a dB to keep messages small. Nil while switched off.
    func report(_ clips: ClipLog? = nil) -> [String: Any]? {
        guard options.on, let main else { return nil }
        let dt = Double(since) / fs, hz = fs / Double(main.n), step = max(1, since / 256); main.run(l, r, Self.limit, at)
        func settle(_ old: inout [Float], _ new: [Float]) -> [Float] {
            guard options.average > 0, dt > 0 else { return new }
            if old.count != new.count { old = new } else { let k = Float(exp(-dt * 1000 / options.average)); for i in 0..<new.count { old[i] = old[i] * k + new[i] * (1 - k) } }
            return old
        }
        func draw(_ name: String, _ p: [Float]) -> [Int] {
            var c = curve(p, hz, options.smooth)
            if options.fall > 0, let o = shown[name] { for i in c.indices { c[i] = max(c[i], o[i] - options.fall * dt) } }
            shown[name] = c; return c.map { Int(($0 * 10).rounded()) }
        }
        func r1(_ x: Double?, _ k: Double = 10) -> Any { x.map { ($0 * k).rounded() / k } ?? NSNull() }
        let m = settle(&avgMid, main.mid), s = settle(&avgSide, main.side), both = vDSP.add(m, s), f = features(), rl = (ll * (1 - keep)).squareRoot(), rr1 = (rr * (1 - keep)).squareRoot()
        var o: [String: Any] = ["fft": main.n, "window": main.window, "smooth": options.smooth, "hz": hz, "spec": draw("both", both), "tones": tones(both, hz).map { [($0.hz * 10).rounded() / 10, ($0.db * 10).rounded() / 10] },
                                "corr": r1(correlation, 100), "width": r1(width, 100), "pk": [r1(Meter.db(Double(pl))), r1(Meter.db(Double(pr)))], "rms": [r1(Meter.db(rl)), r1(Meter.db(rr1))],
                                "bal": r1(rl > 1e-5 && rr1 > 1e-5 ? 20 * log10(rr1 / rl) : nil), "centroid": r1(f.centroid, 1), "rolloff": r1(f.rolloff, 1), "flux": r1(f.flux, 1000)]
        if options.sides { o["mid"] = draw("mid", m); o["side"] = draw("side", s) }
        if options.scope { let n = min(256, since / step); var v = [Int](); v.reserveCapacity(n * 2); for i in 0..<n { let p = (at - (n - i) * step + 1 + Self.limit * 2) & (Self.limit - 1); v.append(Int((l[p] * 999).rounded())); v.append(Int((r[p] * 999).rounded())) }; o["scope"] = v }
        if let clips { o["clipList"] = clips.events.suffix(50).map { [($0.time * 1000).rounded(), ($0.at * 10).rounded() / 10, (Meter.db(Double($0.peak)) * 100).rounded() / 100, ($0.left ? 1 : 0) + ($0.right ? 2 : 0), $0.samples] } }
        since = 0; pl = 0; pr = 0; return o
    }
}
extension Double { var squared: Double { self * self } }
