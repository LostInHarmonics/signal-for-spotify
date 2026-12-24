// Runs the real server with a pretend audio engine, on a spare port. usage: server <port> <key> <diagnostics folder>
import Foundation
setvbuf(stdout, nil, _IOLBF, 0)
final class Fake: AudioSource {
    let queue = DispatchQueue(label: "fake"); var onReport: (([String: Any]) -> Void)?
    private func log(_ d: [String: Any]) { print(String(data: try! JSONSerialization.data(withJSONObject: d, options: .sortedKeys), encoding: .utf8)!) }
    func setWanted(_ w: Bool) { log(["wanted": w]) }
    func apply(_ s: Settings) { log(["preamp": s.preamp, "enabled": s.enabled, "bypass": s.bypass ?? false]) }
    func analyze(_ a: Analysis) { log(["analysis": a.on, "fft": a.fft]) }
    func slow(_ rate: Double, keep: Bool) { log(["slow": rate, "keep": keep]) }
    func slowMoved(_ s: Double?) { log(["moved": s ?? -1]) }
    func desk(_ s: DeskSettings) { log(["desk": s.on, "liveLow": s.live.low, "rate": s.rate]) }
    func deskDo(_ j: [String: Any]) { log(["deck": j]) }
    func studio(_ s: StudioSettings) { log(["studio": s.on, "vocals": s.vocals, "bands": s.bands.count]) }
    func room(_ l: [Float], _ r: [Float], _ rate: Double) { log(["room": l.count, "first": l.first ?? 0, "rate": rate]) }
    func hear(_ on: Bool) { log(["hear": on]) }
    func master(_ s: MasterSettings) { log(["master": s.on, "ceiling": s.limit.ceiling, "makeup": s.comp.makeup, "trim": s.trimL]) }
    func match(_ on: Bool, _ rate: Double) { log(["match": on, "goal": rate]) }
    func bench() { log(["bench": true]) }
    func portion(_ s: String) { log(["portion": s]) }
    func cue(_ uid: String?, _ gain: Double) { log(["cue": uid ?? "off", "gain": gain]) }
    func devices() { log(["devices": true]) }
    func vitals(_ on: Bool) { log(["vitals": on]) }
    func ease(_ k: Double) { log(["ease": k]) }
    func every(_ s: Double) { log(["every": s]) }
    func resetMeter() { log(["reset": true]) }
    func setWatched(_ w: Bool) { if w != seen { seen = w; log(["watched": w]) } }; private var seen: Bool?
    func setPlaying(_ p: Bool) { log(["playing": p]) }
}
let args = CommandLine.arguments, fake = Fake(), server = Server(fake, args[2], port: UInt16(args[1])!, diagnostics: URL(fileURLWithPath: args[3]))
server.onNow = { j in print(String(data: try! JSONSerialization.data(withJSONObject: ["now": j["name"] ?? ""], options: .sortedKeys), encoding: .utf8)!); server.tell(["do": "next"]) }; server.onHello = { ["power": ["low": false]] }; try server.start(); print("{\"ready\":true}")
let t = DispatchSource.makeTimerSource(queue: fake.queue); t.schedule(deadline: .now(), repeating: .milliseconds(50)); t.setEventHandler { fake.onReport?(["tick": 1]) }; t.resume()
dispatchMain()
