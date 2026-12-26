// film <list> <seconds> <out.mp4> : joins pictures into an H.264 video at 30 frames a second. list: "seconds<tab>file" per line, in order.
import AVFoundation
import AppKit
let a = CommandLine.arguments, list = try String(contentsOfFile: a[1], encoding: .utf8).split(separator: "\n").map { l -> (Double, String) in let p = l.split(separator: "\t"); return (Double(p[0])!, String(p[1])) }
let length = Double(a[2])!, out = URL(fileURLWithPath: a[3]); try? FileManager.default.removeItem(at: out)
func picture(_ f: String) -> CGImage { NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: f)))!.cgImage! }
let first = picture(list[0].1), W = first.width / 2 * 2, H = first.height / 2 * 2, w = try AVAssetWriter(outputURL: out, fileType: .mp4)
let i = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H, AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 2_600_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 90]])
let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: i, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H])
w.shouldOptimizeForNetworkUse = true; w.add(i); w.startWriting(); w.startSession(atSourceTime: .zero)
var k = 0, shown = -1, img = first
for f in 0..<Int(length * 30) {
    let t = Double(f) / 30; while k + 1 < list.count && list[k + 1].0 <= t { k += 1 }; if k != shown { img = picture(list[k].1); shown = k }
    while !i.isReadyForMoreMediaData { usleep(2000) }
    var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &b); CVPixelBufferLockBaseAddress(b!, [])
    let c = CGContext(data: CVPixelBufferGetBaseAddress(b!), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b!), space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    c.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H)); CVPixelBufferUnlockBaseAddress(b!, []); ad.append(b!, withPresentationTime: CMTime(value: CMTimeValue(f), timescale: 30))
}
i.markAsFinished(); let done = DispatchSemaphore(value: 0); w.finishWriting { done.signal() }; done.wait()
print("\(W)x\(H), \(String(format: "%.1f", length)) s, \(try FileManager.default.attributesOfItem(atPath: out.path)[.size] as! Int / 1024) KB")
