import Foundation

/// Shows what you play on your Discord profile, through the door Discord's own app opens on this Mac. Off until you switch it on and enter an application ID from Discord's developer site.
/// Discord decides who sees it, by your own activity settings there. Nothing else is sent, and nothing is read from Discord except whether it worked.
final class Presence {
    private var fd: Int32 = -1, id = "", wanted: [String: Any]?, tries = 0, retry: DispatchWorkItem?, sentAt = 0.0, waiting: DispatchWorkItem?; private let queue: DispatchQueue, folder: String
    /// "off", "on", "closed" (Discord isn't running) or Discord's own error text.
    private(set) var state = "off" { didSet { if state != oldValue { onState?(state) } } }; var onState: ((String) -> Void)?
    init(_ q: DispatchQueue, folder: String = NSTemporaryDirectory()) { queue = q; self.folder = folder }
    /// One message: a kind, the length, then JSON. All numbers little-endian.
    static func frame(_ op: UInt32, _ j: [String: Any]) -> Data { let body = (try? JSONSerialization.data(withJSONObject: j, options: .sortedKeys)) ?? Data(); var d = Data(); for v in [op, UInt32(body.count)] { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }; return d + body }
    static func unframe(_ d: Data) -> (op: UInt32, json: [String: Any], used: Int)? { guard d.count >= 8 else { return nil }; let b = [UInt8](d), n = { (i: Int) in UInt32(b[i]) | UInt32(b[i + 1]) << 8 | UInt32(b[i + 2]) << 16 | UInt32(b[i + 3]) << 24 }, len = Int(n(4)); guard len < 65536, b.count >= 8 + len else { return nil }; return (n(0), (try? JSONSerialization.jsonObject(with: Data(b[8..<(8 + len)]))) as? [String: Any] ?? [:], 8 + len) }
    /// Only fields Discord knows, cut to the lengths it accepts (2 to 128 characters).
    static func clean(_ a: [String: Any]) -> [String: Any] {
        func t(_ v: Any?) -> String? { guard let s = (v as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), s.count >= 2 else { return nil }; return String(s.prefix(128)) }; var o: [String: Any] = ["type": 2, "instance": false]; if let s = t(a["details"]) { o["details"] = s }; if let s = t(a["state"]) { o["state"] = s }
        var im: [String: Any] = [:]; if let u = a["image"] as? String, u.hasPrefix("https://i.scdn.co/image/"), u.count < 256 { im["large_image"] = u }; if let s = t(a["imageText"]) { im["large_text"] = s }; if !im.isEmpty { o["assets"] = im }; if let s = a["start"] as? Double, s > 1e12 { var q: [String: Any] = ["start": Int(s)]; if let e = a["end"] as? Double, e > s { q["end"] = Int(e) }; o["timestamps"] = q }
        if let u = a["link"] as? String, u.hasPrefix("https://open.spotify.com/track/"), u.count < 256 { o["buttons"] = [["label": "Listen on Spotify", "url": u]] }; return o
    }
    /// activity nil takes it off the profile; an empty id switches everything off.
    func set(_ newId: String, _ activity: [String: Any]?) {
        guard newId.count >= 15, newId.count <= 22, newId.allSatisfy(\.isNumber) else { wanted = nil; close(); state = "off"; return }; if newId != id { close(); id = newId; tries = 0 }; wanted = activity.map(Self.clean); if fd < 0 { open() } else { push() }
    }
    private func close() { retry?.cancel(); retry = nil; waiting?.cancel(); waiting = nil; if fd >= 0 { Darwin.close(fd); fd = -1 } }
    private func open() {
        retry?.cancel(); retry = nil; for i in 0..<10 { var a = sockaddr_un(); a.sun_family = sa_family_t(AF_UNIX); let p = (folder as NSString).appendingPathComponent("discord-ipc-\(i)"); guard p.utf8.count < 104, FileManager.default.fileExists(atPath: p) else { continue }; _ = withUnsafeMutablePointer(to: &a.sun_path) { $0.withMemoryRebound(to: CChar.self, capacity: 104) { strncpy($0, p, 103) } }
            let s = socket(AF_UNIX, SOCK_STREAM, 0); guard s >= 0 else { continue }; var one: Int32 = 1, tv = timeval(tv_sec: 2, tv_usec: 0); setsockopt(s, SOL_SOCKET, SO_NOSIGPIPE, &one, 4); setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size)); setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))
            guard withUnsafePointer(to: &a, { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(s, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }) == 0 else { Darwin.close(s); continue }; fd = s
            guard send(Self.frame(0, ["v": 1, "client_id": id])), let r = receive() else { close(); break }; if r.op == 2 { state = r.json["message"] as? String ?? "Discord refused"; close(); return }; state = "on"; tries = 0; push(); return }
        state = "closed"; tries += 1; let w = DispatchWorkItem { [weak self] in guard let self, self.wanted != nil else { return }; self.open() }; retry = w; queue.asyncAfter(deadline: .now() + min(300, 15 * pow(2, Double(min(tries, 5)))), execute: w)
    }
    private func send(_ d: Data) -> Bool { var at = 0; return d.withUnsafeBytes { b in while at < d.count { let n = write(fd, b.baseAddress! + at, d.count - at); if n <= 0 { return false }; at += n }; return true } }
    private func receive() -> (op: UInt32, json: [String: Any])? { var got = Data(); while got.count < 70000 { if let f = Self.unframe(got) { return (f.op, f.json) }; var b = [UInt8](repeating: 0, count: 4096); let n = read(fd, &b, 4096); if n <= 0 { return nil }; got.append(contentsOf: b.prefix(n)) }; return nil }
    /// Discord takes at most about one change in four seconds; only the newest is kept.
    private func push() {
        let now = Double(DispatchTime.now().uptimeNanoseconds) / 1e9, left = sentAt + 4 - now; waiting?.cancel(); waiting = nil; if left > 0 { let w = DispatchWorkItem { [weak self] in self?.push() }; waiting = w; queue.asyncAfter(deadline: .now() + left, execute: w); return }; sentAt = now
        guard send(Self.frame(1, ["cmd": "SET_ACTIVITY", "nonce": UUID().uuidString, "args": ["pid": Int(getpid()), "activity": wanted.map { $0 as Any } ?? NSNull()]])), let r = receive() else { close(); if wanted != nil { open() } else { state = "closed" }; return }; if r.json["evt"] as? String == "ERROR" { state = ((r.json["data"] as? [String: Any])?["message"] as? String) ?? "Discord refused" } else { state = "on" }
    }
}
