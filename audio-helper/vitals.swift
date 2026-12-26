import Foundation
import Darwin
import IOKit
import IOKit.ps

/// What Spotify and this helper cost right now, from the kernel's own counters. Only their processes are read, and only while a page shows it.
final class Vitals {
    struct Use { var cpu = 0.0, energy = 0.0, wake = 0.0, mem = 0.0, gpu = 0.0 }
    private var last: [pid_t: Use] = [:], chip: [pid_t: Bool] = [:], at = 0.0; private let toMs: Double
    init() { var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb); toMs = Double(tb.numer) / Double(tb.denom) / 1e6 }
    private func path(_ p: pid_t) -> String { var b = [CChar](repeating: 0, count: 4096); return proc_pidpath(p, &b, 4096) > 0 ? String(cString: b) : "" }
    /// Which part a process is, or nil for everything that isn't ours or Spotify's.
    static func part(_ path: String, own: Bool, gpu: Bool = false) -> String? { if own { return "helper" }; guard path.contains("/Spotify.app/") else { return nil }; if path.contains("(Renderer)") { return "page" }; if gpu || path.contains("(GPU)") { return "graphics" }; return path.hasSuffix("/MacOS/Spotify") ? "app" : "other" }
    /// Spotify's graphics process has the same file name as its other helpers. Only what it was started with tells it apart, and that never changes, so it is read once.
    private func isGraphics(_ p: pid_t) -> Bool {
        if let known = chip[p] { return known }; var m = [CTL_KERN, KERN_PROCARGS2, p], n = 0; guard sysctl(&m, 3, nil, &n, nil, 0) == 0, n > 0 else { return false }
        var b = [UInt8](repeating: 0, count: n); guard sysctl(&m, 3, &b, &n, nil, 0) == 0 else { return false }; let yes = Self.startedForGraphics(b.prefix(n)); chip[p] = yes; return yes
    }
    static func startedForGraphics(_ b: ArraySlice<UInt8>) -> Bool { b.split(separator: 0).contains { $0.elementsEqual(Array("--type=gpu-process".utf8)) } }
    /// Graphics time in nanoseconds so far, for each process.
    private func graphics() -> [pid_t: Double] {
        var it = io_iterator_t(), out: [pid_t: Double] = [:]; guard IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOAccelerator"), &it) == KERN_SUCCESS else { return out }; defer { IOObjectRelease(it) }
        while case let s = IOIteratorNext(it), s != 0 { defer { IOObjectRelease(s) }; var kids = io_iterator_t(); guard IORegistryEntryGetChildIterator(s, kIOServicePlane, &kids) == KERN_SUCCESS else { continue }; defer { IOObjectRelease(kids) }
            while case let c = IOIteratorNext(kids), c != 0 { defer { IOObjectRelease(c) }; guard let who = IORegistryEntryCreateCFProperty(c, "IOUserClientCreator" as CFString, nil, 0)?.takeRetainedValue() as? String, who.hasPrefix("pid "), let pid = pid_t(who.dropFirst(4).prefix { $0.isNumber }), let l = IORegistryEntryCreateCFProperty(c, "AppUsage" as CFString, nil, 0)?.takeRetainedValue() as? [[String: Any]] else { continue }; out[pid, default: 0] += l.reduce(0) { $0 + (($1["accumulatedGPUTime"] as? NSNumber)?.doubleValue ?? 0) } } }
        return out
    }
    /// Use since the last call: processor and graphics in percent of one core or the chip, energy in milliwatts, memory in MB. Nil the first time.
    func read() -> [String: Any]? {
        let now = Double(DispatchTime.now().uptimeNanoseconds) / 1e9, d = now - at, first = at == 0 || d > 30, me = getpid(); at = now; var pids = [pid_t](repeating: 0, count: 8192); let n = Int(proc_listallpids(&pids, Int32(pids.count * 4))), gpu = graphics(); var parts: [String: Use] = [:], next: [pid_t: Use] = [:]
        for p in pids.prefix(max(0, n)) where p > 0 { let name = path(p); guard let k = Self.part(name, own: p == me, gpu: name.contains("/Spotify.app/") && name.hasSuffix("Helper") && isGraphics(p)) else { continue }; var i = rusage_info_v6(); let r = withUnsafeMutablePointer(to: &i) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(p, RUSAGE_INFO_V6, $0) } }; guard r == 0 else { continue }
            let u = Use(cpu: Double(i.ri_user_time + i.ri_system_time) * toMs, energy: Double(i.ri_energy_nj) / 1e6, wake: Double(i.ri_pkg_idle_wkups + i.ri_interrupt_wkups), mem: Double(i.ri_phys_footprint) / 1048576, gpu: gpu[p] ?? 0); next[p] = u; var s = parts[k] ?? Use(); s.mem += u.mem; if let o = last[p] { s.cpu += (u.cpu - o.cpu) / d / 10; s.energy += (u.energy - o.energy) / d; s.wake += (u.wake - o.wake) / d; s.gpu += max(0, u.gpu - o.gpu) / 1e9 / d * 100 }; parts[k] = s }
        last = next; chip = chip.filter { next[$0.key] != nil }; guard !first else { return nil }; func r1(_ v: Double) -> Double { (v * 10).rounded() / 10 }
        return ["parts": parts.mapValues { ["cpu": r1($0.cpu), "mw": r1($0.energy), "wake": r1($0.wake), "mb": $0.mem.rounded(), "gpu": r1($0.gpu)] }, "full": Self.battery()["wh"] ?? NSNull()]
    }
    /// On battery or not, how full, and how much a full charge holds (watt-hours). Empty on a Mac without a battery.
    static func battery() -> [String: Any] {
        guard let blob = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(), let l = IOPSCopyPowerSourcesList(blob)?.takeRetainedValue() as? [CFTypeRef] else { return [:] }
        for s in l { guard let d = IOPSGetPowerSourceDescription(blob, s)?.takeUnretainedValue() as? [String: Any], d[kIOPSTypeKey] as? String == kIOPSInternalBatteryType else { continue }; var o: [String: Any] = ["on": d[kIOPSPowerSourceStateKey] as? String == kIOPSBatteryPowerValue]; if let c = d[kIOPSCurrentCapacityKey] as? Double, let m = d[kIOPSMaxCapacityKey] as? Double, m > 0 { o["level"] = (c / m * 100).rounded() }; if let w = hold { o["wh"] = w }; return o }; return [:]
    }
    private static let hold: Double? = { let s = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSmartBattery")); guard s != 0 else { return nil }; defer { IOObjectRelease(s) }; func n(_ k: String) -> Double? { (IORegistryEntryCreateCFProperty(s, k as CFString, nil, 0)?.takeRetainedValue() as? NSNumber)?.doubleValue }
        let inner = IORegistryEntryCreateCFProperty(s, "BatteryData" as CFString, nil, 0)?.takeRetainedValue() as? [String: Any]; func m(_ k: String) -> Double? { n(k) ?? (inner?[k] as? NSNumber)?.doubleValue }; guard let mah = m("AppleRawMaxCapacity") ?? m("NominalChargeCapacity") ?? m("FccComp1") ?? m("DesignCapacity"), mah > 1000, let mv = n("Voltage"), mv > 5000 else { return nil }; let cells = (mv / 3850).rounded(); return (mah * cells * 3.85 / 1000 * 10).rounded() / 10 }()
}

/// Tells when power or memory change, without asking again and again: macOS announces all of it.
final class Surroundings {
    var onPower: (([String: Any]) -> Void)?, onMemory: ((String) -> Void)?; private var source: CFRunLoopSource?, watch: DispatchSourceMemoryPressure?, told = ""
    static var power: [String: Any] { let p = ProcessInfo.processInfo; return ["low": p.isLowPowerModeEnabled, "hot": p.thermalState == .serious || p.thermalState == .critical, "battery": Vitals.battery(), "ram": (Double(p.physicalMemory) / 1073741824).rounded()] }
    private func tell() { let p = Self.power, k = "\(p["low"]!)\(p["hot"]!)\((p["battery"] as? [String: Any])?["on"] ?? "")\(((p["battery"] as? [String: Any])?["level"] as? Double).map { Int($0 / 5) } ?? 0)"; guard k != told else { return }; told = k; onPower?(p) }
    /// Call on the main thread.
    func start(_ queue: DispatchQueue) {
        for n in [Notification.Name.NSProcessInfoPowerStateDidChange, ProcessInfo.thermalStateDidChangeNotification] { NotificationCenter.default.addObserver(forName: n, object: nil, queue: .main) { [weak self] _ in self?.tell() } }
        source = IOPSNotificationCreateRunLoopSource({ c in Unmanaged<Surroundings>.fromOpaque(c!).takeUnretainedValue().tell() }, Unmanaged.passUnretained(self).toOpaque())?.takeRetainedValue(); if let source { CFRunLoopAddSource(CFRunLoopGetMain(), source, .defaultMode) }
        let w = DispatchSource.makeMemoryPressureSource(eventMask: [.warning, .critical], queue: queue); w.setEventHandler { [weak self, weak w] in guard let w else { return }; self?.onMemory?(w.data.contains(.critical) ? "critical" : "warning") }; w.resume(); watch = w; tell()
    }
}

/// Sizes and delays that decide how often the processor and the sound device are woken.
enum Pace {
    /// Seconds in one step of the Mac's clock.
    static let tick: Double = { var t = mach_timebase_info_data_t(); mach_timebase_info(&t); return Double(t.numer) / Double(t.denom) / 1e9 }()
    /// Samples handled at a time. Short portions answer a knob sooner and cost more; while mixing, five milliseconds can't be felt. The same length in time at every sample rate.
    static func block(process: Bool, mixing: Bool, wish: String, cushion: UInt32, fs: Double) -> UInt32 {
        guard process else { return UInt32(listeningFrames) }; let base = wish == "steady" ? UInt32(playingFrames) : wish == "short" || mixing ? 256 : UInt32(playingFrames)
        let scale: Double = max(1, (fs / 48000).rounded(.down)), full = Double(playingFrames) * scale; return UInt32(min(Double(base) * scale * Double(max(1, cushion)), max(full, Double(base) * scale)))
    }
    static let watched = 0.04                 // seconds between reports while someone looks
    static let slow = 0.2                     // while playing slower: often enough to find a join in time
    static let rest = 8.0                     // after this much pause the sound device is let go
    static let playingFrames: UInt32 = 2048   // 43 ms at 48 kHz: four times fewer wakeups than the usual 512, still in step with video
    static let listeningFrames: UInt32 = 4096 // measuring only; nothing waits for it
    /// With nobody looking, loudness is still kept for the whole track, but worked out in larger portions. Never more than half of what the buffer holds.
    static func unwatched(_ fs: Double) -> Double { min(0.5, 0.5 * 65536 / max(fs, 8000)) }
}
