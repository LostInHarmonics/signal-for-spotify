// Signal Audio: listens to Spotify's output through macOS's audio tap, measures it, and can process it.
// Nothing is recorded or saved. It talks only to this Mac (127.0.0.1), with a private key.
import AppKit

let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Signal Audio")

final class App: NSObject, NSApplicationDelegate {
    let engine = Engine(); var server: Server?, item: NSStatusItem?
    func applicationDidFinishLaunching(_ n: Notification) {
        guard let key = try? String(contentsOf: support.appendingPathComponent("key"), encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines), key.count >= 32 else { say("[signal-audio] no key; run install.sh"); exit(1) }
        server = Server(engine, key, port: 47613, diagnostics: support.appendingPathComponent("diagnostics")); do { try server?.start() } catch { say("[signal-audio] \(error)"); exit(2) }
        let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength); i.button?.image = NSImage(systemSymbolName: "waveform", accessibilityDescription: "Signal Audio"); let m = NSMenu()
        m.addItem(withTitle: "Signal Audio for Spotify", action: nil, keyEquivalent: ""); m.addItem(.separator()); m.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"); i.menu = m; item = i
    }
    func applicationWillTerminate(_ n: Notification) { engine.queue.sync { engine.stop() } }
}
let app = NSApplication.shared, delegate = App(); app.delegate = delegate; app.setActivationPolicy(.accessory); app.run()
