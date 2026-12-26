import Foundation
import AudioToolbox
import Accelerate

struct StudioSettings: Equatable {
    var on = false, bypass = false
    var stems = false, vocals = 1.0, drums = 1.0, bass = 1.0, other = 1.0
    var tape = 0.0, wow = 0.0, flutter = 0.0, width = 1.0, mid = [0.0, 0.0, 0.0], side = [0.0, 0.0, 0.0]
    var graphic = false, bands = [Double](repeating: 0, count: 31)
    var reverb = 0.0, decay = 2.5, room = 0.6, damp = 0.4, pre = 20.0      // decay in seconds, pre-delay in ms
    var reverse = 0.0, reverseTime = 0.8, room2 = false, roomMix = 1.0     // room2: use the imported response; roomMix: 1 = only through it (correction), less = blended in (reverb)
    init() {}
    init(_ j: [String: Any]) {
        func n(_ k: String, _ a: Double, _ b: Double, _ d: Double) -> Double { guard let v = j[k] as? Double, v.isFinite else { return d }; return min(max(v, a), b) }
        func l(_ k: String, _ count: Int, _ most: Double) -> [Double] { guard let v = j[k] as? [Double], v.count == count else { return [Double](repeating: 0, count: count) }; return v.map { $0.isFinite ? min(max($0, -most), most) : 0 } }
        on = j["on"] as? Bool ?? false; bypass = j["bypass"] as? Bool ?? false; stems = j["stems"] as? Bool ?? false; graphic = j["graphic"] as? Bool ?? false; room2 = j["room2"] as? Bool ?? false
        vocals = n("vocals", 0, 1, 1); drums = n("drums", 0, 1, 1); bass = n("bass", 0, 1, 1); other = n("other", 0, 1, 1); tape = n("tape", 0, 1, 0); wow = n("wow", 0, 1, 0); flutter = n("flutter", 0, 1, 0); width = n("width", 0, 2, 1)
        mid = l("mid", 3, 12); side = l("side", 3, 12); bands = l("bands", 31, 12); reverb = n("reverb", 0, 1, 0); decay = n("decay", 0.2, 12, 2.5); room = n("room", 0, 1, 0.6); damp = n("damp", 0, 1, 0.4); pre = n("pre", 0, 250, 20); reverse = n("reverse", 0, 1, 0); roomMix = n("roomMix", 0, 1, 1); reverseTime = n("reverseTime", 0.2, 1.5, 0.8)
    }
}

private func room(_ n: Int) -> UnsafeMutablePointer<Float> { calloc(n, 4)!.assumingMemoryBound(to: Float.self) }

/// A stereo delay whose length can be anything up to its size, also between samples.
private final class Line {
    let size: Int; private let d: UnsafeMutablePointer<Float>; private var at = 0
    init(_ n: Int) { size = max(16, n); d = room(size * 2) }; deinit { free(d) }
    @inline(__always) func put(_ l: Double, _ r: Double) { at = at + 1 == size ? 0 : at + 1; d[at * 2] = Float(l); d[at * 2 + 1] = Float(r) }
    @inline(__always) func get(_ back: Int) -> (Double, Double) { var i = at - back; if i < 0 { i += size }; return (Double(d[i * 2]), Double(d[i * 2 + 1])) }
    @inline(__always) func get(_ back: Double) -> (Double, Double) { let w = Int(back), p = back - Double(w), a = get(w), b = get(w + 1); return (a.0 + (b.0 - a.0) * p, a.1 + (b.1 - a.1) * p) }
}

/// A room with adjustable size, decay, damping and pre-delay: eight combs and four all-passes a side.
private final class Hall {
    private static let combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116], passes = [225, 556, 441, 341]
    let fs: Double; private let mem: UnsafeMutablePointer<Float>, start = UnsafeMutablePointer<Int>.allocate(capacity: 24), at = UnsafeMutablePointer<Int>.allocate(capacity: 24), len = UnsafeMutablePointer<Int>.allocate(capacity: 24), most = UnsafeMutablePointer<Int>.allocate(capacity: 24)
    private let state = UnsafeMutablePointer<Double>.allocate(capacity: 16), back = UnsafeMutablePointer<Double>.allocate(capacity: 16), pre: Line; private var damp = 0.3, preLen = 0, size = 0.0
    init(_ fs: Double) {
        self.fs = fs; var total = 0
        for s in 0..<2 { for (i, n) in (Self.combs + Self.passes).enumerated() { let k = s * 12 + i; most[k] = Int(Double(n + s * 23) * fs / 44100 * (i < 8 ? 2.2 : 1)) + 4; start[k] = total; at[k] = 0; len[k] = most[k] / 2; total += most[k] } }
        mem = room(total); state.initialize(repeating: 0, count: 16); back.initialize(repeating: 0.8, count: 16); pre = Line(Int(0.26 * fs))
    }
    deinit { free(mem); start.deallocate(); at.deallocate(); len.deallocate(); most.deallocate(); state.deallocate(); back.deallocate() }
    func set(decay: Double, room: Double, damp d: Double, pre p: Double) {
        damp = d * 0.8; preLen = min(Int(p / 1000 * fs), pre.size - 2)
        for s in 0..<2 { for (i, n) in (Self.combs + Self.passes).enumerated() { let k = s * 12 + i; if room != size { let want = min(most[k], Int(Double(n + s * 23) * fs / 44100 * (i < 8 ? 0.55 + room * 1.6 : 1))); len[k] = max(8, want); if at[k] >= len[k] { at[k] = 0 } }; if i < 8 { back[s * 8 + i] = pow(0.001, Double(len[k]) / fs / decay) } } }      // -60 dB after `decay` seconds
        size = room
    }
    @inline(__always) func tick(_ l: Double, _ r: Double) -> (Double, Double) {
        pre.put(l, r); let x = pre.get(preLen); return (side(0, (x.0 * 0.75 + x.1 * 0.25) * 0.12), side(1, (x.1 * 0.75 + x.0 * 0.25) * 0.12))
    }
    @inline(__always) private func side(_ s: Int, _ x: Double) -> Double {
        var out = 0.0
        for c in 0..<8 { let k = s * 12 + c, p = start[k] + at[k], v = Double(mem[p]), q = s * 8 + c; state[q] = v * (1 - damp) + state[q] * damp; mem[p] = Float(x + state[q] * back[q]); at[k] = at[k] + 1 >= len[k] ? 0 : at[k] + 1; out += c & 1 == 0 ? v : -v }
        for a in 8..<12 { let k = s * 12 + a, p = start[k] + at[k], v = Double(mem[p]), y = v - out * 0.5; mem[p] = Float(out + v * 0.5); at[k] = at[k] + 1 >= len[k] ? 0 : at[k] + 1; out = y }
        return out
    }
}

/// Real FFT helper with its own buffers.
final class Fourier {
    let n: Int, half: Int; private let log: vDSP_Length, setup: FFTSetup, re: UnsafeMutablePointer<Float>, im: UnsafeMutablePointer<Float>
    init(_ power: Int) { n = 1 << power; half = n / 2; log = vDSP_Length(power); setup = vDSP_create_fftsetup(log, FFTRadix(kFFTRadix2))!; re = room(half); im = room(half) }
    deinit { vDSP_destroy_fftsetup(setup); free(re); free(im) }
    /// Result is packed: the last frequency sits in the first imaginary place.
    func forward(_ x: UnsafePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ i: UnsafeMutablePointer<Float>) { var s = DSPSplitComplex(realp: r, imagp: i); x.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ctoz($0, 2, &s, 1, vDSP_Length(half)) }; vDSP_fft_zrip(setup, &s, 1, log, FFTDirection(FFT_FORWARD)) }
    func back(_ r: UnsafePointer<Float>, _ i: UnsafePointer<Float>, _ x: UnsafeMutablePointer<Float>) { memcpy(re, r, half * 4); memcpy(im, i, half * 4); var s = DSPSplitComplex(realp: re, imagp: im); vDSP_fft_zrip(setup, &s, 1, log, FFTDirection(FFT_INVERSE)); x.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ztoc(&s, 1, $0, 2, vDSP_Length(half)) }; var g = 1 / Float(2 * n); vDSP_vsmul(x, 1, &g, x, 1, vDSP_Length(n)) }
}

/// Convolution with a long stereo response, in blocks. Adds one block of delay.
final class Convolver {
    static let block = 1024
    let parts: Int, length: Int; private let f = Fourier(11), B = Convolver.block
    private let hr: UnsafeMutablePointer<Float>, hi: UnsafeMutablePointer<Float>, xr: UnsafeMutablePointer<Float>, xi: UnsafeMutablePointer<Float>, last: UnsafeMutablePointer<Float>, input: UnsafeMutablePointer<Float>, output: UnsafeMutablePointer<Float>, sr: UnsafeMutablePointer<Float>, si: UnsafeMutablePointer<Float>, time: UnsafeMutablePointer<Float>
    private var fill = 0, head = 0
    init(_ l: [Float], _ r: [Float]) {
        length = max(l.count, r.count); parts = max(1, (length + B - 1) / B); let P = parts, N = B * 2
        hr = room(2 * P * B); hi = room(2 * P * B); xr = room(2 * P * B); xi = room(2 * P * B); last = room(2 * N); input = room(2 * B); output = room(2 * B); sr = room(B); si = room(B); time = room(N)
        for (c, h) in [l, r].enumerated() { for p in 0..<P { memset(time, 0, N * 4); for i in 0..<B where p * B + i < h.count { time[i] = h[p * B + i] }; f.forward(time, hr + (c * P + p) * B, hi + (c * P + p) * B) } }
    }
    deinit { for p in [hr, hi, xr, xi, last, input, output, sr, si, time] { free(p) } }
    @inline(__always) func tick(_ l: Double, _ r: Double) -> (Double, Double) { input[fill] = Float(l); input[B + fill] = Float(r); let o = (Double(output[fill]), Double(output[B + fill])); fill += 1; if fill == B { fill = 0; run() }; return o }
    private func run() {
        let N = B * 2; head = head == 0 ? parts - 1 : head - 1
        for c in 0..<2 {
            let w = last + c * N; memmove(w, w + B, B * 4); memcpy(w + B, input + c * B, B * 4); f.forward(w, xr + (c * parts + head) * B, xi + (c * parts + head) * B); memset(sr, 0, B * 4); memset(si, 0, B * 4); var dc: Float = 0, ny: Float = 0
            for p in 0..<parts {
                let k = (head + p) % parts, a = xr + (c * parts + k) * B, b = xi + (c * parts + k) * B, g = hr + (c * parts + p) * B, h = hi + (c * parts + p) * B; dc += a[0] * g[0]; ny += b[0] * h[0]
                var X = DSPSplitComplex(realp: a, imagp: b), H = DSPSplitComplex(realp: g, imagp: h), S = DSPSplitComplex(realp: sr, imagp: si); vDSP_zvma(&X, 1, &H, 1, &S, 1, &S, 1, vDSP_Length(B))
            }
            sr[0] = dc; si[0] = ny; f.back(sr, si, time); var half: Float = 0.5; vDSP_vsmul(time + B, 1, &half, output + c * B, 1, vDSP_Length(B))       // two forward transforms each double the scale
        }
    }
    /// The loudest any single tone can get through a response.
    static func peak(_ h: [Float]) -> Double { var p = 11; while (1 << p) < h.count * 2 { p += 1 }; let f = Fourier(p); var x = h + [Float](repeating: 0, count: f.n - h.count), r = [Float](repeating: 0, count: f.half), i = r; f.forward(&x, &r, &i); var top: Float = max(abs(r[0]), abs(i[0])); for k in 1..<f.half { top = max(top, hypotf(r[k], i[k])) }; return Double(top) / 2 }
}

/// Takes a song apart while it plays. The voice comes from macOS's own neural model. What is left is split by shape: sudden sounds across all
/// frequencies are drums, steady low ones bass, other steady ones everything else. That second step is signal processing, so some sound leaks between them.
final class Stems {
    static let N = 2048, hop = 512, span = 17
    let fs: Double; private(set) var failure: UnitFailure?; private var unit: AudioUnit?; private var voiceLag = 0, stamp = 0.0
    private let dry: Line, voice: Line, queue = Ring(15), vl: UnsafeMutablePointer<Float>, vr: UnsafeMutablePointer<Float>, abl = AudioBufferList.allocate(maximumBuffers: 2)
    private let f = Fourier(11), win: UnsafeMutablePointer<Float>, ring: UnsafeMutablePointer<Float>, out: UnsafeMutablePointer<Float>, sr: UnsafeMutablePointer<Float>, si: UnsafeMutablePointer<Float>, mags: UnsafeMutablePointer<Float>, tr: UnsafeMutablePointer<Float>, ti: UnsafeMutablePointer<Float>, time: UnsafeMutablePointer<Float>, sort: UnsafeMutablePointer<Float>, mask: UnsafeMutablePointer<Float>, tall: UnsafeMutablePointer<Float>
    private var n = 0, frame = 0, oAt = 0; private let oLen: Int
    var g = (v: 1.0, d: 1.0, b: 1.0, o: 1.0); private var now = (v: 1.0, d: 1.0, b: 1.0, o: 1.0)
    /// Samples between a sound going in and coming out.
    var lag: Int { voiceLag + splitLag }; private var splitLag: Int { Self.N + Self.hop * (Self.span / 2) - 1 }
    init(_ fs: Double) {
        self.fs = fs; dry = Line(Int(0.4 * fs)); voice = Line(Int(0.6 * fs)); vl = room(8192); vr = room(8192); let H = Self.N / 2, T = Self.span
        win = room(Self.N); ring = room(Self.N * 2); oLen = Self.N * 4; out = room(oLen * 2); sr = room(2 * T * H); si = room(2 * T * H); mags = room(T * H); tr = room(H); ti = room(H); time = room(Self.N); sort = room(T); mask = room(H); tall = room(H)
        for i in 0..<Self.N { win[i] = Float(sqrt(0.5 - 0.5 * cos(2 * .pi * Double(i) / Double(Self.N)))) }
        var d = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_AUSoundIsolation, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0), made: AudioUnit?
        guard let c = AudioComponentFindNext(nil, &d) else { failure = UnitFailure(step: "find", code: 0); return }; let e = AudioComponentInstanceNew(c, &made); guard e == noErr, let u = made else { failure = UnitFailure(step: "open", code: e); return }
        var a = AudioStreamBasicDescription(mSampleRate: fs, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked | kAudioFormatFlagIsNonInterleaved, mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0), most: UInt32 = 8192; let z = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        var cb = AURenderCallbackStruct(inputProc: { ref, _, _, _, frames, list in let s = Unmanaged<Stems>.fromOpaque(ref).takeUnretainedValue(), b = UnsafeMutableAudioBufferListPointer(list!); let l = b[0].mData!.assumingMemoryBound(to: Float.self), r = b[1].mData!.assumingMemoryBound(to: Float.self); for i in 0..<Int(frames) { let v = s.queue.pop() ?? (0, 0); l[i] = v.0; r[i] = v.1 }; return noErr }, inputProcRefCon: Unmanaged.passUnretained(self).toOpaque())
        for (name, run) in [("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &a, z) }), ("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &a, z) }), ("buffer", { AudioUnitSetProperty(u, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &most, 4) }), ("connect", { AudioUnitSetProperty(u, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &cb, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) }), ("model", { if #available(macOS 15, *) { return AudioUnitSetParameter(u, 1, kAudioUnitScope_Global, 0, 0, 0) }; return noErr }), ("start", { AudioUnitInitialize(u) })] as [(String, () -> OSStatus)] { let e = run(); if e != noErr { AudioComponentInstanceDispose(u); failure = UnitFailure(step: name, code: e); return } }
        AudioUnitSetParameter(u, 0, kAudioUnitScope_Global, 0, 100, 0)        // only the voice. The better model has to be chosen before starting
        var l = 0.0, k = UInt32(8); if AudioUnitGetProperty(u, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &l, &k) == noErr { voiceLag = Int((l * fs).rounded()) }; unit = u
    }
    deinit { if let u = unit { AudioUnitUninitialize(u); AudioComponentInstanceDispose(u) }; for p in [vl, vr, win, ring, out, sr, si, mags, tr, ti, time, sort, mask, tall] { free(p) }; free(abl.unsafeMutablePointer) }
    private func median(_ n: Int) -> Float { for i in 1..<n { let v = sort[i]; var j = i - 1; while j >= 0, sort[j] > v { sort[j + 1] = sort[j]; j -= 1 }; sort[j + 1] = v }; return sort[n / 2] }

    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ count: Int) {
        guard let u = unit, count <= 8192 else { return }
        for i in 0..<count { queue.push(l[i], r[i]) }; abl[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(count * 4), mData: vl); abl[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(count * 4), mData: vr)
        var ts = AudioTimeStamp(); ts.mSampleTime = stamp; ts.mFlags = .sampleTimeValid; stamp += Double(count); var fl = AudioUnitRenderActionFlags(); if AudioUnitRender(u, &fl, &ts, 0, UInt32(count), abl.unsafeMutablePointer) != noErr { memset(vl, 0, count * 4); memset(vr, 0, count * 4) }
        let a = abl[0].mData!.assumingMemoryBound(to: Float.self), b = abl[1].mData!.assumingMemoryBound(to: Float.self), N = Self.N, H = N / 2, T = Self.span, k = 1 / (0.03 * fs)
        for i in 0..<count {
            dry.put(Double(l[i]), Double(r[i])); let d = dry.get(voiceLag), v = (Double(a[i]), Double(b[i])); voice.put(v.0, v.1)
            ring[n % N] = Float(d.0 - v.0); ring[N + n % N] = Float(d.1 - v.1); n += 1
            if n % Self.hop == 0 { split(N, H, T) }
            now.v += (g.v - now.v) * k; let q = voice.get(splitLag), p = oAt % oLen; l[i] = out[p] + Float(q.0 * now.v); r[i] = out[oLen + p] + Float(q.1 * now.v); out[p] = 0; out[oLen + p] = 0; oAt += 1
        }
    }
    private func split(_ N: Int, _ H: Int, _ T: Int) {
        let slot = frame % T, mid = (frame + T - T / 2) % T
        for c in 0..<2 { for i in 0..<N { time[i] = ring[c * N + (n + i) % N] * win[i] }; f.forward(time, sr + (c * T + slot) * H, si + (c * T + slot) * H) }
        for k in 1..<H { let x = sr[slot * H + k] + sr[(T + slot) * H + k], y = si[slot * H + k] + si[(T + slot) * H + k]; mags[slot * H + k] = x * x + y * y }; mags[slot * H] = 0; frame += 1
        guard frame >= T else { return }
        for k in 0..<H { for t in 0..<T { sort[t] = mags[t * H + k] }; let steady = median(T); for j in 0..<T { sort[j] = mags[mid * H + min(H - 1, max(0, k + j - T / 2))] }; let sudden = median(T); let s = steady * steady, d = sudden * sudden; tall[k] = d / (s + d + 1e-20) }
        let low = 170 * Double(N) / fs; now.d += (g.d - now.d) * 0.25; now.b += (g.b - now.b) * 0.25; now.o += (g.o - now.o) * 0.25
        for k in 0..<H { let drum = Double(tall[k]), deep = 1 / (1 + pow(Double(k) / low, 8)); mask[k] = Float(drum * now.d + (1 - drum) * (deep * now.b + (1 - deep) * now.o)) }
        for c in 0..<2 { let a = sr + (c * T + mid) * H, b = si + (c * T + mid) * H; for k in 0..<H { tr[k] = a[k] * mask[k]; ti[k] = b[k] * mask[k] }; ti[0] = b[0] * mask[H - 1]; f.back(tr, ti, time); for i in 0..<N { out[c * oLen + (oAt + i) % oLen] += time[i] * win[i] * 0.5 } }
    }
}

/// Everything after the DJ mixer and before the EQ. Runs on the audio thread; settings are picked up between blocks.
final class Studio {
    let fs: Double; private var lock = os_unfair_lock(), next = StudioSettings(), fresh = false, set = StudioSettings(); private var nextRoom: Convolver??
    private(set) var stems: Stems?; private var roomFix: Convolver?, reverseFx: Convolver?, nextReverse: Convolver?, reverseLen = 0.0
    private let hall: Hall, tapeLine: Line, wait: Line, eq = UnsafeMutablePointer<Biquad>.allocate(capacity: 40)
    private var amount = (rev: 0.0, back: 0.0, tape: 0.0, wow: 0.0, flut: 0.0, width: 1.0), phase = (0.0, 0.0, 0.0), drift = 0.0, warm = (0.0, 0.0), duck = 1.0, head = 1.0, headWant = 1.0, live = [Bool](repeating: false, count: 40), msOn = false
    private var kd = (Biquad(), Biquad()), kw = (Biquad(), Biquad()), eDry = 0.0, eWet = 0.0, fade = 0.0, dryGain = 1.0, trim = 1.0; private let dryWait: Line, beside = Line(Convolver.block + 8); private var blend = 1.0, turn = 0, aim = 1.0, chance = SplitMix(11)      // the system's own random numbers are too slow for the audio thread
    static let centers = (0..<31).map { 1000 * pow(10, (Double($0) - 17) / 10) }       // a third of an octave apart, 20 Hz to 20 kHz
    init(_ fs: Double) { self.fs = fs; hall = Hall(fs); tapeLine = Line(Int(0.05 * fs)); wait = Line(Int(1.7 * fs)); dryWait = Line(Int(2.4 * fs)); eq.initialize(repeating: Biquad(), count: 40); kd = Biquad.kWeighting(fs); kw = kd }
    deinit { eq.deallocate() }
    /// The neural model takes a moment to load, so this is called from the queue, never from the audio thread.
    func apply(_ s: StudioSettings) {
        if s.stems && stems == nil { let made = Stems(fs); os_unfair_lock_lock(&lock); stems = made; os_unfair_lock_unlock(&lock) }
        var made: Convolver?; if s.reverse > 0 && (reverseLen != s.reverseTime) { reverseLen = s.reverseTime; made = Self.rising(s.reverseTime, fs) }
        os_unfair_lock_lock(&lock); next = s; fresh = true; if let made { nextReverse = made }; os_unfair_lock_unlock(&lock)
    }
    /// Room correction from a measured response. It is turned down so that no tone can come out louder than it went in.
    func correct(_ l: [Float], _ r: [Float]) -> Double { if l.isEmpty { os_unfair_lock_lock(&lock); nextRoom = .some(nil); os_unfair_lock_unlock(&lock); return 0 }; let top = max(Convolver.peak(l), Convolver.peak(r), 1e-9), g = Float(1 / top), c = Convolver(l.map { $0 * g }, r.map { $0 * g }); os_unfair_lock_lock(&lock); nextRoom = .some(c); os_unfair_lock_unlock(&lock); return 20 * log10(1 / top) }
    /// Noise that swells and stops: played over a delayed song it sounds like reverb running backwards into each note.
    static func rising(_ sec: Double, _ fs: Double) -> Convolver { var g = SplitMix(7); let n = Int(sec * fs); func side() -> [Float] { var y = 0.0; var h = (0..<n).map { i -> Float in let t = Double(i) / Double(n); y += (g.next() - y) * 0.45; return Float(y * pow(10, (t - 1) * 2.4)) }; let e = sqrt(h.reduce(0) { $0 + $1 * $1 }); for i in h.indices { h[i] /= e }; return h }; return Convolver(side(), side()) }
    /// Seconds the sound is held back by whatever is on.
    var lag: Double { var n = 0.0; if set.stems, let s = stems, s.failure == nil { n += Double(s.lag) }; if set.room2 && roomFix != nil { n += Double(Convolver.block) }; if reverseFx != nil && set.reverse > 0 { n += set.reverseTime * fs + Double(Convolver.block) }; if set.wow > 0 || set.flutter > 0 { n += 0.012 * fs }; return n / fs }
    var report: [String: Any] { var d: [String: Any] = ["on": set.on, "lag": lag, "room": roomFix != nil]; if let s = stems { d["voice"] = s.failure == nil; if let f = s.failure { d["failed"] = f.step; d["code"] = Int(f.code) } }; if eDry > 1e-8 && eWet > 1e-12 { d["match"] = (100 * log10(min(1, eWet / eDry))).rounded() / 10 }; return d }

    private func take() {
        guard os_unfair_lock_trylock(&lock) else { return }; defer { os_unfair_lock_unlock(&lock) }
        if let r = nextRoom { roomFix = r; nextRoom = nil }; if let r = nextReverse { reverseFx = r; nextReverse = nil }
        guard fresh else { return }; fresh = false; set = next; stems?.g = (set.vocals, set.drums, set.bass, set.other); hall.set(decay: set.decay, room: set.room, damp: set.damp, pre: set.pre)
        for i in 0..<31 { let on = set.graphic && abs(set.bands[i]) > 0.05 && Self.centers[i] < fs * 0.45; live[i] = on; if on { eq[i].take(.eq("peak", Self.centers[i], set.bands[i], 4.32, fs)) } }
        msOn = set.mid.contains { abs($0) > 0.05 } || set.side.contains { abs($0) > 0.05 }; for (k, g) in (set.mid + set.side).enumerated() { eq[31 + k].take(.eq(["lowshelf", "peak", "highshelf"][k % 3], [200, 1000, 4000][k % 3], g, 0.7, fs)) }
        headWant = pow(10, -Self.boost(set, fs) / 20)
    }
    /// The most the tone controls can raise any frequency, in dB, so the same amount can be taken off first.
    static func boost(_ s: StudioSettings, _ fs: Double) -> Double {
        var top = 0.0; let q = s.graphic ? s.bands.enumerated().filter { abs($0.element) > 0.05 && centers[$0.offset] < fs * 0.45 }.map { Biquad.eq("peak", centers[$0.offset], $0.element, 4.32, fs) } : []
        let shapes = [("lowshelf", 200.0), ("peak", 1000), ("highshelf", 4000)], m = zip(shapes, s.mid).map { Biquad.eq($0.0, $0.1, $1, 0.7, fs) }, d = zip(shapes, s.side).map { Biquad.eq($0.0, $0.1, $1, 0.7, fs) }, wide = 20 * log10(max(1, s.width))
        for i in 0..<400 { let f = 20 * pow(1000, Double(i) / 399); guard f < fs * 0.48 else { break }; let g = q.reduce(0) { $0 + $1.gain(f, fs) }, a = m.reduce(0) { $0 + $1.gain(f, fs) }, b = d.reduce(wide) { $0 + $1.gain(f, fs) }; top = max(top, g + max(a, b)) }; return top
    }
    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        take(); let hold = Int(lag * fs); for i in 0..<n { dryWait.put(Double(l[i]), Double(r[i])); fade += 0 }
        if set.stems, let s = stems { s.run(l, r, n) }
        let k = 1 / (0.04 * fs), slow = 1 / (1.5 * fs), wrap = set.wow > 0 || set.flutter > 0 || amount.wow > 1e-4 || amount.flut > 1e-4, back = 1 / (0.25 * fs), rising = set.reverse > 0 && reverseFx != nil, revWait = rising ? Int(set.reverseTime * fs) + Convolver.block : 0
        // once every control has arrived where it was set, they needn't be moved any more
        let far = max(abs(set.reverb - amount.rev), abs(set.reverse - amount.back), abs(set.tape - amount.tape), abs(set.wow - amount.wow), abs(set.flutter - amount.flut), abs(set.width - amount.width), abs(headWant - head)), gliding = far > 1e-7
        // Loudness before and after is an average over a second and a half. Looking at part of the time gives the same average for less work. The filters get a moment to settle before their answer counts.
        let from = turn; turn = (turn + n) % 8192; let look = from < 3072 && far < 0.02, slower = slow * 3        // not while a control is still on its way
        for i in 0..<n {
            if gliding { amount.rev += (set.reverb - amount.rev) * k; amount.back += (set.reverse - amount.back) * k; amount.tape += (set.tape - amount.tape) * k; amount.wow += (set.wow - amount.wow) * k; amount.flut += (set.flutter - amount.flut) * k; amount.width += (set.width - amount.width) * k; head += (headWant - head) * k }
            var x = Double(l[i]), y = Double(r[i])
            if wrap {        // an uneven motor: a slow drift, a fast tremble, and a little chance
                phase.0 += 0.55 / fs; phase.1 += 6.3 / fs; phase.2 += 9.7 / fs; if phase.0 > 1 { phase.0 -= 1 }; if phase.1 > 1 { phase.1 -= 1 }; if phase.2 > 1 { phase.2 -= 1 }; drift += (chance.next() - drift) * (2.5 / fs)
                tapeLine.put(x, y); let ms = 12 + 5.5 * amount.wow * (sin(2 * .pi * phase.0) + drift * 9) + 0.42 * amount.flut * (sin(2 * .pi * phase.1) + 0.6 * sin(2 * .pi * phase.2)); let t = tapeLine.get(max(1, min(0.045 * fs, ms / 1000 * fs))); x = t.0; y = t.1
            }
            x *= head; y *= head
            for b in 0..<31 where live[b] { x = eq[b].left(x); y = eq[b].right(y) }
            if msOn || abs(amount.width - 1) > 1e-4 { var m = (x + y) / 2, s = (x - y) / 2; if msOn { for q in 31..<34 { m = eq[q].left(m) }; for q in 34..<37 { s = eq[q].left(s) } }; s *= amount.width; x = m + s; y = m - s }
            if amount.tape > 1e-4 { let d = 1 + amount.tape * 5, make = 1 / tanh(d) * 0.98; func bend(_ v: Double) -> Double { v + (tanh(v * d + 0.06 * amount.tape) * make - 0.06 * amount.tape * make - v) * min(1, amount.tape * 1.6) }; let g = 1 / (1 + amount.tape * 1.9); let p = bend(x), q = bend(y); let c = 1 - 0.55 * amount.tape; warm.0 += (p - warm.0) * c; warm.1 += (q - warm.1) * c; x = warm.0 * (1 - amount.tape + amount.tape * g * 1.4) * (1 - 0.16 * min(1, amount.tape * 4)); y = warm.1 * (1 - amount.tape + amount.tape * g * 1.4) * (1 - 0.16 * min(1, amount.tape * 4)) }
            if roomFix != nil && set.room2 { let c = roomFix!.tick(x, y); beside.put(x, y); let d = beside.get(Convolver.block); blend += (set.roomMix - blend) * k; x = d.0 + (c.0 - d.0) * blend; y = d.1 + (c.1 - d.1) * blend }
            if rising { let c = reverseFx!.tick(x, y); wait.put(x, y); let d = wait.get(revWait); x = d.0 * (1 - 0.35 * amount.back) + c.0 * amount.back * 0.8; y = d.1 * (1 - 0.35 * amount.back) + c.1 * amount.back * 0.8 }
            if amount.rev > 1e-4 || set.reverb > 0 { let h = hall.tick(x, y), w = amount.rev; x = x * (1 - 0.55 * w) + h.0 * w * 1.3; y = y * (1 - 0.55 * w) + h.1 * w * 1.3 }
            let top = max(abs(x), abs(y)) * duck; if top > 0.98 { duck *= 0.98 / top } else if duck < 1 { duck = min(1, duck + (1 - duck) * back * 4 + 1e-9) }; x *= duck; y *= duck
            // The original, held back by the same time, for an honest comparison
            let o = dryWait.get(hold + (n - 1 - i)); if look { let a = kd.1.left(kd.0.left(o.0)), b = kd.1.right(kd.0.right(o.1)), c = kw.1.left(kw.0.left(x)), d = kw.1.right(kw.0.right(y)); if fade <= 0 && from + i >= 1024 { eDry += (a * a + b * b - eDry) * slower; eWet += (c * c + d * d - eWet) * slower } }
            if fade <= 0 { if i & 63 == 0 { let ratio = eDry > 1e-8 && eWet > 1e-12 ? sqrt(eWet / eDry) : 1; dryGain = min(1, ratio); aim = min(1, 1 / ratio) }; trim += (aim - trim) * k * 0.2 }
            x *= trim; y *= trim          // reverb adds loudness: whatever is on top of the original is taken off again
            fade = set.bypass ? min(1, fade + k) : max(0, fade - k); if fade > 0 { x += (o.0 * dryGain - x) * fade; y += (o.1 * dryGain - y) * fade }
            l[i] = Float(x); r[i] = Float(y)
        }
    }
}
/// Repeatable random numbers, -1 to 1.
struct SplitMix { var s: UInt64; init(_ x: UInt64) { s = x }; mutating func next() -> Double { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return Double((z ^ (z >> 31)) >> 11) / Double(1 << 52) - 1 } }
