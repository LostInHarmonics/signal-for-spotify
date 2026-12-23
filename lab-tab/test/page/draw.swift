import AppKit
import WebKit
// Shows a page off screen, prints window.result and saves a picture. usage: draw <html> <png>
let a = CommandLine.arguments, html = try! String(contentsOfFile: a[1], encoding: .utf8), app = NSApplication.shared; app.setActivationPolicy(.accessory)
let win = NSWindow(contentRect: CGRect(x: -20000, y: 0, width: 1200, height: 1000), styleMask: .borderless, backing: .buffered, defer: false), w = WKWebView(frame: CGRect(x: 0, y: 0, width: 1200, height: 1000)); win.contentView = w; win.orderFrontRegardless(); w.loadHTMLString(html, baseURL: nil); let from = Date()
func look() { w.evaluateJavaScript("window.result?JSON.stringify(result):null") { r, _ in
    if r is String || Date().timeIntervalSince(from) > 25 { w.evaluateJavaScript("errs.join(' | ')") { e, _ in print(r as? String ?? "no result; errors: \(e ?? "")"); w.takeSnapshot(with: nil) { i, _ in if let t = i?.tiffRepresentation { try? NSBitmapImageRep(data: t)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2])) }; exit(r is String ? 0 : 1) } } }
    else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: look) } } }
look(); app.run()
