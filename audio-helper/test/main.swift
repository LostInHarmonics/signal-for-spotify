import Foundation
var bad = 0
func check(_ n: String, _ v: Double, _ want: Double, _ tol: Double) { let ok = abs(v - want) <= tol; if !ok { bad += 1 }; print(ok ? "PASS" : "FAIL", n, String(format: "%.2f (want %.2f ±%.2f)", v, want, tol)) }
func sine(_ f: Double, _ db: Double, _ fs: Double, _ sec: Double) -> [Float] { let a = pow(10, db / 20); return (0..<Int(fs * sec)).map { Float(a * sin(2 * .pi * f * Double($0) / fs)) } }
func rms(_ x: ArraySlice<Float>) -> Double { 20 * log10(sqrt(x.reduce(0) { $0 + Double($1) * Double($1) } / Double(x.count))) }
func pitchOf(_ x: ArraySlice<Float>, _ fs: Double) -> Double { let a = Array(x); var c = 0; for i in 1..<a.count where a[i - 1] < 0 && a[i] >= 0 { c += 1 }; return Double(c) * fs / Double(a.count) }
func run(_ s: Settings, _ l: [Float], _ r: [Float], _ fs: Double) -> ([Float], [Float]) { let p = Processor(fs); p.set(s); var a = l, b = r; a.withUnsafeMutableBufferPointer { x in b.withUnsafeMutableBufferPointer { y in var i = 0; while i + 512 <= x.count { p.process(x.baseAddress! + i, y.baseAddress! + i, 512); i += 512 } } }; return (a, b) }
for fs in [44100.0, 48000, 96000] {
    let m = Meter(fs), x = sine(997, -23, fs, 6); for v in x { m.feed(v, v) }
    let r = m.report(); check("loudness of -23 dBFS stereo tone @\(Int(fs))", r["i"] as! Double, -23, 0.1); check("  crest factor of a sine", r["crest"] as! Double, 3.01, 0.1); check("  true peak", r["tp"] as! Double, -23, 0.1)
    let sp = r["spec"] as! [Int], top = sp.indices.max { sp[$0] < sp[$1] }!; check("  spectrum peak Hz", 20 * pow(1000, Double(top) / 95), 997, 60); check("  spectrum level", Double(sp[top]), -23, 2)
}
do { let fs = 48000.0, m = Meter(fs); let x = (0..<Int(fs * 2)).map { Float(sin(2 * .pi * 12000 * Double($0) / fs + .pi / 4)) }; for v in x { m.feed(v, v) }; check("inter-sample peak (samples peak at -3 dB)", m.report()["tp"] as! Double, 0, 0.6) }
do { let fs = 48000.0, m = Meter(fs); for v in sine(997, -20, fs, 20) + sine(997, -30, fs, 20) { m.feed(v, v) }; check("loudness range, 10 dB step", m.report()["lra"] as! Double, 10, 1); }
do { let fs = 48000.0, m = Meter(fs); for v in sine(997, -23, fs, 10) + [Float](repeating: 0, count: 480000) { m.feed(v, v) }; check("silence is gated out", m.report()["i"] as! Double, -23, 0.2) }
let fs = 48000.0, mid = 48000..<90000
for (t, f, g) in [("peak", 1000.0, 6.0), ("lowshelf", 60, -6), ("highshelf", 15000, 4)] { let probe = t == "peak" ? 1000.0 : t == "lowshelf" ? 25 : 19000; let x = sine(probe, -20, fs, 2); let y = run(Settings(enabled: true, bands: [.init(type: t, freq: f, gain: g, q: t == "peak" ? 1 : 0.707)]), x, x, fs).0; check("EQ \(t) \(g) dB at \(Int(probe)) Hz", rms(y[mid]) - rms(x[mid]), g, 0.7) }
do { let x = sine(300, -12, fs, 2), z = [Float](repeating: 0, count: x.count); let a = run(Settings(enabled: true, crossfeed: 1), x, z, fs), hi = run(Settings(enabled: true, crossfeed: 1), sine(8000, -12, fs, 2), z, fs); check("crossfeed leak at 300 Hz", rms(a.1[mid]) - rms(a.0[mid]), -9, 3.5); check("crossfeed leak at 8 kHz stays low", max(0, rms(hi.1[mid]) - rms(hi.0[mid]) + 20), 0, 0); let off = run(Settings(enabled: true), x, z, fs); check("everything off changes nothing", zip(off.0, x).map { abs(Double($0 - $1)) }.max()!, 0, 1e-6) }
for st in [-5.0, 3, 12] { let x = sine(440, -12, fs, 4), y = run(Settings(enabled: true, pitch: st), x, x, fs).0; check("pitch \(st) semitones", pitchOf(y[96000..<180000], fs), 440 * pow(2, st / 12), 3); check("  level kept", rms(y[96000..<180000]), rms(x[96000..<180000]), 1.5) }
do { let n = 48000 * 30, x = (0..<n).map { _ in Float.random(in: -0.3...0.3) }, t = Date(); _ = run(Settings(enabled: true, bands: (0..<12).map { .init(freq: 100 * Double($0 + 1), gain: 3) }, crossfeed: 1, pitch: 2), x, x, fs); print(String(format: "INFO full processing uses %.1f%% of one core", Date().timeIntervalSince(t) / 30 * 100)); let m = Meter(fs), t2 = Date(); for v in x { m.feed(v, v) }; print(String(format: "INFO metering uses %.1f%% of one core", Date().timeIntervalSince(t2) / 30 * 100)) }
// macOS's pitch unit: works, is missing, or can't take the format. Without it the rest of the chain must be untouched.
do {
    let good = Processor(48000); check("pitch unit is ready", good.pitchFailure == nil ? 1 : 0, 1, 0); check("  and says so", good.pitchReport["ready"] as! Bool ? 1 : 0, 1, 0)
    var none = Processor.timePitch; none.componentSubType = 0x6e6f6e65
    let gone = Processor(48000, unit: none); check("missing unit: step is find", gone.pitchFailure == UnitFailure(step: "find", code: 0) ? 1 : 0, 1, 0); check("  report names the step", (gone.pitchReport["step"] as? String) == "find" ? 1 : 0, 1, 0)
    let odd = Processor(-1); check("impossible sample rate fails with a step and macOS's number", odd.pitchFailure.map { $0.code != 0 && $0.step != "find" } == true ? 1 : 0, 1, 0)
    gone.set(Settings(enabled: true, preamp: -6, pitch: 5)); var a = sine(440, -12, 48000, 3), b = a
    a.withUnsafeMutableBufferPointer { x in b.withUnsafeMutableBufferPointer { y in var i = 0; while i + 512 <= x.count { gone.process(x.baseAddress! + i, y.baseAddress! + i, 512); i += 512 } } }
    check("  without it the sound keeps its pitch", pitchOf(a[48000..<96000], 48000), 440, 2); check("  and the preamp still works", rms(a[48000..<96000]), -21.01, 0.1); check("  and is not called active", gone.pitchReport["active"] as! Bool ? 1 : 0, 0, 0)
    good.set(Settings(enabled: true, pitch: 5)); var c = sine(440, -12, 48000, 1), d = c; c.withUnsafeMutableBufferPointer { x in d.withUnsafeMutableBufferPointer { y in var i = 0; while i + 512 <= x.count { good.process(x.baseAddress! + i, y.baseAddress! + i, 512); i += 512 } } }
    check("in use: active, nothing missed", good.pitchReport["active"] as! Bool && good.pitchReport["missed"] as! Int == 0 ? 1 : 0, 1, 0)
}
print(bad == 0 ? "ALL PASS" : "\(bad) FAILED"); exit(bad == 0 ? 0 : 1)
