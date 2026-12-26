import Foundation
import CoreAudio
import AudioToolbox
import CryptoKit

/// Raised when the messages gain something the page can use. The page compares it with what it expects.
let HELPER = 11
let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Signal Audio")
func say(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }

func prop<T>(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal, _ zero: T) -> T? {
    var a = AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain), v = zero, n = UInt32(MemoryLayout<T>.size)
    return withUnsafeMutablePointer(to: &v) { AudioObjectGetPropertyData(id, &a, 0, nil, &n, $0) } == noErr ? v : nil
}
func text(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String? { prop(id, sel, kAudioObjectPropertyScopeGlobal, nil as Unmanaged<CFString>?)??.takeRetainedValue() as String? }
func list(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> [AudioObjectID] {
    var a = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), n: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(id, &a, 0, nil, &n) == noErr else { return [] }
    var v = [AudioObjectID](repeating: 0, count: Int(n) / 4); return AudioObjectGetPropertyData(id, &a, 0, nil, &n, &v) == noErr ? v : []
}
let system = AudioObjectID(kAudioObjectSystemObject)

/// The parts of the engine the server uses, so the server can be tested without any audio.
protocol AudioSource: AnyObject {
    var queue: DispatchQueue { get }
    var onReport: (([String: Any]) -> Void)? { get set }
    func setWanted(_ w: Bool)
    /// Seconds between reports that the page has a use for right now.
    func every(_ s: Double)
    func apply(_ s: Settings)
    func analyze(_ a: Analysis)
    func resetMeter()
    /// Slower playback: 1 is normal speed.
    func slow(_ rate: Double, keep: Bool)
    /// The page moved Spotify back by this many seconds, or (nil) the listener went somewhere else.
    func slowMoved(_ seconds: Double?)
    /// The DJ mixer: its settings, and what it should do now.
    func desk(_ s: DeskSettings)
    func deskDo(_ j: [String: Any])
    /// Stems, tape, reverb, graphic EQ and room correction.
    func studio(_ s: StudioSettings)
    /// A measured room or headphone response, left and right, at a sample rate. Empty removes it.
    func room(_ l: [Float], _ r: [Float], _ rate: Double)
    /// Recognise instruments while music plays.
    func hear(_ on: Bool)
    /// The last stage: dynamics, headphone simulation, channel tools, limiter.
    func master(_ s: MasterSettings)
    /// Set the output device to the music's sample rate while it plays.
    func match(_ on: Bool, _ rate: Double)
    /// Measure distortion, frequency response and delay of the current settings, silently.
    func bench()
    /// How much sound to handle at a time: "auto", "short" or "steady".
    func portion(_ s: String)
    /// Headphones on another output device: its id as in `devices`, or nil. gain 0...1.
    func cue(_ uid: String?, _ gain: Double)
    /// Tell the page which output devices there are.
    func devices()
    /// Report what Spotify and this helper cost, every two seconds.
    func vitals(_ on: Bool)
    /// 1 is the usual rate of reports; 2 and 4 send half and a quarter as many.
    func ease(_ k: Double)
    /// Somebody can see the numbers right now.
    func setWatched(_ w: Bool)
    /// Spotify is playing. When it isn't, the sound device is left alone.
    func setPlaying(_ p: Bool)
}

/// What the page may know about the output device. The id is a hash: a device's real id can contain its hardware address.
func describe(_ id: AudioObjectID, _ uid: String, _ hz: Double) -> [String: Any] {
    let kinds: [UInt32: String] = [kAudioDeviceTransportTypeBuiltIn: "built-in", kAudioDeviceTransportTypeBluetooth: "bluetooth", kAudioDeviceTransportTypeBluetoothLE: "bluetooth", kAudioDeviceTransportTypeUSB: "usb", kAudioDeviceTransportTypeHDMI: "hdmi", kAudioDeviceTransportTypeDisplayPort: "displayport", kAudioDeviceTransportTypeAirPlay: "airplay", kAudioDeviceTransportTypeThunderbolt: "thunderbolt", kAudioDeviceTransportTypeAggregate: "aggregate", kAudioDeviceTransportTypeVirtual: "virtual"]
    let kind = prop(id, kAudioDevicePropertyTransportType, kAudioObjectPropertyScopeGlobal, UInt32(0)).flatMap { kinds[$0] } ?? "other"
    return ["uid": SHA256.hash(data: Data(uid.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined(), "name": text(id, kAudioObjectPropertyName) ?? "Unknown output", "transport": kind, "fs": hz]
}

private func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }

/// Owns the tap. All methods run on `queue`; only the IO block runs on the audio thread.
/// Nothing here runs on a clock unless sound is flowing: macOS says when devices or apps change, and the page says when music plays.
final class Engine: AudioSource {
    let queue = DispatchQueue(label: "signal.engine", qos: .utility)
    private var tap = AudioObjectID(0), device = AudioObjectID(0), proc: AudioDeviceIOProcID?, procs: [AudioObjectID] = [], output = "", outputID = AudioObjectID(0)
    private var processor: Processor?, meter: Meter?, analyzer: Analyzer?, analysis = Analysis(), rate = 0.0, info: [String: Any] = [:], boost: [String: Any] = [:]; private var ring = Ring(16), settings = Settings(), processing = false
    private var timer: DispatchSourceTimer?, pace = 0.0, guardTimer: DispatchSourceTimer?, resting: DispatchWorkItem?, running = false, watched = false, playing = true, told = ""
    private let sent = UnsafeMutablePointer<Float>.allocate(capacity: 1)   // peak level written to the output device, dBFS
    /// Clock times (seconds) of: asked to start, first buffer, first sound. Only for the log line that says how long a start took.
    private let marks = UnsafeMutablePointer<Double>.allocate(capacity: 3)
    private let left = UnsafeMutablePointer<Float>.allocate(capacity: 8192), right = UnsafeMutablePointer<Float>.allocate(capacity: 8192)
    private(set) var status = "Waiting for Spotify"
    /// True once real sound has come through the tap. Without macOS's permission the tap is silent, and processing would then mute Spotify; so nothing is processed before this.
    private var proven = false
    /// How each step of listening went the last time it was tried: 0 is fine, anything else is macOS's error number. Steps that were not reached are left out.
    private var steps: [String: Int] = [:], formats: [String: Any] = [:], shown = ""
    private var spare: (rate: Double, report: [String: Any])?     // whether pitch would work, found out while nothing plays
    private var stretch: Slow?, slowRate = 1.0, slowKeep = true, slowTold = "", slowAt = 0.0
    private var desk: Desk?, mix = DeskSettings()
    private var ears: Ears?, hearing = false
    private var studio: Studio?, craft = StudioSettings(), response: (l: [Float], r: [Float], rate: Double) = ([], [], 0), studioTold = ""
    private var last: Master?, polish = MasterSettings(), testing = false
    private var throat: Formant?, phones: CueOut?, ear: (uid: String, gain: Double)?, costs: (Vitals, DispatchSourceTimer)?, eased = 1.0, spacing = Pace.watched
    private var bends: Bool { settings.enabled && settings.formant == true && settings.pitch != 0 && settings.bypass != true }
    func cue(_ uid: String?, _ gain: Double) { let g = gain.isFinite ? min(max(gain, 0), 1) : 0.7; let same = ear?.uid == uid; ear = uid.map { ($0, g) }; if same { phones?.gain = g } else { openPhones() } }
    private func openPhones() {
        desk?.phones = nil; phones?.stop(); phones = nil; guard let ear, let desk, let fs = processor?.fs else { return }
        guard let d = CueOut.devices().first(where: { $0.info["uid"] as? String == ear.uid }), d.id != outputID, let c = CueOut(d.id, from: fs) else { onReport?(["cue": ["on": false, "why": ear.uid == info["uid"] as? String ? "same" : "gone"]]); return }
        c.gain = ear.gain; phones = c; desk.phones = { l, r, n in c.feed(l, r, n) }; onReport?(["cue": ["on": true]])
    }
    func devices() { onReport?(["outputs": CueOut.devices().map { $0.info.merging(["main": $0.id == outputID]) { $1 } }]) }
    func vitals(_ on: Bool) { costs?.1.cancel(); costs = nil; guard on else { return }; let v = Vitals(), t = DispatchSource.makeTimerSource(queue: queue); t.schedule(deadline: .now(), repeating: 2, leeway: .milliseconds(200)); t.setEventHandler { [weak self] in if let r = v.read() { self?.onReport?(["vitals": r]) } }; t.resume(); costs = (v, t) }
    func every(_ s: Double) { if s != spacing { spacing = s; retime() } }
    func ease(_ k: Double) { let k = k.isFinite ? min(max(k, 1), 4) : 1; if k != eased { eased = k; retime() } }
    private let keeper = RateKeeper(support.appendingPathComponent("rate.json"))
    /// Spotify's own output, checked before anything changes it. Filled on the audio thread, read here.
    private final class Probe { var want = false, exact = Exact() }; private let probe = Probe(); private var together: MonoCheck?
    private var process: Bool { (settings.enabled || slowRate < 1 || mix.on || craft.on || polish.on) && proven }
    /// Slower playback needs the sound to pass through here even with processing off. Then nothing else may change it.
    private var effects: Settings { settings.enabled ? settings : Settings() }
    var wanted = false, onReport: (([String: Any]) -> Void)?
    private lazy var changed: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.sync() }

    init() { for s in [kAudioHardwarePropertyDefaultOutputDevice, kAudioHardwarePropertyProcessObjectList] { var a = address(s); AudioObjectAddPropertyListenerBlock(system, &a, queue, changed) } }
    private func address(_ s: AudioObjectPropertySelector) -> AudioObjectPropertyAddress { AudioObjectPropertyAddress(mSelector: s, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain) }

    func apply(_ s: Settings) { let was = bends; settings = s.clamped; throat?.ratio = pow(2, settings.pitch / 12); if was != bends { processor?.fadeIn() }; processor?.set(effects); sync(); measureBoost(); tell() }
    private func measureBoost() { guard let fs = processor?.fs else { return }; let b = settings.maxBoost(fs); boost = ["max": (b.db * 100).rounded() / 100, "at": b.hz.rounded(), "safe": settings.safePreamp(fs), "bypass": settings.bypass ?? false] }
    func resetMeter() { if running { drainMeter() }; meter?.reset() }
    func analyze(_ a: Analysis) { analysis = a; analyzer?.set(a) }
    func slow(_ rate: Double, keep: Bool) {
        let r = rate.isFinite ? min(max(rate, 0.5), 1) : 1; guard r != slowRate || keep != slowKeep else { return }
        slowRate = r; slowKeep = keep; stretch?.set(r, keep: keep); processor?.set(effects); if r == 1 || stretch == nil { processor?.fadeIn() }; sync(); retime(); slowTold = ""; tellSlow(); tell()
    }
    func desk(_ s: DeskSettings) { let turned = s.on != mix.on; if turned { cushion = 1 }; mix = s; desk?.apply(s); if turned { sync(); retime(); tell(); if !s.on { onReport?(["desk": ["on": false]]) } } }
    func hear(_ on: Bool) { hearing = on; if !on { ears = nil } }
    private func listen(_ fs: Double) -> Ears? { guard hearing else { return nil }; if ears == nil { ears = Ears(fs); ears?.onHeard = { [weak self] h in self?.onReport?(["hear": h]) } }; return ears }
    func studio(_ s: StudioSettings) { let turned = s.on != craft.on; craft = s; studio?.apply(s); studioTold = ""; if turned { sync(); tell() }; tellStudio() }
    func master(_ s: MasterSettings) { let turned = s.on != polish.on; polish = s; last?.apply(s); if turned { sync(); tell() } }
    func match(_ on: Bool, _ rate: Double) { keeper.set(on, rate); followRate(); tell(force: true) }
    private func followRate() { keeper.follow(prop(system, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, AudioObjectID(0)) ?? 0, playing: playing || resting != nil) }
    /// Runs test tones through copies of everything that is on now. Nothing is played, and the running sound isn't touched. Slower playback, the mixer and taking a song apart are left out: they aren't a fixed change to a sound.
    func bench() {
        guard !testing else { return }; testing = true; let fs = processor?.fs ?? (rate > 0 ? rate : 48000), s = effects, c = craft, m = polish, hall = response
        DispatchQueue.global(qos: .utility).async { [weak self] in
            func chain() -> (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int) -> Void {
                var still = c; still.stems = false; let studio = c.on ? Studio(fs) : nil; studio?.apply(still); if let studio, !hall.l.isEmpty { Engine.fit(studio, hall) }
                let p = Processor(fs); p.set(s); let l = m.on ? Master(fs) : nil; if let l { p.open = true; l.apply(m) }; return { a, b, n in studio?.run(a, b, n); p.process(a, b, n); l?.run(a, b, n) }
            }
            let list = [31.0, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000].filter { $0 < fs * 0.45 }; var tones = [[String: Any]](repeating: [:], count: list.count); let lock = NSLock()
            DispatchQueue.concurrentPerform(iterations: list.count) { i in let t = Bench.tone(list[i], fs, chain()); let d: [String: Any] = ["hz": t.hz.rounded(), "gain": (t.gain * 100).rounded() / 100, "thd": (t.thd * 1e4).rounded() / 1e4, "noise": (t.noise * 1e4).rounded() / 1e4]; lock.lock(); tones[i] = d; lock.unlock() }
            let late = Bench.click(fs, chain()), done = tones; self?.queue.async { self?.testing = false; self?.onReport?(["bench": ["fs": fs, "tones": done, "ms": (late * 1e5).rounded() / 100, "level": -6, "stems": c.on && c.stems, "slow": self?.slowRate ?? 1]]) }
        }
    }
    func room(_ l: [Float], _ r: [Float], _ rate: Double) { response = (l, r, rate); fitRoom(); studioTold = ""; tellStudio() }
    /// Responses are measured at one sample rate and used at whatever the output device runs at.
    private func fitRoom() { if let s = studio { Self.fit(s, response) } }
    private static func fit(_ s: Studio, _ response: (l: [Float], r: [Float], rate: Double)) {
        guard !response.l.isEmpty, response.rate > 0 else { _ = s.correct([], []); return }
        let k = response.rate / s.fs; func fit(_ h: [Float]) -> [Float] { if abs(k - 1) < 1e-6 { return h }; let n = Int(Double(h.count) / k); return (0..<n).map { i in let p = Double(i) * k, c = Int(p); var v = 0.0, w = 0.0; for j in max(0, c - 15)...min(h.count - 1, c + 16) { let d = (p - Double(j)) * min(1, 1 / k), q = d == 0 ? 1 : sin(.pi * d) / (.pi * d) * (0.5 + 0.5 * cos(.pi * (p - Double(j)) / 17)); v += Double(h[j]) * q; w += q }; return Float(w == 0 ? 0 : v / w * k) } }
        _ = s.correct(fit(response.l), fit(response.r))
    }
    private func tellStudio() { let d: [String: Any] = studio?.report ?? ["on": false, "lag": 0]; let key = "\(craft.on)\(d["lag"] ?? 0)\(d["room"] ?? "")\(d["failed"] ?? "")\(d["voice"] ?? "")"; guard key != studioTold else { return }; studioTold = key; onReport?(["studio": d]) }
    func deskDo(_ j: [String: Any]) {
        guard let desk else { return }
        if let g = j["grab"] as? Double { let ok = desk.grab(g, ago: j["ago"] as? Double ?? 0); if !ok { onReport?(["desk": desk.report.merging(["refused": true]) { $1 }]) } }
        if let s = j["skip"] as? Double, s.isFinite, abs(s) < 60 { desk.skip(s) }
        if j["drop"] != nil { desk.drop() }
        if let b = j["align"] as? Double, b.isFinite, abs(b) < 10 { desk.align(b, beats: j["beats"] as? Double) }
        if let s = j["fxIn"] as? Double, s.isFinite { desk.effects(FxSettings(j["live"] as? [String: Any] ?? [:]), FxSettings(j["loop"] as? [String: Any] ?? [:]), in: s) }
        if let k = j["deck"] as? Int { if let s = j["keep"] as? Double, s.isFinite { if !desk.keep(k, s, ago: j["ago"] as? Double ?? 0) { onReport?(["desk": desk.report.merging(["refusedDeck": k]) { $1 }]) } } else if j["clear"] != nil { desk.clear(k) } else if let s = j["shift"] as? Double, s.isFinite { desk.shift(k, s) } }
        if j["compare"] != nil { let c = desk.compare(); onReport?(["desk": desk.report.merging(["ahead": c.map { ($0.ahead * 1e4).rounded() / 1e4 } as Any? ?? NSNull(), "sure": c.map { ($0.sure * 1e3).rounded() / 1e3 } ?? 0]) { $1 }]) }
    }
    func slowMoved(_ seconds: Double?) { if let seconds { stretch?.moved(seconds) } else { stretch?.flush() }; slowTold = ""; tellSlow() }
    /// How far the sound is behind Spotify, for the page's clock, and whether Spotify should be moved back now. `fresh`: everything that was waiting is gone.
    private func tellSlow(fresh: Bool = false) {
        let s = stretch, ask = s?.ask, key = "\(slowRate)|\(s?.waiting ?? false)|\(ask != nil)|\(s?.failure?.step ?? "")", t = now()
        guard fresh || key != slowTold || ask != nil || t - slowAt > 1 else { return }
        slowTold = key; slowAt = t
        var d: [String: Any] = ["rate": slowRate, "on": s?.active ?? false, "behind": ((s?.behind ?? 0) * 1000).rounded(), "waiting": s?.waiting ?? false, "gaps": s?.gaps ?? 0, "exact": s?.exact ?? 0, "guessed": s?.guessed ?? 0, "alike": s?.alike ?? 0, "fresh": fresh]
        if let ask { d["ask"] = ask }; if let f = s?.failure { d["failed"] = f.step; d["code"] = Int(f.code) }
        onReport?(["slow": d])
    }
    func setWanted(_ w: Bool) { wanted = w; shown = ""; sync(); tell(force: true) }
    func setWatched(_ w: Bool) { guard w != watched else { return }; watched = w; shown = ""; retime(); if w { running ? pump() : tell(force: true) } }
    func setPlaying(_ p: Bool) {
        guard p != playing else { return }
        playing = p; resting?.cancel(); resting = nil; stretch?.hold = !p; followRate()
        if p { resume(); return }
        let w = DispatchWorkItem { [weak self] in self?.suspend() }; resting = w; queue.asyncAfter(deadline: .now() + Pace.rest, execute: w)
    }
    /// Lets go of the sound device but keeps the tap ready, so playing again starts at once.
    private func suspend() { resting = nil; followRate(); guard !playing, running, let proc, device != 0 else { return }; AudioDeviceStop(device, proc); running = false; drainMeter(); status = "Resting"; retime(); tell() }
    private func resume() {
        guard tap != 0, device != 0, let proc else { sync(); return }
        if running { return }
        ring.drain(); processor?.fadeIn(); mark()
        let e = AudioDeviceStart(device, proc); steps["start"] = Int(e); guard e == noErr else { stop(); sync(); return }
        running = true; status = playingStatus; retime(); sync(); tell()
    }
    private func mark() { marks[0] = now(); marks[1] = 0; marks[2] = 0 }
    private var playingStatus: String { processing ? "Processing" : settings.enabled || slowRate < 1 || mix.on || craft.on || polish.on ? "Waiting to hear Spotify" : "Listening" }

    /// A clock only while sound flows: quick when watched, slow otherwise, with room for macOS to combine it with other wakeups.
    private func retime() {
        let calm = Pace.unwatched(meter?.fs ?? 48000), limit = slowRate < 1 ? min(Pace.slow, calm) : calm
        let want = !running ? 0 : watched || mix.on ? min(limit, mix.on ? spacing : max(spacing, Pace.watched * eased)) : limit
        if want != pace { pace = want; timer?.cancel(); timer = nil; if want > 0 { let t = DispatchSource.makeTimerSource(queue: queue); t.schedule(deadline: .now() + want, repeating: want, leeway: .milliseconds(want < 0.1 ? 6 : Int(want * 250))); t.setEventHandler { [weak self] in self?.pump() }; t.resume(); timer = t } }
        // macOS announces every change used here. This slow check is only a safety net while music plays.
        if running != (guardTimer != nil) { guardTimer?.cancel(); guardTimer = nil; if running { let g = DispatchSource.makeTimerSource(queue: queue); g.schedule(deadline: .now() + 30, repeating: 30, leeway: .seconds(10)); g.setEventHandler { [weak self] in self?.sync() }; g.resume(); guardTimer = g } }
    }

    private func spotify() -> [AudioObjectID] { list(system, kAudioHardwarePropertyProcessObjectList).filter { (text($0, kAudioProcessPropertyBundleID) ?? "").hasPrefix("com.spotify.client") }.sorted() }
    /// Starts, stops or rebuilds the tap so it matches what is wanted now.
    func sync() {
        let found = spotify(), id = prop(system, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, AudioObjectID(0)) ?? 0, out = id == 0 ? "" : text(id, kAudioDevicePropertyDeviceUID) ?? "", hz = id == 0 ? 0 : prop(id, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0.0) ?? 0
        info = out.isEmpty ? [:] : describe(id, out, hz); follow(id); if id != 0, id == outputID { followRate() }
        guard wanted, !found.isEmpty, !out.isEmpty else { if tap != 0 { stop() }; status = !wanted ? "Idle" : found.isEmpty ? "Waiting for Spotify" : "No output device"; tell(); return }
        let fits = tap != 0 && found == procs && out == output && process == processing && hz == rate && (!process || (mix.on == (desk != nil) && craft.on == (studio != nil) && polish.on == (last != nil)))
        if fits { return }
        stop()
        guard playing || resting != nil else { status = "Resting"; tell(); return }     // rebuilt when music plays again
        rate = hz; start(found, out); tell()
    }
    /// Watches the current output device for a new sample rate.
    private func follow(_ id: AudioObjectID) { guard id != outputID else { return }; var a = address(kAudioDevicePropertyNominalSampleRate); if outputID != 0 { AudioObjectRemovePropertyListenerBlock(outputID, &a, queue, changed) }; outputID = id; if id != 0 { AudioObjectAddPropertyListenerBlock(id, &a, queue, changed) } }

    // ---- how much sound is handled at a time
    /// What was asked for: "auto" (short while mixing, longer while only listening), "short" or "steady".
    private var wish = "auto", cushion: UInt32 = 1, skips = 0, skipTimes: [Double] = []
    private let effort: UnsafeMutablePointer<Double> = { let p = UnsafeMutablePointer<Double>.allocate(capacity: 3); p.initialize(repeating: 0, count: 3); return p }()     // seconds worked, seconds available, worst share since last asked
    private lazy var overloaded: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.skipped() }
    func portion(_ s: String) { guard ["auto", "short", "steady"].contains(s), s != wish else { return }; wish = s; cushion = 1; skipTimes = []; resize(); tell(force: true) }
    private func block(_ fs: Double) -> UInt32 { Pace.block(process: process, mixing: mix.on, wish: wish, cushion: cushion, fs: fs) }
    /// Takes effect while playing: the device is told, nothing is rebuilt.
    private func resize() {
        guard running, device != 0 else { return }; let r = prop(device, kAudioDevicePropertyBufferFrameSizeRange, kAudioObjectPropertyScopeGlobal, AudioValueRange()) ?? AudioValueRange(mMinimum: 512, mMaximum: 512)
        var frames = UInt32(min(max(Double(block(rate > 0 ? rate : 48000)), r.mMinimum), min(r.mMaximum, 8192))), a = address(kAudioDevicePropertyBufferFrameSize); AudioObjectSetPropertyData(device, &a, 0, nil, 4, &frames)
        formats["frames"] = Int(prop(device, kAudioDevicePropertyBufferFrameSize, kAudioObjectPropertyScopeGlobal, UInt32(0)) ?? frames)
    }
    /// macOS says a portion came too late. Now and then that happens to every app; three times in twenty seconds means the portions are too short for this Mac right now.
    private func skipped() { skips += 1; let t = Date().timeIntervalSince1970; skipTimes = skipTimes.filter { t - $0 < 20 } + [t]; if skipTimes.count >= 3, cushion < 8 { cushion *= 2; skipTimes = []; resize(); say("[signal-audio] too late three times, now \(formats["frames"] ?? 0) samples at a time") } }

    private func start(_ found: [AudioObjectID], _ out: String) {
        steps = [:]; formats = [:]
        let d = CATapDescription(stereoMixdownOfProcesses: found); d.name = "Signal Audio"; d.isPrivate = true
        // After a pause the device needs a moment to start. Normally Spotify is heard as it is until then. If the settings make it quieter, it stays muted instead, so nothing is ever briefly louder.
        d.muteBehavior = !process ? .unmuted : effects.preamp < -0.5 && effects.bypass != true ? .muted : .mutedWhenTapped
        var e = AudioHardwareCreateProcessTap(d, &tap); steps["tap"] = Int(e); guard e == noErr, tap != 0 else { tap = 0; status = "macOS did not allow listening to Spotify (\(e))"; return }
        // Listening only: no output device in the chain, so Spotify's own path stays exactly as it was.
        var conf: [String: Any] = [kAudioAggregateDeviceNameKey: "Signal Audio", kAudioAggregateDeviceUIDKey: "local.signal.audio." + UUID().uuidString, kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceIsStackedKey: false, kAudioAggregateDeviceTapAutoStartKey: true,
                                   kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: d.uuid.uuidString, kAudioSubTapDriftCompensationKey: process]]]
        if process { conf[kAudioAggregateDeviceMainSubDeviceKey] = out; conf[kAudioAggregateDeviceSubDeviceListKey] = [[kAudioSubDeviceUIDKey: out]] }
        e = AudioHardwareCreateAggregateDevice(conf as CFDictionary, &device); steps["device"] = Int(e); guard e == noErr else { stop(); status = "Audio device error \(e)"; return }
        let r = prop(device, kAudioDevicePropertyBufferFrameSizeRange, kAudioObjectPropertyScopeGlobal, AudioValueRange()) ?? AudioValueRange(mMinimum: 512, mMaximum: 512)
        var frames = UInt32(min(max(Double(block(rate > 0 ? rate : 48000)), r.mMinimum), min(r.mMaximum, 8192))), fa = address(kAudioDevicePropertyBufferFrameSize); AudioObjectSetPropertyData(device, &fa, 0, nil, 4, &frames)
        let f = prop(tap, kAudioTapPropertyFormat, kAudioObjectPropertyScopeGlobal, AudioStreamBasicDescription()), fs = prop(device, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0.0).flatMap { $0 > 0 ? $0 : nil } ?? f?.mSampleRate ?? 48000
        formats = ["tap": f?.mSampleRate ?? 0, "channels": Int(f?.mChannelsPerFrame ?? 0), "work": fs, "device": out.isEmpty ? 0 : Self.waits(outputID), "frames": Int(prop(device, kAudioDevicePropertyBufferFrameSize, kAudioObjectPropertyScopeGlobal, UInt32(0)) ?? frames)]
        let p = Processor(fs), m = Meter(fs), z = Analyzer(fs), ring = self.ring, on = process; let slow = on ? Slow(fs) : nil; slow?.set(slowRate, keep: slowKeep); slow?.hold = !playing; stretch = slow; let mixer = on && mix.on ? Desk(fs) : nil; mixer?.apply(mix); desk = mixer; let craftsman = on && craft.on ? Studio(fs) : nil; craftsman?.apply(craft); studio = craftsman; if craftsman != nil { fitRoom() }; if slowRate < 1 { slowTold = ""; tellSlow(fresh: true) }; let finish = on && polish.on ? Master(fs) : nil; finish?.apply(polish); last = finish; p.open = finish != nil; let voices = on ? Formant(fs) : nil; voices?.ratio = pow(2, settings.pitch / 12); throat = voices; let probe = self.probe; probe.exact.reset(); together = MonoCheck(fs); p.set(effects); p.fadeIn(); z.set(analysis); ring.drain(); processor = p; meter = m; analyzer = z; measureBoost()
        var oa = address(kAudioDeviceProcessorOverload); AudioObjectAddPropertyListenerBlock(device, &oa, queue, overloaded); skips = 0; let effort = self.effort; effort[0] = 0; effort[1] = 0; effort[2] = 0
        sent.pointee = -120; mark(); let sent = self.sent, l = left, r2 = right, marks = self.marks
        e = AudioDeviceCreateIOProcIDWithBlock(&proc, device, nil) { [weak self] _, input, _, output, _ in
            let began = mach_absolute_time(); let i = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)), o = UnsafeMutableAudioBufferListPointer(output)
            for b in o { if let d = b.mData { memset(d, 0, Int(b.mDataByteSize)) } }
            guard let b = i.last, let src = b.mData?.assumingMemoryBound(to: Float.self), b.mNumberChannels > 0 else { return }
            let ch = Int(b.mNumberChannels), n = min(8192, Int(b.mDataByteSize) / 4 / ch)
            for k in 0..<n { l[k] = src[k * ch]; r2[k] = ch > 1 ? src[k * ch + 1] : src[k * ch] }
            if probe.want { for k in 0..<n { probe.exact.feed(l[k]); probe.exact.feed(r2[k]) } }
            scrub(l, r2, n)
            if on {
                if let slow, slow.active { slow.feed(l, r2, n); slow.pull(l, r2, n) }
                if let mixer { mixer.run(l, r2, n, flowing: self?.playing ?? false) }
                if let craftsman { craftsman.run(l, r2, n) }
                p.process(l, r2, n); if let voices, self?.bends == true { voices.run(l, r2, n) }; if let finish { finish.run(l, r2, n) }
                if o.count >= 2, o[0].mNumberChannels == 1 { for (c, s) in [l, r2].enumerated() { if let d = o[c].mData { memcpy(d, s, min(n * 4, Int(o[c].mDataByteSize))) } } }
                else if let b = o.first, let d = b.mData?.assumingMemoryBound(to: Float.self) { let c = Int(b.mNumberChannels), m = min(n, Int(b.mDataByteSize) / 4 / max(c, 1)); for k in 0..<m { if c == 1 { d[k] = (l[k] + r2[k]) / 2 } else { d[k * c] = l[k]; d[k * c + 1] = r2[k] } } }
                var top: Float = 0; for k in 0..<n { top = max(top, abs(l[k]), abs(r2[k])) }; sent.pointee = max(sent.pointee - 0.2, top > 0 ? 20 * log10(top) : -120)
            }
            if marks[2] == 0 { let t = now(); if marks[1] == 0 { marks[1] = t }; if n > 0, l[0] != 0 || l[n - 1] != 0 || r2[n / 2] != 0 { marks[2] = t } }
            for k in 0..<n { ring.push(l[k], r2[k]) }
            let spent = Double(mach_absolute_time() - began) * Pace.tick, had = Double(n) / fs; effort[0] += spent; effort[1] += had; if had > 0 { effort[2] = max(effort[2], spent / had) }
        }
        steps["callback"] = Int(e); guard e == noErr, let proc else { stop(); status = "Audio device error \(e)"; return }
        e = AudioDeviceStart(device, proc); steps["start"] = Int(e); guard e == noErr else { stop(); status = "Could not start (\(e))"; return }
        procs = found; output = out; processing = on; running = true; status = playingStatus; retime()
        if ear != nil, desk != nil { openPhones() }
        if let f = p.pitchFailure { say("[signal-audio] pitch is not available: \(f.step) failed, error \(f.code)") }
        say("[signal-audio] \(status) at \(Int(fs)) Hz, \(prop(device, kAudioDevicePropertyBufferFrameSize, kAudioObjectPropertyScopeGlobal, UInt32(0)) ?? 0) samples at a time")
    }
    /// How long the output device itself says it needs, in samples.
    private static func waits(_ id: AudioObjectID) -> Double { Double((prop(id, kAudioDevicePropertyLatency, kAudioObjectPropertyScopeOutput, UInt32(0)) ?? 0) + (prop(id, kAudioDevicePropertySafetyOffset, kAudioObjectPropertyScopeOutput, UInt32(0)) ?? 0)) }
    /// Before quitting: put the output device's rate back.
    func letGo() { keeper.restore() }
    func stop() {
        phones?.stop(); phones = nil; throat = nil
        if let proc, device != 0 { AudioDeviceStop(device, proc); AudioDeviceDestroyIOProcID(device, proc) }; proc = nil; running = false
        if device != 0 { var oa = address(kAudioDeviceProcessorOverload); AudioObjectRemovePropertyListenerBlock(device, &oa, queue, overloaded); AudioHardwareDestroyAggregateDevice(device); device = 0 }; if tap != 0 { AudioHardwareDestroyProcessTap(tap); tap = 0 }; procs = []; output = ""; processor = nil; meter = nil; analyzer = nil; stretch = nil; desk = nil; studio = nil; last = nil; together = nil; ears = nil; retime()
    }
    /// Takes everything out of the buffer. Returns whether anything came, and whether any of it was sound.
    @discardableResult private func drainMeter() -> (got: Int, heard: Bool) {
        guard let m = meter else { return (0, false) }
        probe.want = watched; let e = listen(m.fs); var got = 0, heard = false; m.clock = Date().timeIntervalSince1970
        if let z = analyzer, analysis.on, watched { while let (l, r) = ring.pop() { m.feed(l, r); z.feed(l, r); together?.feed(Double(l), Double(r)); e?.feed(l, r); if l != 0 || r != 0 { heard = true }; got += 1; if got > 200_000 { break } } } else { while let (l, r) = ring.pop() { m.feed(l, r); if watched { together?.feed(Double(l), Double(r)) }; e?.feed(l, r); if l != 0 || r != 0 { heard = true }; got += 1; if got > 200_000 { break } } }
        return (got, heard)
    }
    /// Everything the status page shows. Holds no names, paths or ids.
    private func health() -> [String: Any] {
        let hz = rate > 0 ? rate : (info["fs"] as? Double).flatMap { $0 > 0 ? $0 : nil } ?? 48000
        if processor == nil && spare?.rate != hz { spare = (hz, Processor(hz).pitchReport) }     // nothing is playing, so try the pitch unit on its own
        let v = ProcessInfo.processInfo.operatingSystemVersion
        return ["steps": steps, "formats": formats, "pitch": processor?.pitchReport ?? spare?.report ?? [:], "heard": proven, "running": running, "enabled": settings.enabled, "os": "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"]
    }
    /// Status and device, sent only when they change (or when someone new asks).
    private func tell(force: Bool = false) { let now = "\(status)|\(processing)|\(info["uid"] ?? "")|\(info["fs"] ?? "")|\(boost)"; guard force || now != told else { return }; told = now; if watched && running && !force { return }; var d: [String: Any] = ["status": status, "on": processing || (settings.enabled && !running), "v": HELPER, "dev": info, "flow": false]; if let m = meter { d["fs"] = m.fs }; if processing || settings.enabled { d["gain"] = boost }; if wanted { d["health"] = health() }; onReport?(d) }
    /// The delay of each step in milliseconds. One value a line, because older compilers give up on all of it at once.
    private func delays(_ hz: Double) -> [String: Double] {
        let frames: Int = formats["frames"] as? Int ?? 0, device: Double = formats["device"] as? Double ?? 0, held: Int = Int(last?.delay ?? 0)
        let lag: Double = processing ? (studio?.lag ?? 0) : 0, behind: Double = stretch?.behind ?? 0, unit: Double = 1000 / hz
        var o: [String: Double] = [:]
        o["buffer"] = Double(frames) * unit; o["device"] = device * unit; o["studio"] = lag * 1000; o["master"] = Double(held) * unit; o["slow"] = behind * 1000
        // how much of the time there is gets used, in percent, and how often a portion was late
        let share: Double = effort[1] > 0 ? effort[0] / effort[1] * 100 : 0; o["load"] = share; o["peak"] = effort[2] * 100; o["missed"] = Double(skips); effort[0] = 0; effort[1] = 0; effort[2] = 0
        return o
    }
    private func pump() {
        let (got, heard) = drainMeter()
        if heard, marks[0] > 0, marks[2] > 0 { say(String(format: "[signal-audio] first buffer after %.0f ms, first sound after %.0f ms", (marks[1] - marks[0]) * 1000, (marks[2] - marks[0]) * 1000)); marks[0] = 0 }
        if heard && !proven { proven = true; if process { sync(); return } }
        if let s = stretch, s.active { if s.search() { say("[signal-audio] slower playback: joined by time, no exact match") }; tellSlow() }
        tellStudio(); if let desk { onReport?(["desk": desk.report]) }
        guard watched, let m = meter else { return }
        var d = m.report(); d["status"] = status; d["on"] = processing; d["fs"] = m.fs; d["flow"] = got > 0; d["v"] = HELPER; d["dev"] = info
        if got > 0, let a = analyzer?.report(m.clips) { d["a"] = a }
        let h = health(), key = "\(steps.sorted { $0.key < $1.key })\(formats.count)\(proven)\(running)\(settings.enabled)\((h["pitch"] as? [String: Any] ?? [:]).sorted { $0.key < $1.key })"; if key != shown { shown = key; d["health"] = h }     // only when something changed
        if let t = together, t.known { d["mono"] = ["loss": t.loss.map { ($0 * 10).rounded() / 10 }, "alike": (t.alike * 100).rounded() / 100] as [String: Any] }
        d["exact"] = probe.exact.verdict ?? NSNull(); if keeper.on { d["match"] = keeper.state }; if let l = last { d["master"] = l.report }
        if running { d["late"] = delays(m.fs) }
        if processing, let p = processor { let g = p.shared[1]; d["sent"] = Int(sent.pointee); d["gain"] = boost.merging(["match": g.isNaN ? NSNull() : (g * 10).rounded() / 10 as Any, "cut": Int(p.shared[0])]) { $1 } }
        onReport?(d)
    }
}
