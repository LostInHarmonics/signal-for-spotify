import Foundation
var bad = 0; func check(_ n: String, _ ok: Bool, _ note: String = "") { if !ok { bad += 1 }; print(ok ? "PASS" : "FAIL", n, note) }
let fs = 48000.0
/// A buzz at `hz` through two throat resonances.
func voice(_ hz: Double, _ peaks: [Double], _ n: Int) -> [Float] { var x = [Double](repeating: 0, count: n); for k in 1..<Int(9000 / hz) { let f = hz * Double(k), g = peaks.reduce(0.02) { $0 + exp(-pow((f - $1) / 140, 2)) }; for i in 0..<n { x[i] += g * sin(2 * .pi * f * Double(i) / fs + Double(k * k)) } }; let top = x.map { abs($0) }.max()!; return x.map { Float($0 / top * 0.5) } }
func run(_ f: Formant, _ x: [Float]) -> [Float] { var l = x, r = x; l.withUnsafeMutableBufferPointer { a in r.withUnsafeMutableBufferPointer { b in var i = 0; while i < x.count { let n = min(1000, x.count - i); f.run(a.baseAddress! + i, b.baseAddress! + i, n); i += n } } }; return l }
func part(_ x: ArraySlice<Float>, _ hz: Double) -> Double { var a = 0.0, b = 0.0; for (i, v) in x.enumerated() { let p = 2 * .pi * hz * Double(i) / fs; a += Double(v) * cos(p); b += Double(v) * sin(p) }; return sqrt(a * a + b * b) }
/// How far the balance of the notes is from a real voice at that pitch, in dB, over everything within 30 dB of the loudest note.
func off(_ x: ArraySlice<Float>, _ ideal: ArraySlice<Float>, _ hz: Double) -> Double { let ks = (1..<Int(5000 / hz)).map { Double($0) * hz }, p = ks.map { 20 * log10(part(x, $0) + 1e-6) }, q = ks.map { 20 * log10(part(ideal, $0) + 1e-6) }, a = p.max()!, b = q.max()!; let use = ks.indices.filter { q[$0] > b - 30 || p[$0] > a - 30 }; return use.reduce(0) { $0 + abs((p[$1] - a) - (q[$1] - b)) } / Double(use.count) }
do { let x = voice(150, [700, 1900], 96000), f = Formant(fs), y = run(f, x), d = f.delay; var worst: Float = 0; for i in 5000..<90000 { worst = max(worst, abs(y[i + d - 0] - x[i])) }; check("without a shift it only delays", worst < 2e-3, "\(worst)") }
for r in [1.26, 0.8] {
    // a voice shifted by a plain pitch shifter: notes and resonances both moved
    let x = voice(150 * r, [700 * r, 1900 * r], 144000), f = Formant(fs); f.ratio = r; let y = run(f, x), a = x[48000..<96000], b = y[48000..<96000]
    let real = voice(150 * r, [700, 1900], 144000)[48000..<96000], was = off(a, real, 150 * r), now = off(b, real, 150 * r); check(String(format: "shifted ×%.2f: sounds like the same throat again", r), now < was * 0.45, String(format: "%.1f dB off before, %.1f dB after", was, now))
    let on = (1..<30).reduce(0.0) { $0 + part(b, Double($1) * 150 * r) }, off = (1..<30).reduce(0.0) { $0 + part(b, (Double($1) + 0.5) * 150 * r) }; check("  and the notes stay", on > off * 25); let e = { (s: ArraySlice<Float>) in 10 * log10(s.reduce(0) { $0 + Double($1) * Double($1) } / Double(s.count)) }; check("  at about the same level", abs(e(b) - e(a)) < 1.5, String(format: "%.1f dB", e(b) - e(a))) }
do { let f = Formant(fs), t = Date(); f.ratio = 1.2; _ = run(f, voice(200, [800], 480000)); print(String(format: "INFO uses %.1f%% of one core", Date().timeIntervalSince(t) / 10 * 100)) }
print(bad == 0 ? "ALL PASS" : "\(bad) FAILED"); exit(bad == 0 ? 0 : 1)
