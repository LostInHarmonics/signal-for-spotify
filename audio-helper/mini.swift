import SwiftUI
import AppKit

/// What the page tells the menu bar player. The buttons only send words back to the page; it does the rest.
final class MiniModel: ObservableObject {
    struct Now: Equatable { var name = "", artists = "", image = "", duration = 0.0, position = 0.0, at = Date(), paused = true, liked = false, speed = 1.0, color = "" }
    @Published var now: Now?
    @Published var picture: NSImage?
    @Published var connected = false
    var send: (([String: Any]) -> Void)?, shown = ""
    static func read(_ j: [String: Any]) -> Now? { guard let n = j["name"] as? String, !n.isEmpty else { return nil }; func d(_ k: String) -> Double { let v = j[k] as? Double ?? 0; return v.isFinite ? max(0, v) : 0 }; return Now(name: String(n.prefix(300)), artists: String((j["artists"] as? String ?? "").prefix(300)), image: j["image"] as? String ?? "", duration: d("duration"), position: d("position"), at: Date(), paused: j["paused"] as? Bool ?? true, liked: j["liked"] as? Bool ?? false, speed: min(max(d("speed"), 0.25), 4), color: j["color"] as? String ?? "") }
    func set(_ j: [String: Any]) {
        now = Self.read(j); connected = true; guard let n = now, n.image != shown else { return }; shown = n.image; picture = nil; guard let u = URL(string: n.image), u.scheme == "https", u.host == "i.scdn.co" else { return }     // covers only, from Spotify's own server
        URLSession.shared.dataTask(with: u) { [weak self] d, _, _ in guard let d, d.count < 4_000_000, let i = NSImage(data: d) else { return }; DispatchQueue.main.async { if self?.shown == n.image { self?.picture = i } } }.resume()
    }
    func place(_ t: Date) -> Double { guard let n = now else { return 0 }; return min(n.duration, n.position + (n.paused ? 0 : t.timeIntervalSince(n.at) * 1000 * n.speed)) }
}
struct MiniView: View {
    @ObservedObject var m: MiniModel; @Environment(\.accessibilityReduceMotion) var calm
    private func clock(_ ms: Double) -> String { let s = Int(ms / 1000); return String(format: "%d:%02d", s / 60, s % 60) }
    private func key(_ icon: String, _ name: String, _ what: String, big: Bool = false, on: Bool = false) -> some View { Button { m.send?(["do": what]) } label: { Image(systemName: icon).font(.system(size: big ? 22 : 15, weight: .semibold)).frame(width: big ? 44 : 32, height: big ? 44 : 32).background(big ? AnyShapeStyle(tint) : AnyShapeStyle(.clear), in: Circle()).foregroundStyle(big ? .white : on ? tint : .primary) }.buttonStyle(.plain).help(name).accessibilityLabel(name) }
    private var tint: Color { var v: UInt64 = 0; let h = (m.now?.color ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "#")); return h.count == 6 && Scanner(string: h).scanHexInt64(&v) ? Color(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255) : .accentColor }
    var body: some View {
        Group { if let n = m.now, m.connected {
            VStack(spacing: 12) {
                HStack(spacing: 12) { Group { if let p = m.picture { Image(nsImage: p).resizable().scaledToFill() } else { Rectangle().fill(.quaternary) } }.frame(width: 72, height: 72).clipShape(RoundedRectangle(cornerRadius: 10)); VStack(alignment: .leading, spacing: 3) { Text(n.name).font(.system(size: 14, weight: .semibold)).lineLimit(2); Text(n.artists).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1) }; Spacer(minLength: 0) }
                TimelineView(.periodic(from: .now, by: n.paused ? 60 : 1)) { t in let p = m.place(t.date); VStack(spacing: 4) { GeometryReader { g in ZStack(alignment: .leading) { Capsule().fill(.quaternary); Capsule().fill(tint).frame(width: n.duration > 0 ? g.size.width * p / n.duration : 0) }.contentShape(Rectangle()).onTapGesture { at in m.send?(["do": "seek", "to": (at.x / g.size.width * n.duration).rounded()]) } }.frame(height: 5); HStack { Text(clock(p)); Spacer(); Text(clock(n.duration)) }.font(.system(size: 11).monospacedDigit()).foregroundStyle(.secondary) } }.accessibilityElement(children: .ignore).accessibilityLabel("Position in the song")
                HStack(spacing: 10) { key(n.liked ? "heart.fill" : "heart", n.liked ? "Remove from Liked Songs" : "Add to Liked Songs", "like", on: n.liked); key("backward.fill", "Previous", "previous"); key(n.paused ? "play.fill" : "pause.fill", n.paused ? "Play" : "Pause", "toggle", big: true); key("forward.fill", "Next", "next"); key("macwindow", "Show Spotify", "show") }
            }.padding(14)
        } else { VStack(spacing: 8) { Image(systemName: "waveform").font(.system(size: 26)).foregroundStyle(.secondary); Text(m.connected ? "Nothing is playing" : "Open Spotify to control it here").font(.system(size: 13)); if !m.connected { Text("If Spotify is open, switch on the menu bar player there: Workspace, layout System.").font(.system(size: 11)).foregroundStyle(.secondary).multilineTextAlignment(.center) } }.padding(20) } }.frame(width: 300)
    }
}
