import Foundation
// Real analysis of made-up sound, 25 reports a second. usage: frames <sample rate> (a sweep) | frames music (chords, noise hits and a few overs)
@main struct Frames {
    static func main() { let out = CommandLine.arguments[1] == "music" ? music() : sweep(Double(CommandLine.arguments[1])!); FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out)) }
    static func sweep(_ hz: Double) -> [[String: Any]] {
        let m = Meter(hz), z = Analyzer(hz); var o = Analysis(); o.on = true; o.scope = true; z.set(o); var ph = 0.0, out: [[String: Any]] = []
        for f in 0..<200 { let freq = 60 * pow(min(hz * 0.4, 18000) / 60, Double(f) / 200); for _ in 0..<Int(hz / 25) { ph += 2 * .pi * freq / hz; let a = Float(0.3 * sin(ph)) + .random(in: -0.004...0.004), b = Float(0.2 * sin(ph + 0.5)) + .random(in: -0.004...0.004); m.feed(a, b); z.feed(a, b) }
            var d = m.report(); d["status"] = "Listening"; d["on"] = false; d["fs"] = hz; d["flow"] = true; d["v"] = 4; if let a = z.report(nil) { d["a"] = a }; out.append(d) }
        return out
    }
    static func music() -> [[String: Any]] {
        let fs = 48000.0, m = Meter(fs), z = Analyzer(fs); var o = Analysis(); o.on = true; o.scope = true; o.sides = true; z.set(o); m.clock = 0
        var out: [[String: Any]] = [], g = SystemRandomNumberGenerator(), lp = 0.0
        for i in 0..<Int(fs * 12) {
            let t = Double(i) / fs, beat = t.truncatingRemainder(dividingBy: 0.5); func s(_ f: Double, _ a: Double, _ p: Double = 0) -> Double { a * sin(2 * .pi * f * t + p) }
            let kick = 0.7 * exp(-beat * 18) * sin(2 * .pi * (50 + 60 * exp(-beat * 40)) * t), n = Double.random(in: -1...1, using: &g); lp += (n - lp) * 0.3
            let hat = (n - lp) * 0.12 * exp(-(t + 0.25).truncatingRemainder(dividingBy: 0.5) * 30)
            let low = s(220, 0.12) + s(277.2, 0.1), high = s(329.6, 0.1) + s(1318, 0.03), mid = low + high, side = s(440.7, 0.06, t) + s(880, 0.05, 2 * t) + lp * 0.05
            let l = Float((kick + mid + side + hat) * (t > 6 ? 1.12 : 0.9)), r = Float((kick + mid - side + hat * 0.6) * (t > 6 ? 1.05 : 0.85)); m.feed(l, r); z.feed(l, r)
            if i % 1920 == 1919 { m.clock = t; var d = m.report(); d["status"] = "Processing"; d["on"] = true; d["fs"] = fs; d["flow"] = true; d["v"] = 4
                d["dev"] = ["uid": "abc", "name": "Test headphones", "transport": "bluetooth", "fs": fs]; d["gain"] = ["max": -0.1, "at": 105, "safe": -5.6, "match": -4.2, "cut": 0, "bypass": false]; d["a"] = z.report(m.clips)!; out.append(d) }
        }
        return out
    }
}
