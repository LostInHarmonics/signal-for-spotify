// Signal Audio: listens to Spotify's output through macOS's audio tap, measures it, and can process it.
// Nothing is recorded or saved. It talks only to this Mac: Spotify's page (127.0.0.1, with a private key) and, if you switch it on, Discord's app.
import AppKit
import SwiftUI

final class App: NSObject, NSApplicationDelegate, NSPopoverDelegate {
    let engine = Engine(), around = Surroundings(), mini = MiniModel(), pop = NSPopover(); var server: Server?, item: NSStatusItem?, presence: Presence?
    func applicationDidFinishLaunching(_ n: Notification) {
        guard let key = try? String(contentsOf: support.appendingPathComponent("key"), encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines), key.count >= 32 else { say("[signal-audio] no key; run install.sh"); exit(1) }
        let s = Server(engine, key, port: 47613, diagnostics: support.appendingPathComponent("diagnostics")), p = Presence(engine.queue); server = s; presence = p; do { try s.start() } catch { say("[signal-audio] \(error)"); exit(2) }
        s.onNow = { [weak self] j in DispatchQueue.main.async { self?.mini.set(j) } }; s.onLeft = { [weak self] in p.set("", nil); DispatchQueue.main.async { self?.mini.connected = false } }; s.onPresence = { p.set($0, $1) }; p.onState = { s.tell(["presence": $0]) }
        mini.send = { [weak self] d in self?.engine.queue.async { s.tell(d) }; if d["do"] as? String == "show" { self?.pop.performClose(nil); if let a = NSRunningApplication.runningApplications(withBundleIdentifier: "com.spotify.client").first { a.activate() } } }
        engine.queue.async { s.onHello = { ["power": Surroundings.power, "presence": p.state] } }; around.onPower = { d in self.engine.queue.async { s.tell(["power": d]) } }; around.onMemory = { s.tell(["memory": $0]) }; around.start(engine.queue)
        let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength); i.button?.image = NSImage(systemSymbolName: "waveform", accessibilityDescription: "Signal Audio"); i.button?.target = self; i.button?.action = #selector(click); i.button?.sendAction(on: [.leftMouseUp, .rightMouseUp]); item = i
        pop.behavior = .transient; pop.delegate = self
    }
    /// Click: the player. Right-click or Control-click: the menu.
    @objc func click() {
        guard let b = item?.button else { return }; let e = NSApp.currentEvent
        if e?.type == .rightMouseUp || e?.modifierFlags.contains(.control) == true { let m = NSMenu(); m.addItem(withTitle: "Signal Audio for Spotify", action: nil, keyEquivalent: ""); m.addItem(.separator()); m.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"); item?.menu = m; b.performClick(nil); item?.menu = nil; return }
        if pop.isShown { pop.performClose(nil) } else { pop.contentViewController = NSHostingController(rootView: MiniView(m: mini)); pop.show(relativeTo: b.bounds, of: b, preferredEdge: .minY); pop.contentViewController?.view.window?.makeKey() }
    }
    /// The view is thrown away when it closes, so it costs nothing while nobody looks.
    func popoverDidClose(_ n: Notification) { pop.contentViewController = nil }
    func applicationWillTerminate(_ n: Notification) { engine.queue.sync { presence?.set("", nil); engine.stop(); engine.letGo() } }
}
let app = NSApplication.shared, delegate = App(); app.delegate = delegate; app.setActivationPolicy(.accessory); app.run()
