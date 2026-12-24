import Foundation
// Regression test for every sound stage. The same made-up signal goes through each stage at three sample rates, and what comes out is compared with golden.json.
//   golden <golden.json>            compares; any difference that could be heard fails
//   golden <golden.json> --write    keeps today's results as the new reference. Only after a change to the sound that is meant, and say so in the commit
// Each stage is also checked for: the same result whatever the size of a portion, silence staying silent, and recovering from broken input.
var bad = 0; func check(_ n: String, _ ok: Bool, _ note: String = "") { if !ok { bad += 1 }; print(ok ? "PASS" : "FAIL", n, note) }
typealias Run = (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int) -> Void
struct Stage { let name: String; var tolerance = 0.1, apart = -60.0;      // apart: the most two sizes of portion may differ, in dB
    let make: (Double) -> Run }

func eq(_ change: (inout Settings) -> Void) -> (Double) -> Run { var s = Settings(); s.enabled = true; change(&s); let t = s; return { fs in let p = Processor(fs); p.set(t); return { p.process($0, $1, $2) } } }
func studio(_ change: (inout StudioSettings) -> Void) -> (Double) -> Run { var s = StudioSettings(); s.on = true; change(&s); let t = s; return { fs in let x = Studio(fs); x.apply(t); return { x.run($0, $1, $2) } } }
func master(_ change: (inout MasterSettings) -> Void) -> (Double) -> Run { var s = MasterSettings(); s.on = true; change(&s); let t = s; return { fs in let x = Master(fs); x.apply(t); return { x.run($0, $1, $2) } } }
func desk(_ change: (inout DeskSettings) -> Void) -> (Double) -> Run { var s = DeskSettings(); s.on = true; change(&s); let t = s; return { fs in let x = Desk(fs); x.apply(t); return { x.run($0, $1, $2, flowing: true) } } }
let bands: [Settings.Band] = [.init(type: "lowshelf", freq: 90, gain: 5, q: 0.7), .init(type: "peak", freq: 420, gain: -3, q: 1.1), .init(type: "peak", freq: 3200, gain: 2.5, q: 0.9), .init(type: "highshelf", freq: 10000, gain: -2, q: 0.7)]
// Reverb, tape and wow are matched in loudness by looking at part of the time, so they may differ a little between sizes, far too little to hear
let stages: [Stage] = [
    Stage(name: "nothing", make: eq { _ in }),
    Stage(name: "equalizer", make: eq { $0.bands = bands; $0.preamp = -5 }),
    Stage(name: "crossfeed", make: eq { $0.crossfeed = 0.6 }),
    Stage(name: "31 bands", make: studio { s in s.graphic = true; for i in 0..<31 { s.bands[i] = i % 2 == 0 ? 4 : -4 } }),
    Stage(name: "stereo and mid/side", make: studio { $0.width = 1.4; $0.mid = [2, -1, 1]; $0.side = [-2, 1, 3] }),
    Stage(name: "reverb", apart: -30, make: studio { $0.reverb = 0.4; $0.decay = 2.5 }),
    Stage(name: "reverse reverb", tolerance: 0.3, apart: -30, make: studio { $0.reverse = 0.4 }),
    Stage(name: "tape", apart: -30, make: studio { $0.tape = 0.5 }),
    Stage(name: "wow and flutter", apart: -30, make: studio { $0.wow = 0.4; $0.flutter = 0.3 }),
    Stage(name: "compressor", make: master { $0.comp.on = true; $0.comp.threshold = -24; $0.comp.ratio = 3 }),
    Stage(name: "four bands", make: master { $0.multi = true; $0.bands = [.init(threshold: -30, ratio: 3, gain: -1), .init(threshold: -28, ratio: 2, gain: 0), .init(threshold: -26, ratio: 2, gain: 0), .init(threshold: -30, ratio: 4, gain: -2)] }),
    Stage(name: "dynamic equalizer", make: master { $0.dyn[0] = .init(on: true, freq: 3000, q: 1.5, threshold: -40, range: -8, attack: 5, release: 120) }),
    Stage(name: "limiter", make: master { $0.limit.on = true; $0.limit.ceiling = -6 }),
    Stage(name: "speakers in a room", make: master { $0.binaural = true }),
    Stage(name: "channel delay and level", make: master { $0.delayL = 1.3; $0.trimR = -2 }),
    Stage(name: "deck equalizer and filter", make: desk { $0.live.low = -12; $0.live.high = 3; $0.live.filter = 0.35 }),
    Stage(name: "deck echo and gate", make: desk { $0.liveFx.echo = 0.5; $0.liveFx.gate = 0.4; $0.liveFx.beat = 0.48 }),
    Stage(name: "deck flanger", make: desk { $0.liveFx.flanger = 0.6; $0.liveFx.beat = 0.48 }),
]

/// Half a second of silence, a rising tone, noise in bursts, two steady tones with a jump in level, clicks, and silence at the end.
func signal(_ fs: Double) -> ([Float], [Float]) {
    let n = Int(fs * 4); var l = [Float](repeating: 0, count: n), r = l, rnd = SplitMix(7), phase = 0.0
    for i in 0..<n { let t = Double(i) / fs; var a = 0.0, b = 0.0
        if t >= 0.5, t < 1.5 { phase += 2 * Double.pi * 30 * pow(600, t - 0.5) / fs; a = 0.4 * sin(phase); b = 0.4 * sin(phase + 0.7) }
        else if t >= 1.5, t < 2.2 { let on = Int(t * 20) % 2 == 0; a = rnd.next() * 0.35; b = rnd.next() * 0.35; if !on { a = 0; b = 0 } }
        else if t >= 2.2, t < 3 { let g = t < 2.6 ? 0.08 : 0.6; a = g * (sin(2 * Double.pi * 220 * t) + 0.5 * sin(2 * Double.pi * 3000 * t)) / 1.5; b = g * sin(2 * Double.pi * 330 * t) }
        else if t >= 3, t < 3.3 { if i % Int(fs / 20) == 0 { a = 0.8; b = -0.6 } }
        l[i] = Float(a); r[i] = Float(b) }
    return (l, r)
}
func through(_ run: Run, _ x: ([Float], [Float]), _ portion: Int) -> ([Float], [Float]) {
    var l = x.0, r = x.1; let n = l.count; l.withUnsafeMutableBufferPointer { a in r.withUnsafeMutableBufferPointer { b in var i = 0; while i < n { let k = min(portion, n - i); run(a.baseAddress! + i, b.baseAddress! + i, k); i += k } } }; return (l, r)
}
func db(_ v: Double) -> Double { v > 1e-12 ? 10 * log10(v) : -120 }
/// What comes out, in 34 numbers: the level of each channel in eight stretches of time, the level in nine octaves, and the peaks.
func print34(_ y: ([Float], [Float]), _ fs: Double) -> [Double] {
    var o: [Double] = []; for c in [y.0, y.1] { let m = c.count / 8; for k in 0..<8 { o.append(db(c[(k * m)..<((k + 1) * m)].reduce(0.0) { $0 + Double($1) * Double($1) } / Double(m))) } }
    for c in [y.0, y.1] { for f in [63.0, 125, 250, 500, 1000, 2000, 4000, 8000].prefix(8) { var q = Biquad.band(f, 1.4, fs), s = 0.0; for v in c { let w = q.left(Double(v)); s += w * w }; o.append(db(s / Double(c.count))) } }
    for c in [y.0, y.1] { let p = Double(c.reduce(Float(0)) { max($0, abs($1)) }); o.append(db(p * p)) }; return o.map { ($0 * 1000).rounded() / 1000 }
}

let file = CommandLine.arguments[1], write = CommandLine.arguments.contains("--write"), old = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: file)))) as? [String: [Double]] ?? [:], lock = NSLock(); var fresh: [String: [Double]] = [:], lines: [(Int, String, Bool, String)] = []
let rates = [44100.0, 48000, 96000], jobs = stages.indices.flatMap { s in rates.map { (s, $0) } }
DispatchQueue.concurrentPerform(iterations: jobs.count) { j in
    let (k, fs) = jobs[j], s = stages[k], x = signal(fs), name = "\(s.name) at \(Int(fs)) Hz"; var out: [(String, Bool, String)] = []
    let y = through(s.make(fs), x, 512), got = print34(y, fs)
    if !write { if let want = old[name], want.count == got.count { let off = zip(want, got).enumerated().filter { max($0.element.0, $0.element.1) > -75 }.map { ($0.offset, abs($0.element.0 - $0.element.1)) }.max { $0.1 < $1.1 } ?? (0, 0); out.append((name + ": sounds as before", off.1 <= s.tolerance, String(format: "largest difference %.3f dB", off.1))) } else { out.append((name + ": has a reference", false, "run with --write")) } }
    do { var worst = 0.0; for portion in [64, 256, 777, 2048] { let z = through(s.make(fs), x, portion); for i in stride(from: 0, to: y.0.count, by: 1) { worst = max(worst, Double(abs(z.0[i] - y.0[i])), Double(abs(z.1[i] - y.1[i]))) } }; out.append((name + ": the same in any portion", db(worst * worst) < s.apart, String(format: "differs by %.0f dB", db(worst * worst)))) }
    let quiet = through(s.make(fs), ([Float](repeating: 0, count: Int(fs)), [Float](repeating: 0, count: Int(fs))), 512), hush = Double(quiet.0.map(abs).max()!); out.append((name + ": silence stays silent", hush < 1e-5, String(format: "%.0f dB", db(hush * hush))))
    var broken = x; for i in 0..<64 { broken.0[Int(fs) + i] = i % 2 == 0 ? .nan : .infinity; broken.1[Int(fs) + i] = -.infinity }; let stage = s.make(fs), healed = through({ scrub($0, $1, $2); stage($0, $1, $2) }, broken, 512), late = Int(fs * 2.2); out.append((name + ": recovers from broken input", healed.0[late...].allSatisfy(\.isFinite) && healed.1[late...].allSatisfy(\.isFinite) && healed.0[late...].contains { abs($0) > 0.01 }, ""))
    let run = s.make(fs), t = DispatchTime.now().uptimeNanoseconds; _ = through(run, x, 256); let share = Double(DispatchTime.now().uptimeNanoseconds - t) / 1e9 / 4 * 100; out.append((name + ": fast enough", share < 40, String(format: "%.1f%% of the time there is", share)))
    lock.lock(); fresh[name] = got; for o in out { lines.append((j, o.0, o.1, o.2)) }; lock.unlock()
}
for l in lines.sorted(by: { $0.0 < $1.0 }) { check(l.1, l.2, l.3) }
if write { try! JSONSerialization.data(withJSONObject: fresh, options: [.sortedKeys]).write(to: URL(fileURLWithPath: file)); print("kept \(fresh.count) results") } else { check("no reference is left over", Set(old.keys) == Set(fresh.keys)) }
print(bad == 0 ? "golden: all fine" : "golden: \(bad) failed"); exit(bad == 0 ? 0 : 1)
