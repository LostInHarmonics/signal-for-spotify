// Checks the meters against signals generated here from the published descriptions:
// EBU Tech 3341 (2023) Table 1, EBU Tech 3342 (2023) Table 1, and known mathematical answers. The EBU's own audio files are not used.
import Foundation
setvbuf(stdout, nil, _IOLBF, 0)
var good = 0, bad = 0
func check(_ n: String, _ v: Double?, _ want: Double, _ up: Double, _ down: Double? = nil) { let d = down ?? up, ok = v.map { $0 - want <= up + 1e-9 && want - $0 <= d + 1e-9 } ?? false; if ok { good += 1 } else { bad += 1 }; print(ok ? "PASS" : "FAIL", n, v.map { String(format: "%.3f", $0) } ?? "nothing", String(format: "(want %.2f +%.2f/-%.2f)", want, up, d)) }
func yes(_ n: String, _ ok: Bool) { if ok { good += 1 } else { bad += 1 }; print(ok ? "PASS" : "FAIL", n) }
/// Tones one after another, phase running on, same signal in both channels. nil level = silence.
func tones(_ fs: Double, _ parts: [(Double, Double?)], _ hz: Double = 1000) -> [Float] { var out: [Float] = [], t = 0; for (sec, db) in parts { let a = db.map { pow(10, $0 / 20) } ?? 0; for _ in 0..<Int((sec * fs).rounded()) { out.append(Float(a * sin(2 * .pi * hz * Double(t) / fs))); t += 1 } }; return out }
func meter(_ fs: Double, _ x: [Float]) -> Meter { let m = Meter(fs); for v in x { m.feed(v, v) }; return m }

for fs in [44100.0, 48000, 96000] {
    let at = " @\(Int(fs))"
    var m = meter(fs, tones(fs, [(20, -23)])); check("3341-1 M" + at, m.momentary, -23, 0.1); check("3341-1 S" + at, m.short, -23, 0.1); check("3341-1 I" + at, m.integrated, -23, 0.1)
    m = meter(fs, tones(fs, [(20, -33)])); check("3341-2 M" + at, m.momentary, -33, 0.1); check("3341-2 S" + at, m.short, -33, 0.1); check("3341-2 I" + at, m.integrated, -33, 0.1)
    check("3341-3 I" + at, meter(fs, tones(fs, [(10, -36), (60, -23), (10, -36)])).integrated, -23, 0.1)
    check("3341-4 I" + at, meter(fs, tones(fs, [(10, -72), (10, -36), (60, -23), (10, -36), (10, -72)])).integrated, -23, 0.1)
    check("3341-5 I" + at, meter(fs, tones(fs, [(20, -26), (20.1, -20), (20, -26)])).integrated, -23, 0.1)
    do { let m = Meter(fs), x = tones(fs, (0..<5).flatMap { _ in [(1.34, Double?(-20)), (1.66, Double?(-30))] }); var lo = 99.0, hi = -99.0; for (i, v) in x.enumerated() { m.feed(v, v); if Double(i) > 3 * fs, let s = m.short { lo = min(lo, s); hi = max(hi, s) } }; check("3341-9 S lowest after 3 s" + at, lo, -23, 0.1); check("3341-9 S highest after 3 s" + at, hi, -23, 0.1) }
    do { let m = Meter(fs), x = tones(fs, (0..<25).flatMap { _ in [(0.18, Double?(-20)), (0.22, Double?(-30))] }); var lo = 99.0, hi = -99.0; for (i, v) in x.enumerated() { m.feed(v, v); if Double(i) > fs, let s = m.momentary { lo = min(lo, s); hi = max(hi, s) } }; check("3341-12 M lowest after 1 s" + at, lo, -23, 0.1); check("3341-12 M highest after 1 s" + at, hi, -23, 0.1) }
    var worst = 0.0; for i in 0..<20 { let v = meter(fs, tones(fs, [(Double(i) * 0.15, nil), (3, -23), (1, nil)])).shortMax ?? 0; if abs(v + 23) > abs(worst) { worst = v + 23 } }; check("3341-10 max S, worst of 20" + at, worst, 0, 0.1)
    worst = 0; for i in 0..<20 { let v = meter(fs, tones(fs, [(Double(i) * 0.02, nil), (0.4, -23), (1, nil)])).momentaryMax ?? 0; if abs(v + 23) > abs(worst) { worst = v + 23 } }; check("3341-13 max M, worst of 20" + at, worst, 0, 0.1)
    // 11 and 14 are one long signal of rising tones; the highest value so far must step up with each one.
    do { let m = Meter(fs); var w = 0.0; for i in 0..<20 { for v in tones(fs, [(Double(i) * 0.15, nil), (3, -38 + Double(i)), (3 - Double(i) * 0.15, nil)]) { m.feed(v, v) }; let e = (m.shortMax ?? 0) + 38 - Double(i); if abs(e) > abs(w) { w = e } }; check("3341-11 max S, worst of 20 steps" + at, w, 0, 0.1) }
    do { let m = Meter(fs); var w = 0.0; for i in 0..<20 { for v in tones(fs, [(Double(i) * 0.02, nil), (0.4, -38 + Double(i)), (0.4 - Double(i) * 0.02, nil)]) { m.feed(v, v) }; let e = (m.momentaryMax ?? 0) + 38 - Double(i); if abs(e) > abs(w) { w = e } }; check("3341-14 max M, worst of 20 steps" + at, w, 0, 0.1) }
    // True peak
    func peak(_ div: Double, _ amp: Double, _ deg: Double) -> Double { let n = Int(fs / 2), f = Int(fs / 100); return Meter.db(meter(fs, (0..<n).map { i in let e = min(1, Double(min(i, n - 1 - i)) / Double(f)); return Float(e * amp * sin(2 * .pi * Double(i) / div + deg * .pi / 180)) }).truePeak) }
    check("3341-15 true peak fs/4, 0 degrees" + at, peak(4, 0.5, 0), -6, 0.2, 0.4); check("3341-16 true peak fs/4, 45 degrees" + at, peak(4, 0.5, 45), -6, 0.2, 0.4); check("3341-17 true peak fs/6, 60 degrees" + at, peak(6, 0.5, 60), -6, 0.2, 0.4)
    check("3341-18 true peak fs/8, 67.5 degrees" + at, peak(8, 0.5, 67.5), -6, 0.2, 0.4); check("3341-19 true peak fs/4, 45 degrees, +3 dB" + at, peak(4, 1.41, 45), 3, 0.2, 0.4)
    // 20-23: made at 4 x fs with one louder, faster cycle in the middle, low-passed, then every 4th sample taken from 4 starting points.
    do { let n = Int(fs) / 5 * 4, mid = n / 2 / 24 * 24; var x = [Double](repeating: 0, count: n), ph = 0.0
        for i in 0..<n { let one = i >= mid && i < mid + 16; let e = min(1, Double(min(i, n - 1 - i)) / (fs * 0.04)); x[i] = e * (one ? 1.0 : 0.5) * sin(ph); ph += 2 * .pi / (one ? 16 : 24) }
        let T = 255, h = (0..<T).map { k -> Double in let t = Double(k - T / 2), c = 0.23, s = t == 0 ? 2 * c : sin(2 * .pi * c / 2 * 2 * t / 2) / (.pi * t); return s * (0.42 + 0.5 * cos(2 * .pi * t / Double(T)) + 0.08 * cos(4 * .pi * t / Double(T))) }, g = h.reduce(0, +)
        for o in 0..<4 { var y: [Float] = []; var i = o; while i < n { var v = 0.0; for k in 0..<T { let p = i - k + T / 2; if p >= 0 && p < n { v += h[k] * x[p] } }; y.append(Float(v / g)); i += 4 }; check("3341-\(20 + o) true peak of one fast cycle, offset \(o)" + at, Meter.db(meter(fs, y).truePeak), 0, 0.2, 0.4) } }
    // Loudness range
    check("3342-1 LRA" + at, meter(fs, tones(fs, [(20, -20), (20, -30)])).range, 10, 1); check("3342-2 LRA" + at, meter(fs, tones(fs, [(20, -20), (20, -15)])).range, 5, 1); check("3342-3 LRA" + at, meter(fs, tones(fs, [(20, -40), (20, -20)])).range, 20, 1)
    check("3342-4 LRA" + at, meter(fs, tones(fs, [(20, -50), (20, -35), (20, -20), (20, -35), (20, -50)])).range, 15, 1)
}
do { let m = meter(48000, tones(48000, [(20, -23)])); m.reset(); yes("reset forgets everything", m.integrated == nil && m.truePeak == 0 && m.seconds == 0 && m.momentary == nil && m.shortMax == nil) }
yes("too little sound gives no value instead of a zero", { let m = meter(48000, tones(48000, [(0.3, -23)])); return m.momentary == nil && m.integrated == nil && m.range == nil }())

// ---- clipping events
do { let fs = 48000.0, m = Meter(fs); m.clock = 1000; let q = [Float](repeating: 0, count: 24000), loud = (0..<480).map { Float(1.2 * sin(2 * .pi * 1000 * Double($0) / fs)) }
    for v in q + loud + q { m.feed(v, 0) }; yes("one burst is one event, left only", m.clips.total == 1 && m.clips.events[0].left && !m.clips.events[0].right); check("  its level, dBTP", Meter.db(Double(m.clips.events[0].peak)), 1.58, 0.1); check("  its time in the track", m.clips.events[0].at, 0.5, 0.01)
    for _ in 0..<300 { for v in loud + q { m.feed(v, v) } }; yes("the list stays at 200 while the count goes on (\(m.clips.events.count), \(m.clips.total))", m.clips.events.count == 200 && m.clips.total == 301)
    let ok = meter(fs, tones(fs, [(2, -0.1)])); yes("a tone at -0.1 dBFS is not a clip", ok.clips.total == 0) }

// ---- analyzer
func analyze(_ o: Analysis, _ fs: Double, _ sec: Double, _ f: (Int) -> (Double, Double)) -> (Analyzer, [String: Any]) { let a = Analyzer(fs); a.set(o); for i in 0..<Int(fs * sec) { let (x, y) = f(i); a.feed(Float(x), Float(y)) }; return (a, a.report()!) }
var on = Analysis(); on.on = true; on.sides = true; on.scope = true
let fs = 48000.0, w = { (f: Double, i: Int) in sin(2 * .pi * f * Double(i) / fs) }
do { let (a, r) = analyze(on, fs, 2) { (0.5 * w(997, $0), 0.5 * w(997, $0)) }; check("correlation of the same signal", a.correlation, 1, 0.001); check("width of mono", a.width, 0, 0.001); check("RMS of a -6 dBFS sine", (r["rms"] as! [Double])[0], -9.03, 0.1); check("peak", (r["pk"] as! [Double])[1], -6.02, 0.1); check("balance", r["bal"] as? Double, 0, 0.05)
    yes("side of a mono signal is empty", (r["side"] as! [Int]).max()! <= -1200); let t = (r["tones"] as! [[Double]])[0]; check("tone frequency", t[0], 997, 0.5); check("tone level", t[1], -6.02, 0.1); check("centroid of one tone", r["centroid"] as? Double, 997, 3); check("rolloff of one tone", r["rolloff"] as? Double, 997, 12); yes("scope has at most 256 pairs", (r["scope"] as! [Int]).count == 512) }
do { let (a, r) = analyze(on, fs, 2) { (0.5 * w(997, $0), -0.5 * w(997, $0)) }; check("correlation of opposite signals", a.correlation, -1, 0.001); check("width of opposite signals", a.width, 1, 0.001); yes("mid is empty", (r["mid"] as! [Int]).max()! <= -1200) }
do { var g = SystemRandomNumberGenerator(); let (a, _) = analyze(on, fs, 3) { _ in (Double.random(in: -0.5...0.5, using: &g), Double.random(in: -0.5...0.5, using: &g)) }; check("correlation of unrelated noise", a.correlation, 0, 0.05); check("width of unrelated noise", a.width, 0.5, 0.03); check("centroid of white noise is the middle of 20 Hz - 20 kHz", a.features().centroid, 10010, 700); check("rolloff of white noise", a.features().rolloff, 17003, 700) }
do { let (a, _) = analyze(on, fs, 2) { (0.5 * w(997, $0), 0.5 * cos(2 * .pi * 997 * Double($0) / fs)) }; check("correlation at 90 degrees", a.correlation, 0, 0.005) }
do { let (a, r) = analyze(on, fs, 1) { (0.5 * w(500, $0), 0) }; yes("one silent side has no correlation", a.correlation == nil); yes("  and no balance", r["bal"] is NSNull); check("  half width", a.width, 0.5, 0.01) }
do { let (a, r) = analyze(on, fs, 1) { (0.5 * w(500, $0), 0.25 * w(500, $0)) }; check("right 6 dB quieter", r["bal"] as? Double, -6.02, 0.06); check("  still fully correlated", a.correlation, 1, 0.001) }
yes("silence gives no numbers", { let (a, r) = analyze(on, fs, 1) { _ in (0, 0) }; return a.correlation == nil && a.width == nil && r["centroid"] is NSNull && (r["tones"] as! [[Double]]).isEmpty }())
// Mid and side: 500 Hz only in the middle, 3 kHz only at the sides
do { let (_, r) = analyze(on, fs, 1) { (0.25 * w(500, $0) + 0.125 * w(3000, $0), 0.25 * w(500, $0) - 0.125 * w(3000, $0)) }; let step = pow(1000.0, 1 / 239.0), at = { (f: Double) in Int((log(f / 20) / log(step)).rounded()) }, m = r["mid"] as! [Int], s = r["side"] as! [Int]; func top(_ v: [Int], _ f: Double) -> Double { Double(v[(at(f) - 2)...(at(f) + 2)].max()!) / 10 }
    check("mid holds 500 Hz (a Hann window may read 1.42 dB low between bins)", top(m, 500), -12.04, 0.1, 1.5); check("side holds 3 kHz", top(s, 3000), -18.06, 0.1, 1.5); yes("nothing leaks between them", top(m, 3000) < -90 && top(s, 500) < -90) }
// Every window reads a full-scale tone in the middle of a bin as 0 dBFS, at every size
var worst = 0.0, off: [String: Double] = [:]
for n in Analysis.sizes { for name in Analysis.windows { let hz = fs / Double(n), s = Spectrum(n, name); func level(_ bin: Double) -> Double { let x = (0..<n).map { Float(sin(2 * .pi * bin * Double($0) / Double(n) + 0.3)) }; x.withUnsafeBufferPointer { s.run($0.baseAddress!, $0.baseAddress!, n, 0) }; return 10 * log10(Double(s.mid.max()!)) }
    let k = Double(Int(997 / hz)); worst = max(worst, abs(level(max(8, k)))); if n == 4096 { off[name] = level(k + 0.5) } } }
check("level of a centred tone, worst of 36 window and size pairs", worst, 0, 0.001)
for (name, want) in ["rectangular": -3.92, "hann": -1.42, "hamming": -1.75, "blackman": -1.10, "blackman-harris": -0.83, "flattop": -0.01] { check("scalloping of \(name), tone between two bins", off[name], want, 0.03) }
yes("window gain is the mean of the window", Analysis.windows.allSatisfy { abs(Double(Window.make($0, 8192).reduce(0, +)) / 8192 - Window.gain($0)) < 1e-5 })
for n in [1024, 32768] { let s = Spectrum(n, "hann"), k = n / 16 + 3, x = (0..<n).map { Float(cos(2 * .pi * Double(k) * Double($0) / Double(n))) }; x.withUnsafeBufferPointer { s.run($0.baseAddress!, $0.baseAddress!, n, 0) }; yes("a tone lands in its own bin, size \(n)", s.mid.indices.max { s.mid[$0] < s.mid[$1] } == k) }
for f in [31.5, 440, 1234.5, 15000] { var o = on; o.fft = 32768; o.window = "blackman-harris"; let (_, r) = analyze(o, fs, 1) { (0.5 * w(f, $0), 0.5 * w(f, $0)) }; check("frequency read back at \(f) Hz", (r["tones"] as! [[Double]])[0][0], f, 0.1) }
// Smoothing keeps flat noise flat and spreads a tone
do { var o = on; o.smooth = 3; o.average = 2000; var g = SystemRandomNumberGenerator(); let a = Analyzer(fs); a.set(o); var r: [String: Any] = [:]; for _ in 0..<8192 { let v = Float.random(in: -0.5...0.5, using: &g); a.feed(v, v) }; for _ in 0..<100 { for _ in 0..<1920 { let v = Float.random(in: -0.5...0.5, using: &g); a.feed(v, v) }; r = a.report()! }; let s = (r["spec"] as! [Int]).map { Double($0) / 10 }, part = s[120..<235]; check("smoothed white noise is flat, spread in dB", part.max()! - part.min()!, 0, 2.5)
    let want = 10 * log10(1.0 / 12 * 0.375 * 8192 * pow(2 / (8192 * 0.5), 2))   // variance x mean squared window x size, scaled like the display
    check("  at the level its power predicts", part.reduce(0, +) / Double(part.count), want, 0.5) }
do { let a = Analyzer(fs); var o = on; o.fall = 20; a.set(o); for i in 0..<48000 { let v = Float(w(1000, i)); a.feed(v, v) }; let p = (a.report()!["spec"] as! [Int]).max()!; for _ in 0..<48000 { a.feed(0, 0) }; let q = (a.report()!["spec"] as! [Int]).max()!; check("fall rate, dB lost in 1 s at 20 dB/s", Double(p - q) / 10, 20, 0.2) }
do { let a = Analyzer(fs); a.set(on); for i in 0..<48000 { a.feed(Float(0.5 * w(500, i)), 0) }; _ = a.report(); for i in 0..<1920 { a.feed(Float(0.5 * w(500, i)), 0) }; let still = a.report()!["flux"] as! Double; for i in 0..<4096 { a.feed(Float(0.5 * w(500, i) + 0.3 * w(4000, i)), 0) }; let new = a.report()!["flux"] as! Double; yes("flux: steady tone \(still) stays under a new sound \(new)", still < 0.05 && new > 0.2) }
do { let a = Analyzer(fs); a.set(Analysis()); for _ in 0..<5000 { a.feed(0.1, 0.1) }; yes("switched off means nothing is worked out", a.report() == nil) }
do { let a = Analysis(["on": true, "fft": 5000, "window": "<script>", "smooth": 7, "average": -5, "fall": Double.infinity, "scope": "yes"]); yes("odd settings fall back to safe ones", a.fft == 4096 && a.window == "hann" && a.smooth == 0 && a.average == 0 && a.fall == 0 && !a.scope); yes("huge sizes are capped", Analysis(["fft": 1e12]).fft == 32768) }

// ---- boost and safe preamp
func S(_ pre: Double, _ b: [(String, Double, Double, Double)], _ x: Double = 0) -> Settings { Settings(enabled: true, preamp: pre, bands: b.map { .init(type: $0.0, freq: $0.1, gain: $0.2, q: $0.3) }, crossfeed: x) }
check("boost of a flat setting", S(0, []).maxBoost(fs).db, 0, 0.001); check("boost of one +6 dB peak", S(0, [("peak", 1000, 6, 1)]).maxBoost(fs).db, 6, 0.01); check("  and where", S(0, [("peak", 1000, 6, 1)]).maxBoost(fs).hz, 1000, 8)
check("two overlapping boosts add up", S(0, [("peak", 1000, 6, 1), ("peak", 1000, 6, 1)]).maxBoost(fs).db, 12, 0.01); check("cuts only never count as boost", S(0, [("peak", 1000, -6, 1)]).safePreamp(fs), 0, 0); check("full crossfeed can add", S(0, [], 1).maxBoost(fs).db, 1.24, 0.03)
for s in [S(0, [("peak", 1000, 6, 1), ("lowshelf", 100, 8, 0.7)], 0.6), S(-3, [("highshelf", 8000, 5.3, 0.7)]), S(6, [("peak", 60, 12, 4), ("peak", 80, 9, 2)], 1)] { var t = s; t.preamp = s.safePreamp(fs); let m = t.maxBoost(fs).db; yes(String(format: "safe preamp %.1f dB leaves %.2f dB at most", t.preamp, m), m <= 0.0001 && m > -0.12) }
check("boost shared with the page (see lab-tab/test)", S(-2, [("lowshelf", 105, 5.5, 0.7), ("peak", 2200, -3, 1.4), ("highshelf", 9000, 4, 0.7)], 0.4).maxBoost(fs).db, 4.086, 0.001)

// ---- processing: nothing may jump
func play(_ p: Processor, _ x: [Float], _ y: [Float]? = nil) -> ([Float], [Float]) { var a = x, b = y ?? x; a.withUnsafeMutableBufferPointer { q in b.withUnsafeMutableBufferPointer { z in var i = 0; while i + 512 <= q.count { p.process(q.baseAddress! + i, z.baseAddress! + i, 512); i += 512 } } }; return (a, b) }
func env(_ x: ArraySlice<Float>) -> Double { 20 * log10(max(1e-9, Double(x.map { abs($0) }.max() ?? 0))) }
do { let p = Processor(fs), x = tones(fs, [(0.512, -12)], 440); _ = play(p, x); var loud = S(-12, [("peak", 440, 12, 1)]); p.set(loud); _ = play(p, x); loud = S(0, []); p.set(loud); let y = play(p, x).0
    yes("no step when settings change: largest sample-to-sample move stays that of the tone", zip(y.dropFirst(), y).map { abs($0 - $1) }.max()! < 0.25 * 0.0577 * 1.3); check("  level afterwards", env(y[15000..<24000]), -12, 0.1) }
do { let p = Processor(fs); _ = play(p, tones(fs, [(0.512, -20)], 440)); p.set(S(-20, [])); let y = play(p, tones(fs, [(0.512, -20)], 440)).0; check("20 dB down: only half way after 25 ms", env(y[1100..<1300]), -24.7, 0.3); check("  there after 50 ms", env(y[3000..<6000]), -40, 0.1) }
do { let p = Processor(fs); p.fadeIn(); let y = play(p, tones(fs, [(0.512, -6)], 1000)).0; yes("a new device starts from silence", env(y[0..<48]) < -30); check("  and is at full level after 30 ms", env(y[1600..<4000]), -6, 0.1) }
do { let p = Processor(fs), x = tones(fs, [(10.24, -20)], 1000); p.set(S(-9, [("peak", 1000, 3, 1)], 0)); _ = play(p, x); check("loudness of processed against original", p.shared[1], -6, 0.1); var b = S(-9, [("peak", 1000, 3, 1)]); b.bypass = true; p.set(b); let y = play(p, x).0; check("bypass plays the original at the same loudness", env(y[40000..<60000]), -26, 0.1); b.bypass = false; p.set(b); check("  and back", env(play(p, x).0[40000..<60000]), -26, 0.1) }
do { let p = Processor(fs), x = tones(fs, [(10.24, -20)], 1000); p.set(S(0, [("peak", 1000, 6, 1)])); _ = play(p, x); var b = S(0, [("peak", 1000, 6, 1)]); b.bypass = true; p.set(b); check("bypass never turns the original up", env(play(p, x).0[40000..<60000]), -20, 0.1) }
do { let p = Processor(fs); p.set(S(6, [("peak", 1000, 12, 1)])); let y = play(p, tones(fs, [(0.512, -6)], 1000)).0; yes("too much gain is cut at full scale and counted (\(Int(p.shared[0])))", y.max()! <= 1 && p.shared[0] > 1000) }
do { let old = try! JSONDecoder().decode(Settings.self, from: #"{"enabled":true,"preamp":-3,"bands":[{"type":"peak","freq":100,"gain":1,"q":1,"on":true}],"crossfeed":1,"pitch":0,"auto":true}"#.data(using: .utf8)!); yes("messages from an older page still decode, unknown fields are ignored", old.bypass == nil && old.preamp == -3) }

// ---- cost
func cpu(_ f: () -> Void) -> Double { var a = timespec(), b = timespec(); clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &a); f(); clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &b); return Double(b.tv_sec - a.tv_sec) + Double(b.tv_nsec - a.tv_nsec) / 1e9 }
let noise = (0..<48000 * 20).map { _ in (Float.random(in: -0.7...0.7), Float.random(in: -0.7...0.7)) }
func cost(_ name: String, _ o: Analysis?) { let m = Meter(fs), a = Analyzer(fs); if let o { a.set(o) }; var bytes = 0; let t = cpu { for (i, v) in noise.enumerated() { m.feed(v.0, v.1); if o != nil { a.feed(v.0, v.1) }; if i % 1920 == 1919 { var r = m.report(); if let x = a.report(m.clips) { r["a"] = x }; bytes += (try? JSONSerialization.data(withJSONObject: r).count) ?? 0 } } }; print(String(format: "INFO %@: %.2f ms of CPU per second of sound (%.2f%% of one core), %.0f KB per second sent", name, t / 20 * 1000, t / 20 * 100, Double(bytes) / 20 / 1024)) }
cost("loudness only", nil); cost("default analysis", { var o = Analysis(); o.on = true; o.scope = true; return o }()); cost("heaviest analysis", { var o = on; o.fft = 32768; o.window = "flattop"; o.smooth = 12; o.average = 1000; o.fall = 20; return o }())
// Every rate a device can run at, with every display setting. Headphones in call mode use 24, 16 or 8 kHz.
for hz in [8000.0, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000, 176400, 192000] {
    let m = Meter(hz), p = Processor(hz); var st = Settings(); st.enabled = true; st.bands = [.init(type: "highshelf", freq: 18000, gain: 6, q: 0.7), .init(type: "peak", freq: 15000, gain: -6, q: 2)]; st.crossfeed = 0.5; st.pitch = 3; p.set(st)
    var kinds: [Analyzer] = []; for n in [1024, 8192, 32768] { for sm in [0, 3, 12] { var o = Analysis(); o.on = true; o.scope = true; o.sides = true; o.fft = n; o.smooth = sm; o.average = 200; o.fall = 20; let z = Analyzer(hz); z.set(o); kinds.append(z) } }
    let f = min(hz / 8, 5000), l = UnsafeMutablePointer<Float>.allocate(capacity: 512), r = UnsafeMutablePointer<Float>.allocate(capacity: 512); var at = 0, whole = true
    for _ in 0..<Int(hz * 1.2 / 512) { for i in 0..<512 { let v = Float(0.25 * sin(2 * .pi * f * Double(at) / hz)); at += 1; m.feed(v, v); for z in kinds { z.feed(v, v) }; l[i] = v; r[i] = v }; p.process(l, r, 512); for i in 0..<512 where !l[i].isFinite || !r[i].isFinite { whole = false } }
    let sp = m.report()["spec"] as! [Int], top = sp.indices.max { sp[$0] < sp[$1] }!, over = sp.indices.filter { 20 * pow(1000, Double($0) / 95) >= hz / 2 }
    check("\(Int(hz)) Hz: the loudest band is the tone", 20 * pow(1000, Double(top) / 95) / f, 1, 0.08); check("\(Int(hz)) Hz: nothing above half the rate", Double(over.filter { sp[$0] > -120 }.count), 0, 0); check("\(Int(hz)) Hz: every display setting reports", Double(kinds.filter { $0.report() != nil }.count), 9, 0); check("\(Int(hz)) Hz: processed sound stays valid", whole ? 1 : 0, 1, 0)
    l.deallocate(); r.deallocate()
}
print("\(good) passed, \(bad) failed"); exit(bad == 0 ? 0 : 1)
