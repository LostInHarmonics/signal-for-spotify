// power <seconds> : energy, processor time, wakeups and memory of Spotify and Signal Audio, from the kernel's own per-process counters.
import Foundation
import Darwin
struct U { var cpu = 0.0, wake = 0.0, energy = 0.0, mem = 0.0 }
var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb); let toMs = Double(tb.numer) / Double(tb.denom) / 1e6
func read(_ p: pid_t) -> U? { var i = rusage_info_v6(); let r = withUnsafeMutablePointer(to: &i) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(p, RUSAGE_INFO_V6, $0) } }; guard r == 0 else { return nil }
    return U(cpu: Double(i.ri_user_time + i.ri_system_time) * toMs, wake: Double(i.ri_pkg_idle_wkups + i.ri_interrupt_wkups), energy: Double(i.ri_energy_nj) / 1e6, mem: Double(i.ri_phys_footprint) / 1048576) }
func path(_ p: pid_t) -> String { var b = [CChar](repeating: 0, count: 4096); return proc_pidpath(p, &b, 4096) > 0 ? String(cString: b) : "" }
func args(_ p: pid_t) -> String { var m = [CTL_KERN, KERN_PROCARGS2, p], n = 0; sysctl(&m, 3, nil, &n, nil, 0); var b = [UInt8](repeating: 0, count: max(n, 1)); sysctl(&m, 3, &b, &n, nil, 0); return String(decoding: b.prefix(n), as: UTF8.self) }
var pids = [pid_t](repeating: 0, count: 8192); let n = Int(proc_listallpids(&pids, Int32(pids.count * 4)))
let groups: [(String, (String, pid_t) -> Bool)] = [("Sound helper", { p, _ in p.contains("Signal Audio.app") }), ("Spotify page", { p, _ in p.contains("Helper (Renderer)") && p.contains("Spotify.app") }), ("Spotify graphics", { p, i in p.contains("Spotify.app") && !p.contains("(Renderer)") && args(i).contains("--type=gpu-process") }), ("Spotify app", { p, _ in p.hasSuffix("Spotify.app/Contents/MacOS/Spotify") }), ("Spotify other", { p, i in p.contains("Spotify.app") && p.contains("Spotify Helper.app") && !args(i).contains("--type=gpu-process") })]
var who: [(String, [pid_t])] = []; for g in groups { who.append((g.0, pids.prefix(n).filter { let p = path($0); return !p.isEmpty && g.1(p, $0) })) }
let secs = Int(CommandLine.arguments.dropFirst().first ?? "10") ?? 10
/// One sample per second; the middle value is shown, so a single burst (a sync, a garbage collection) does not decide the result. "peaks" is the average including bursts.
var rows = who.map { _ in [U]() }, last = who.map { $0.1.map { read($0) ?? U() } }, t = Date()
let series = CommandLine.arguments.contains("--series")     // one line of JSON per second: [mW, MB] of each part
for _ in 0..<secs { Thread.sleep(forTimeInterval: 1); let d = Date().timeIntervalSince(t); t = Date()
    for (k, g) in who.enumerated() { var s = U(); for (j, p) in g.1.enumerated() { guard let b = read(p) else { continue }; let x = last[k][j]; s.cpu += (b.cpu - x.cpu) / d / 10; s.wake += (b.wake - x.wake) / d; s.energy += (b.energy - x.energy) / d; s.mem += b.mem; last[k][j] = b }; rows[k].append(s) }
    if series { print("{\"at\":\(Int(Date().timeIntervalSince1970 * 1000))" + who.enumerated().filter { !$0.1.1.isEmpty }.map { String(format: ",\"%@\":[%.1f,%.0f]", $0.1.0, rows[$0.0].last!.energy, rows[$0.0].last!.mem) }.joined() + "}"); fflush(stdout) }
}
if series { exit(0) }
func mid(_ v: [Double]) -> Double { let s = v.sorted(); return s.isEmpty ? 0 : s[s.count / 2] }
func line(_ n: String, _ r: [U]) { print(n.padding(toLength: 18, withPad: " ", startingAt: 0) + String(format: "%7.1f mW (%6.1f)  %5.2f%% %7.1f/s %5.0f MB", mid(r.map(\.energy)), r.map(\.energy).reduce(0, +) / Double(max(1, r.count)), mid(r.map(\.cpu)), mid(r.map(\.wake)), r.last?.mem ?? 0)) }
print("                   energy   (peaks)     cpu   wakeups   memory")
var all = [U](repeating: U(), count: secs)
for (k, g) in who.enumerated() where !g.1.isEmpty { line(g.0, rows[k]); for i in 0..<secs { all[i].cpu += rows[k][i].cpu; all[i].wake += rows[k][i].wake; all[i].energy += rows[k][i].energy; all[i].mem += rows[k][i].mem } }
line("Total", all)
