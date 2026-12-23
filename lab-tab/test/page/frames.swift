import Foundation
// Real analysis of a made-up sweep, 25 reports a second. usage: frames <sample rate>
@main struct Frames { static func main() {
    let hz = Double(CommandLine.arguments[1])!, m = Meter(hz), z = Analyzer(hz); var o = Analysis(); o.on = true; o.scope = true; z.set(o); var ph = 0.0, out: [[String: Any]] = []
    for f in 0..<200 { let freq = 60 * pow(min(hz * 0.4, 18000) / 60, Double(f) / 200); for _ in 0..<Int(hz / 25) { ph += 2 * .pi * freq / hz; let a = Float(0.3 * sin(ph)) + .random(in: -0.004...0.004), b = Float(0.2 * sin(ph + 0.5)) + .random(in: -0.004...0.004); m.feed(a, b); z.feed(a, b) }
        var d = m.report(); d["status"] = "Listening"; d["on"] = false; d["fs"] = hz; d["flow"] = true; d["v"] = 3; if let a = z.report(nil) { d["a"] = a }; out.append(d) }
    FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out))
} }
