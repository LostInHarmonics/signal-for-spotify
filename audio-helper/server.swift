import Foundation
import Network

/// Diagnostic snapshots sent by the page, for a local developer tool to read. Private files: folder 0700, files 0600.
struct DiagStore {
    static let limit = 2 * 1024 * 1024, keep = 20
    let folder: URL
    /// Writes to a temporary file first and swaps it in, so a reader never sees half a snapshot. Returns the time stamp, or nil if it was refused.
    func save(_ diag: Any, now: Date = Date()) -> Int? {
        guard JSONSerialization.isValidJSONObject(diag), let data = try? JSONSerialization.data(withJSONObject: diag, options: [.sortedKeys]), data.count <= Self.limit else { return nil }
        let fm = FileManager.default, stamp = Int(now.timeIntervalSince1970 * 1000)
        do {
            try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700]); try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path)
            for name in ["snapshot-\(stamp).json", "latest.json"] {
                let temp = folder.appendingPathComponent(".\(name).\(getpid()).tmp"); try? fm.removeItem(at: temp)
                guard fm.createFile(atPath: temp.path, contents: data, attributes: [.posixPermissions: 0o600]), rename(temp.path, folder.appendingPathComponent(name).path) == 0 else { try? fm.removeItem(at: temp); return nil }
            }
            let old = try fm.contentsOfDirectory(atPath: folder.path).filter { $0.hasPrefix("snapshot-") && $0.hasSuffix(".json") }.sorted { ($0.count, $0) < ($1.count, $1) }.dropLast(Self.keep)
            for f in old { try? fm.removeItem(at: folder.appendingPathComponent(f)) }
            return stamp
        } catch { say("[signal-audio] could not save diagnostics: \(error.localizedDescription)"); return nil }
    }
}

/// Two doors, both on this Mac only and both needing the private key.
/// `port`: Spotify's own page (checked by its Origin). It can change settings and receives the measurements.
/// `port + 1`: local tools. Anything with an Origin header, so any web page, is turned away. A tool can only ask the page for a diagnostic snapshot.
final class Server {
    private struct Client { let connection: NWConnection; var listening = true, watching = true, every = Pace.watched }
    /// For the menu bar player and Discord: what is playing, sent by the page. `tell` sends the other way.
    var onNow: (([String: Any]) -> Void)?, onPresence: ((String, [String: Any]?) -> Void)?, onLeft: (() -> Void)?, onHello: (() -> [String: Any])?
    func tell(_ d: [String: Any]) { for p in pages.values { send(d, to: p.connection) } }
    private let source: AudioSource, key: String, port: UInt16, store: DiagStore
    private var listeners: [NWListener] = [], pages: [ObjectIdentifier: Client] = [:], tools: [ObjectIdentifier: NWConnection] = [:], lastSave = Date.distantPast
    private var current = Settings(), slowed = false, mixing = false, crafting = false, polishing = false
    init(_ s: AudioSource, _ k: String, port p: UInt16, diagnostics: URL) { source = s; key = k; port = p; store = DiagStore(folder: diagnostics); s.onReport = { [weak self] d in self?.report(d) } }

    func start() throws {
        try listen(port, page: true) { $0 == "https://xpui.app.spotify.com" }
        do { try listen(port + 1, page: false) { $0 == nil } } catch { say("[signal-audio] diagnostics door not opened: \(error)") }
    }
    private func listen(_ number: UInt16, page: Bool, _ allowed: @escaping (String?) -> Bool) throws {
        let ws = NWProtocolWebSocket.Options(); ws.autoReplyPing = true; ws.maximumMessageSize = page ? DiagStore.limit + 65536 : 4096
        ws.setClientRequestHandler(source.queue) { _, headers in NWProtocolWebSocket.Response(status: allowed(headers.first { $0.name.lowercased() == "origin" }?.value) ? .accept : .reject, subprotocol: nil) }
        let p = NWParameters.tcp; p.allowLocalEndpointReuse = true; p.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: number)!); p.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
        let l = try NWListener(using: p); listeners.append(l)
        l.stateUpdateHandler = { if case .failed(let e) = $0 { say("[signal-audio] port \(number) busy: \(e)"); if page { exit(2) } } }
        l.newConnectionHandler = { [weak self] c in guard let self else { return }
            c.stateUpdateHandler = { [weak self] s in switch s { case .failed, .cancelled: self?.drop(c); default: break } }
            c.start(queue: self.source.queue); self.receive(c, page: page, known: false)
            self.source.queue.asyncAfter(deadline: .now() + 3) { if self.pages[ObjectIdentifier(c)] == nil && self.tools[ObjectIdentifier(c)] == nil { c.cancel() } } }
        l.start(queue: source.queue)
    }
    private func drop(_ c: NWConnection) {
        c.stateUpdateHandler = nil; tools.removeValue(forKey: ObjectIdentifier(c))
        if pages.removeValue(forKey: ObjectIdentifier(c)) != nil { if pages.isEmpty { slowed = false; mixing = false; crafting = false; polishing = false; onLeft?(); source.vitals(false); source.cue(nil, 0); source.ease(1); source.match(false, 0); source.master(MasterSettings()); source.slow(1, keep: true); source.desk(DeskSettings()); source.studio(StudioSettings()); source.hear(false); source.analyze(Analysis()); source.setPlaying(true) }; wantAudio() }     // with no page left to say so, assume music may play
    }
    /// The quickest page decides. A page that never says (an older one) gets every report.
    private func paceNow() { source.every(pages.values.map(\.every).min() ?? Pace.watched) }
    /// With processing on, keep going when the page reloads so the sound does not jump.
    private func wantAudio() { paceNow(); source.setWatched(pages.values.contains { $0.listening && $0.watching }); source.setWanted(current.enabled || slowed || mixing || crafting || polishing || pages.values.contains(where: \.listening)) }

    private func receive(_ c: NWConnection, page: Bool, known: Bool) {
        c.receiveMessage { [weak self] data, ctx, _, err in guard let self, err == nil else { c.cancel(); return }
            if (ctx?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata)?.opcode == .close { c.cancel(); return }
            var known = known
            if let data {
                // Before the key is checked, and for anything that is not a snapshot, only small messages are read at all.
                let small = data.count <= 16384
                guard known || small else { c.cancel(); return }
                if let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                    if !known { guard let k = j["key"] as? String, same(k, self.key) else { c.cancel(); return }; known = true; if page { self.pages[ObjectIdentifier(c)] = Client(connection: c, listening: j["listen"] as? Bool ?? true); self.wantAudio(); if let h = self.onHello?() { self.send(h, to: c) } } else { self.tools[ObjectIdentifier(c)] = c } }
                    page ? self.fromPage(j, c, small) : self.fromTool(j, c)
                }
            }
            if known { self.receive(c, page: page, known: true) } else { c.cancel() } }
    }
    private func fromPage(_ j: [String: Any], _ c: NWConnection, _ small: Bool) {
        if let d = j["diag"] as? [String: Any], Date().timeIntervalSince(lastSave) >= 0.5 { lastSave = Date(); let at = store.save(d); for t in tools.values { send(at.map { ["saved": $0] } ?? ["error": "The snapshot was refused: too large or not valid"], to: t) } }
        if let v = j["room"] as? [String: Any] {      // 32-bit floats as base64: the only large thing the page may send besides diagnostics
            func floats(_ k: String) -> [Float] { guard let t = v[k] as? String, let d = Data(base64Encoded: t), d.count <= 1_200_000 else { return [] }; return d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }.map { $0.isFinite ? $0 : 0 } }
            source.room(floats("l"), floats("r"), v["rate"] as? Double ?? 0)
        }
        guard small else { return }
        if j["listen"] != nil || j["watch"] != nil { if let v = j["listen"] as? Bool { pages[ObjectIdentifier(c)]?.listening = v }; if let v = j["watch"] as? Bool { pages[ObjectIdentifier(c)]?.watching = v }; wantAudio() }
        if let v = j["playing"] as? Bool { source.setPlaying(v) }
        if let s = j["settings"], let raw = try? JSONSerialization.data(withJSONObject: s), let v = try? JSONDecoder().decode(Settings.self, from: raw) { current = v; source.apply(v); wantAudio() }
        if let a = j["analysis"] as? [String: Any] { source.analyze(Analysis(a)) }
        if let v = j["slow"] as? [String: Any], let r = v["rate"] as? Double { slowed = r < 1; source.slow(r, keep: v["keep"] as? Bool ?? true); wantAudio() }
        if let v = j["desk"] as? [String: Any] { let s = DeskSettings(v); mixing = s.on; source.desk(s); wantAudio() }
        if let v = j["studio"] as? [String: Any] { let s = StudioSettings(v); crafting = s.on; source.studio(s); wantAudio() }
        if let v = j["hear"] as? Bool { source.hear(v) }
        if let v = j["master"] as? [String: Any] { let s = MasterSettings(v); polishing = s.on; source.master(s); wantAudio() }
        if let v = j["match"] as? [String: Any] { source.match(v["on"] as? Bool ?? false, v["rate"] as? Double ?? 44100) }
        if let v = j["pace"] as? String { source.portion(v) }
        if j["bench"] != nil { source.bench() }
        if let v = j["cue"] as? [String: Any] { source.cue(v["uid"] as? String, v["gain"] as? Double ?? 0.7) }
        if j["devices"] != nil { source.devices() }
        if let v = j["vitals"] as? Bool { source.vitals(v) }
        if let v = j["ease"] as? Double { source.ease(v) }
        if let v = j["every"] as? Double { pages[ObjectIdentifier(c)]?.every = v.isFinite ? min(max(v, Pace.watched), 1) : Pace.watched; paceNow() }
        if let v = j["now"] as? [String: Any] { onNow?(v) }
        if let v = j["presence"] as? [String: Any] { onPresence?(v["id"] as? String ?? "", v["activity"] as? [String: Any]) }
        if let v = j["deck"] as? [String: Any] { source.deskDo(v) }
        if let v = j["moved"] as? Double { source.slowMoved(v) } else if j["jumped"] != nil { source.slowMoved(nil) }
        if j["reset"] != nil { source.resetMeter() }
    }
    private func fromTool(_ j: [String: Any], _ c: NWConnection) {
        guard j["ask"] as? String == "diag" else { return }
        if pages.isEmpty { return send(["error": "Spotify is not connected to Signal Audio"], to: c) }
        for p in pages.values { send(["ask": "diag"], to: p.connection) }
    }
    private func report(_ d: [String: Any]) { let to = pages.values.filter(\.listening); guard !to.isEmpty, let data = try? JSONSerialization.data(withJSONObject: d) else { return }; for p in to { send(data, to: p.connection) } }
    private func send(_ d: [String: Any], to c: NWConnection) { if let data = try? JSONSerialization.data(withJSONObject: d) { send(data, to: c) } }
    private func send(_ data: Data, to c: NWConnection) {
        let ctx = NWConnection.ContentContext(identifier: "m", metadata: [NWProtocolWebSocket.Metadata(opcode: .text)])
        c.send(content: data, contentContext: ctx, isComplete: true, completion: .contentProcessed { if $0 != nil { c.cancel() } })
    }
}
/// Compares keys without revealing, through timing, how much of a guess was right.
private func same(_ a: String, _ b: String) -> Bool { let x = Array(a.utf8), y = Array(b.utf8); guard x.count == y.count else { return false }; var d: UInt8 = 0; for i in x.indices { d |= x[i] ^ y[i] }; return d == 0 }
