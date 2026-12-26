// Draws pages with the WebKit built into macOS, for Macs without a Chromium browser. Reads one JSON command a line, answers with one JSON line each.
// { "open": url, "w": 1280, "h": 800 }, { "run": "javascript" } (may use await; its value is returned), { "shot": "/path.png", "scale": 1.5 }
import AppKit
import WebKit
final class Stage: NSObject, WKNavigationDelegate {
    let web: WKWebView, win: NSWindow; var ready: (() -> Void)?
    override init() {
        let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
        // A window nobody can see gets no animation frames, so they come from a timer here
        c.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = clearTimeout; Object.defineProperty(document, 'hidden', { get: () => false }); Element.prototype.setPointerCapture = () => {}", injectionTime: .atDocumentStart, forMainFrameOnly: true)); web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: c)
        win = NSWindow(contentRect: web.frame, styleMask: [.borderless], backing: .buffered, defer: false); super.init(); win.contentView = web; win.setFrameOrigin(NSPoint(x: -20000, y: -20000)); win.orderBack(nil); web.navigationDelegate = self      // far off screen
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { ready?(); ready = nil }
    func say(_ o: [String: Any]) { let d = (try? JSONSerialization.data(withJSONObject: o)) ?? Data("{\"error\":\"could not be written as JSON\"}".utf8); print(String(data: d, encoding: .utf8)!); fflush(stdout) }
    func act(_ j: [String: Any]) {
        if let u = (j["open"] as? String).flatMap(URL.init(string:)) { let s = NSSize(width: j["w"] as? Double ?? 1280, height: j["h"] as? Double ?? 800); win.setContentSize(s); web.setFrameSize(s); ready = { self.say(["ok": true]) }; web.load(URLRequest(url: u)) }
        else if let x = j["run"] as? String { web.callAsyncJavaScript("const v = await (0, eval)(code); return v === undefined ? null : JSON.stringify(v)", arguments: ["code": x], in: nil, in: .page) { r in switch r { case .success(let v): self.say(["value": v as? String ?? NSNull()]); case .failure(let e): self.say(["error": (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? e.localizedDescription]) } } }
        else if let f = j["shot"] as? String {
            let c = WKSnapshotConfiguration(); c.snapshotWidth = NSNumber(value: web.frame.width * (j["scale"] as? Double ?? 1) / (win.backingScaleFactor)); c.afterScreenUpdates = true
            web.takeSnapshot(with: c) { im, e in guard let im, let t = im.tiffRepresentation, let r = NSBitmapImageRep(data: t), let d = f.hasSuffix(".jpg") ? r.representation(using: .jpeg, properties: [.compressionFactor: 0.88]) : r.representation(using: .png, properties: [:]) else { return self.say(["error": e?.localizedDescription ?? "no picture"]) }; do { try d.write(to: URL(fileURLWithPath: f)); self.say(["ok": true, "w": r.pixelsWide, "h": r.pixelsHigh]) } catch { self.say(["error": error.localizedDescription]) } }
        } else { say(["error": "unknown command"]) }
    }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let stage = Stage()
Thread.detachNewThread { while let l = readLine() { if let j = (try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any] { DispatchQueue.main.async { stage.act(j) } } }; DispatchQueue.main.async { exit(0) } }
app.run()
