import Foundation
// A pretend Spotify: a made-up song, played at normal speed, that can be moved. Moving takes a moment, like the real one.
var bad = 0
func check(_ n: String, _ ok: Bool, _ note: String = "") { if !ok { bad += 1 }; print(ok ? "PASS" : "FAIL", n, note) }
func song(_ fs: Double, _ sec: Double, loops: Bool) -> [Float] {
    var g = SystemRandomNumberGenerator(); let n = Int(fs * sec), beat = Int(fs * 0.46875); var hat = [Float](repeating: 0, count: beat); for i in 0..<beat { hat[i] = Float.random(in: -1...1, using: &g) * exp(-Float(i) / Float(fs) * 40) }
    return (0..<n).map { i in let t = Double(i) / fs, b = i % beat; let kick = sin(2 * .pi * 55 * Double(b) / fs) * exp(-Double(b) / fs * 12), note = [220.0, 261.6, 329.6, 392][(i / beat) % 4]
        let extra = loops ? 0 : 0.12 * sin(2 * .pi * (300 + 40 * sin(t * 0.7)) * t); return Float(0.4 * kick + 0.15 * sin(2 * .pi * note * t) + extra) + hat[b] * 0.1 }
}
/// Plays `sec` seconds at `rate`. Returns what came out of the waiting line at its original speed, in order.
func play(_ fs: Double, _ rate: Double, _ sec: Double, loops: Bool = false, gap: Double, stall: Double = 0, goesOn: Bool = false, tint: Bool = false) -> (out: [Float], song: [Float], joins: Int, guessed: Int, gaps: Int, most: Double, least: Double) {
    let x = song(fs, sec, loops: loops), s = Slow(fs); s.set(rate, keep: true)
    var pos = 0, jump: (at: Int, to: Int)?, clock = 0, out: [Float] = [], joins = 0, guessed = 0, most = 0.0, least = 99.0, owed = 0.0, started = false, still = 0, half = false; let n = 1024
    let a = UnsafeMutablePointer<Float>.allocate(capacity: 8192), b = UnsafeMutablePointer<Float>.allocate(capacity: 8192)
    while pos + n < x.count {
        if let j = jump, clock >= j.at { pos = j.to; jump = nil; still = goesOn ? 0 : Int(stall * fs); half = tint }
        if still > 0 { for i in 0..<n { a[i] = 0; b[i] = 0 }; still -= n } else { for i in 0..<n { a[i] = half && pos + i + 1 < x.count ? x[pos + i] * 0.9 + x[pos + i + 1] * 0.1 : x[pos + i]; b[i] = a[i] }; pos += n }; clock += n; s.feed(a, b, n)
        if !started && s.behind > 0.3 { started = true }
        if started { owed += Double(n) * rate; let k = Int(owed); owed -= Double(k); s.take(a, b, k); for i in 0..<k { out.append(a[i]) } }
        if clock % (n * 5) == 0 { if s.search() { guessed += 1 }; if jump == nil, let back = s.ask, Double(pos) / fs > back + 1 { s.moved(back); joins += 1; jump = (clock + Int((goesOn ? stall : 0) * fs) + Int(gap * fs), pos + Int(gap * 0.4 * fs) - Int(back * fs)) } }
        most = max(most, s.behind); if joins > 0 { least = min(least, s.behind) }
    }
    return (out, x, joins, guessed, s.gaps, most, least)
}
for (fs, rate, loops, gap) in [(48000.0, 0.8, false, 0.12), (44100, 0.5, false, 0.35), (48000, 0.95, false, 0.05), (48000, 0.7, true, 0.2), (96000, 0.6, false, 0.6)] {
    let r = play(fs, rate, rate > 0.9 ? 260 : 70, loops: loops, gap: gap); var worst: Float = 0, at = 0; for i in 0..<min(r.out.count, r.song.count) { let d = abs(r.out[i] - r.song[i]); if d > worst { worst = d; at = i } }
    check("\(Int(fs)) Hz at \(rate)×\(loops ? ", repeating beats" : ""): same as the song, sample for sample", worst < 1e-3 && r.joins > 1 && r.guessed == 0, String(format: "largest difference %.5f at %.2f s, %d joins, %.1f to %.1f s waiting", worst, Double(at) / fs, r.joins, r.least, r.most))
    check("  never ran dry", r.gaps == 0, "\(r.gaps)")
}
// After a move, the real Spotify can stand still for seconds while it loads (2.2 s measured with lossless songs). Nothing may be heard twice or left out.
for (rate, loops, stall) in [(0.84, false, 2.2), (0.84, true, 2.2), (0.5, false, 2.6), (0.75, true, 3.5), (0.9, false, 1.4)] {
    let r = play(48000, rate, rate > 0.85 ? 150 : 90, loops: loops, gap: 0.2, stall: stall); var worst: Float = 0, at = 0; for i in 0..<min(r.out.count, r.song.count) { let d = abs(r.out[i] - r.song[i]); if d > worst { worst = d; at = i } }
    check("Spotify stands still for \(stall) s, at \(rate)×\(loops ? ", repeating beats" : ""): same as the song", worst < 1e-3 && r.joins > 1 && r.guessed == 0, String(format: "largest difference %.5f at %.2f s, %d joins, %d by time, %.1f to %.1f s waiting", worst, Double(at) / 48000, r.joins, r.guessed, r.least, r.most))
    check("  never ran dry", r.gaps == 0, "\(r.gaps)")
}
// It can also keep playing the old place while it loads, and only then go back.
for (rate, loops, stall, tint) in [(0.84, false, 2.2, false), (0.72, false, 2.2, true), (0.72, true, 2.4, true), (0.5, false, 3.0, true), (0.9, false, 1.2, false)] {
    let r = play(48000, rate, rate > 0.85 ? 150 : 90, loops: loops, gap: 0.2, stall: stall, goesOn: true, tint: tint); var worst: Float = 0, at = 0; for i in 0..<min(r.out.count, r.song.count) { let d = abs(r.out[i] - r.song[i]); if d > worst { worst = d; at = i } }
    check("Spotify goes on for \(stall) s before it moves, at \(rate)×\(loops ? ", repeating beats" : "")\(tint ? ", converted again" : ""): same as the song", worst < (tint ? 0.06 : 1e-3) && r.joins > 1 && r.guessed == 0, String(format: "largest difference %.5f at %.2f s, %d joins, %d by time, %.1f to %.1f s waiting", worst, Double(at) / 48000, r.joins, r.guessed, r.least, r.most))
    check("  never ran dry", r.gaps == 0, "\(r.gaps)")
}
// The stretch itself
func stretch(_ rate: Double, _ keep: Bool) -> (hz: Double, db: Double, zero: Int) {
    let fs = 48000.0, s = Slow(fs); s.set(rate, keep: keep); let a = UnsafeMutablePointer<Float>.allocate(capacity: 8192), b = UnsafeMutablePointer<Float>.allocate(capacity: 8192); var o: [Float] = [], t = 0
    for _ in 0..<280 { for i in 0..<1024 { a[i] = Float(0.25 * sin(2 * .pi * 440 * Double(t) / fs)); b[i] = a[i]; t += 1 }; s.feed(a, b, 1024); s.pull(a, b, 1024); for i in 0..<1024 { o.append(a[i]) } }
    let y = Array(o[96000..<240000]); var c = 0; for i in 1..<y.count where y[i - 1] < 0 && y[i] >= 0 { c += 1 }
    return (Double(c) * fs / Double(y.count), 20 * log10(sqrt(y.reduce(0) { $0 + Double($1 * $1) } / Double(y.count))), s.gaps)
}
for r in [0.5, 0.8, 0.95] { let k = stretch(r, true), v = stretch(r, false); check("pitch kept at \(r)×", abs(k.hz - 440) < 2 && k.zero == 0, String(format: "%.1f Hz", k.hz)); check("  falls like a record when not kept", abs(v.hz - 440 * r) < 2, String(format: "%.1f Hz", v.hz)); check("  never louder", k.db < -15.05 && k.db > -17.5 && v.db < -15.05, String(format: "%.1f and %.1f dB, was -15.1", k.db, v.db)) }
do { let s = Slow(48000); s.set(0.8, keep: true); let a = UnsafeMutablePointer<Float>.allocate(capacity: 8192), b = UnsafeMutablePointer<Float>.allocate(capacity: 8192)
    var beat = 0, loud: Float = 0; func turn(_ n: Int) { loud = 0; for _ in 0..<n { for i in 0..<1024 { a[i] = Float(0.3 * sin(2 * .pi * 440 * Double(beat) / 48000)); b[i] = a[i]; beat += 1 }; s.feed(a, b, 1024); s.pull(a, b, 1024) }; for i in 0..<1024 { loud = max(loud, abs(a[i])) } }
    turn(200); let before = s.behind; s.hold = true; turn(100); check("pause: silent, and the place is kept", loud == 0 && abs(s.behind - before) < 0.06, String(format: "%.2f then %.2f s", before, s.behind))
    s.hold = false; turn(50); check("  goes on after it", loud > 0.1, "\(loud)"); s.flush(); turn(1); check("jump: nothing old is played", s.behind < 0.03 && loud == 0); s.set(1, keep: true); check("normal speed switches it off", !s.active) }
print(bad == 0 ? "ALL PASS" : "\(bad) FAILED"); exit(bad == 0 ? 0 : 1)
