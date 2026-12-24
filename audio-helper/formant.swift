import Foundation
import Accelerate

/// Keeps voices sounding like the same person when the pitch is changed. Shifting moves everything, also the resonances of the throat, which is what makes a raised voice sound tiny.
/// This looks at the smooth outline of each short stretch, and bends it back to where it was, leaving the notes where they are.
final class Formant {
    static let N = 2048, hop = 512
    private let f = Fourier(11), half = 1024; private var inBuf: [Float], outBuf: [Float], win: [Float], re: [Float], im: [Float], time: [Float], logs: [Float], cr: [Float], ci: [Float], env: [Float], peaks: [Float], power: [Float], fill = 0, keep: Int, smooth: [[Float]]; private let fs: Double
    /// How far the pitch was moved: 2 is an octave up.
    var ratio = 1.0
    var delay: Int { Self.N }
    init(_ fs: Double) { self.fs = fs; let N = Self.N; inBuf = [Float](repeating: 0, count: N * 2); outBuf = [Float](repeating: 0, count: N * 2); win = (0..<N).map { Float(sqrt(0.5 - 0.5 * cos(2 * .pi * Double($0) / Double(N)))) }; re = [Float](repeating: 0, count: N / 2); im = re; time = [Float](repeating: 0, count: N); logs = time; cr = re; ci = re; env = [Float](repeating: 0, count: N / 2 + 1); keep = max(24, Int(0.0026 * fs)); peaks = logs; power = [1, 1]; smooth = [[Float]](repeating: [Float](repeating: 1, count: N / 2), count: 2) }
    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        let N = Self.N, H = Self.hop
        for i in 0..<n {
            let p = N - H + fill; inBuf[p] = l[i]; inBuf[N + p] = r[i]; l[i] = outBuf[fill]; r[i] = outBuf[N + fill]; fill += 1
            if fill == H { fill = 0; for c in 0..<2 { outBuf.withUnsafeMutableBufferPointer { b in let q = b.baseAddress! + c * N; memmove(q, q + H, (N - H) * 4); memset(q + N - H, 0, H * 4) }; frame(c); inBuf.withUnsafeMutableBufferPointer { b in let q = b.baseAddress! + c * N; memmove(q, q + H, (N - H) * 4) } } }
        }
    }
    private func frame(_ c: Int) {
        let N = Self.N; for i in 0..<N { time[i] = inBuf[c * N + i] * win[i] }; f.forward(time, &re, &im); let dc = re[0], ny = im[0]
        if abs(ratio - 1) > 1e-4 {
            // the outline: the logarithm of the spectrum with only its slow waves kept
            var top: Float = 1e-9; for k in 1..<half { let m = hypotf(re[k], im[k]); logs[k] = m; top = max(top, m) }; let low = top * 1e-4; for k in 1..<half { logs[k] = logf(max(logs[k], low)); logs[N - k] = logs[k] }; logs[0] = logs[1]; logs[half] = logs[half - 1]; for k in 0..<N { peaks[k] = logs[k] }
            // smoothed a few times over whatever is higher, so it rests on the tops of the notes instead of falling between them
            for turn in 0..<5 {
                f.forward(peaks, &cr, &ci); for k in keep..<half { cr[k] = 0; ci[k] = 0 }; for k in 0..<keep { let w = k * 2 < keep ? 1 : 0.5 + 0.5 * cosf(.pi * Float(k * 2 - keep) / Float(keep)); cr[k] *= w; ci[k] *= w }; ci[0] = 0; f.back(cr, ci, &time); if turn < 4 { for k in 0..<N { peaks[k] = max(logs[k], time[k]) } } }; for k in 0...half { env[k] = time[k] }
            // what was at `k` came from `k / ratio`, so the outline that belongs at `k` is now found at `k * ratio`
            let R = Float(ratio); var was: Float = 0, new: Float = 0; for k in 1..<half { let at = min(Float(half), Float(k) * R), a = Int(at), t = at - Float(a), want = env[a] * (1 - t) + env[min(half, a + 1)] * t; let g = expf(min(max(want - env[k], -4), 2.1)); smooth[c][k] += (g - smooth[c][k]) * 0.6; was += re[k] * re[k] + im[k] * im[k]; re[k] *= smooth[c][k]; im[k] *= smooth[c][k]; new += re[k] * re[k] + im[k] * im[k] }
            if new > 1e-12 { power[c] += (min(max(sqrtf(was / new), 0.25), 4) - power[c]) * 0.3 }; for k in 1..<half { re[k] *= power[c]; im[k] *= power[c] }        // as loud as before
        }
        re[0] = dc; im[0] = ny; f.back(re, im, &time); let s: Float = 0.5; for i in 0..<N { outBuf[c * N + i] += time[i] * win[i] * s }
    }
}
