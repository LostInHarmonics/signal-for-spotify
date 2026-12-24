import Foundation
import Accelerate
import AudioToolbox

/// Transposed direct-form II biquad, one state per channel.
struct Biquad {
    var b0 = 1.0, b1 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0
    var z = (0.0, 0.0, 0.0, 0.0)
    @inline(__always) mutating func left(_ x: Double) -> Double { let y = b0 * x + z.0; z.0 = b1 * x - a1 * y + z.1; z.1 = b2 * x - a2 * y; return y }
    @inline(__always) mutating func right(_ x: Double) -> Double { let y = b0 * x + z.2; z.2 = b1 * x - a1 * y + z.3; z.3 = b2 * x - a2 * y; return y }
    mutating func take(_ c: Biquad) { b0 = c.b0; b1 = c.b1; b2 = c.b2; a1 = c.a1; a2 = c.a2 }
    /// Audio EQ Cookbook shapes.
    static func eq(_ type: String, _ f: Double, _ gain: Double, _ q: Double, _ fs: Double) -> Biquad {
        let w = 2 * Double.pi * min(max(f, 10), fs * 0.49) / fs, c = cos(w), al = sin(w) / (2 * max(q, 0.1)), A = pow(10, gain / 40), s = 2 * sqrt(A) * al
        var b = (1.0, 0.0, 0.0), a = (1.0, 0.0, 0.0)
        switch type {
        case "lowshelf": b = (A * ((A + 1) - (A - 1) * c + s), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - s)); a = ((A + 1) + (A - 1) * c + s, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - s)
        case "highshelf": b = (A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s)); a = ((A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s)
        case "lowpass": b = ((1 - c) / 2, 1 - c, (1 - c) / 2); a = (1 + al, -2 * c, 1 - al)
        case "highpass": b = ((1 + c) / 2, -(1 + c), (1 + c) / 2); a = (1 + al, -2 * c, 1 - al)
        default: b = (1 + al * A, -2 * c, 1 - al * A); a = (1 + al / A, -2 * c, 1 - al / A)
        }
        return Biquad(b0: b.0 / a.0, b1: b.1 / a.0, b2: b.2 / a.0, a1: a.1 / a.0, a2: a.2 / a.0)
    }
}

struct Settings: Codable, Equatable {
    struct Band: Codable, Equatable { var type = "peak", freq = 1000.0, gain = 0.0, q = 1.0, on = true }
    var enabled = false          // false = listen only; Spotify's own sound is untouched
    var preamp = 0.0             // dB
    var bands: [Band] = []
    var crossfeed = 0.0          // 0...1
    var pitch = 0.0              // semitones
    var bypass: Bool? = nil      // A/B: skip preamp, EQ and crossfeed but keep the same loudness. Optional, so messages from older pages still decode.
    var formant: Bool? = nil     // keep the character of voices when the pitch is changed (formant.swift)
    var clamped: Settings {
        var s = self; let c = { (v: Double, a: Double, b: Double) in v.isFinite ? min(max(v, a), b) : 0 }
        s.preamp = c(preamp, -24, 6); s.crossfeed = c(crossfeed, 0, 1); s.pitch = c(pitch, -12, 12)
        s.bands = bands.prefix(12).map { Band(type: $0.type, freq: c($0.freq, 20, 20000), gain: c($0.gain, -18, 18), q: c($0.q, 0.1, 12), on: $0.on) }; return s
    }
}

/// Takes out what isn't a sound: a sample that is no number would stay in every filter for good and silence everything after it.
func scrub(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) { for k in 0..<n { if !(abs(l[k]) <= 8) { l[k] = 0 }; if !(abs(r[k]) <= 8) { r[k] = 0 } } }

/// Single-writer, single-reader ring of stereo frames.
final class Ring {
    let size: Int, mask: Int, data: UnsafeMutablePointer<Float>
    private let head = UnsafeMutablePointer<Int>.allocate(capacity: 1), tail = UnsafeMutablePointer<Int>.allocate(capacity: 1)
    init(_ power: Int) { size = 1 << power; mask = size - 1; data = .allocate(capacity: size * 2); data.initialize(repeating: 0, count: size * 2); head.pointee = 0; tail.pointee = 0 }
    deinit { data.deallocate(); head.deallocate(); tail.deallocate() }
    var count: Int { OSMemoryBarrier(); return head.pointee - tail.pointee }
    @inline(__always) func push(_ l: Float, _ r: Float) { let h = head.pointee; if h - tail.pointee >= size { return }; data[(h & mask) * 2] = l; data[(h & mask) * 2 + 1] = r; OSMemoryBarrier(); head.pointee = h + 1 }
    @inline(__always) func pop() -> (Float, Float)? { let t = tail.pointee; OSMemoryBarrier(); if t >= head.pointee { return nil }; let v = (data[(t & mask) * 2], data[(t & mask) * 2 + 1]); OSMemoryBarrier(); tail.pointee = t + 1; return v }
    func drain() { while pop() != nil {} }
}

extension Biquad {
    /// Gain at one frequency, in dB.
    func gain(_ f: Double, _ fs: Double) -> Double {
        let w = 2 * Double.pi * f / fs, c1 = cos(w), c2 = cos(2 * w), s1 = sin(w), s2 = sin(2 * w)
        let nr = b0 + b1 * c1 + b2 * c2, ni = b1 * s1 + b2 * s2, dr = 1 + a1 * c1 + a2 * c2, di = a1 * s1 + a2 * s2
        return 10 * log10(max(1e-30, (nr * nr + ni * ni) / (dr * dr + di * di)))
    }
    /// The two K-weighting filters of BS.1770, worked out for any sample rate.
    static func kWeighting(_ fs: Double) -> (Biquad, Biquad) {
        var K = tan(.pi * 1681.974450955533 / fs), Q = 0.7071752369554196; let Vh = pow(10, 3.999843853973347 / 20), Vb = pow(Vh, 0.4996667741545416); var a0 = 1 + K / Q + K * K
        let shelf = Biquad(b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0)
        K = tan(.pi * 38.13547087602444 / fs); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K
        return (shelf, Biquad(b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0))
    }
}

extension Settings {
    static let crossfeedHz = 700.0, crossfeedQ = 0.5
    /// The most any frequency can be raised, in dB, and where. Crossfeed is counted at its worst case, when both ears get the same low note.
    func maxBoost(_ fs: Double) -> (db: Double, hz: Double) {
        let s = clamped, on = s.bands.filter(\.on).map { Biquad.eq($0.type, $0.freq, $0.gain, $0.q, fs) }, lp = Biquad.eq("lowpass", Self.crossfeedHz, 0, Self.crossfeedQ, fs), g = 0.5 * s.crossfeed, norm = 1 / (1 + g * 0.6)
        var best = (db: -Double.infinity, hz: 20.0)
        for i in 0...960 {                                             // 96 points per octave: fine enough for Q 12
            let f = 20 * pow(1000, Double(i) / 960); if f > fs * 0.49 { break }
            let feed = g > 0 ? 20 * log10((1 + g * pow(10, lp.gain(f, fs) / 20)) * norm) : 0
            let v = s.preamp + on.reduce(0) { $0 + $1.gain(f, fs) } + feed
            if v > best.db { best = (v, f) }
        }
        return best
    }
    /// The highest preamp, 0 or lower, that keeps every frequency at or below 0 dB. Rounded down to 0.1 dB.
    func safePreamp(_ fs: Double) -> Double { let m = maxBoost(fs).db - clamped.preamp; return m <= 0.0001 ? 0 : max(-24, -(m * 10 - 0.001).rounded(.up) / 10) }
}

/// Preamp, EQ and crossfeed with their own memory. The Processor owns two, so a change can fade from the old sound to the new.
/// Plain memory instead of arrays: nothing here may allocate on the audio thread.
private final class Chain {
    let eq = UnsafeMutablePointer<Biquad>.allocate(capacity: 12), delay = UnsafeMutablePointer<Double>.allocate(capacity: 256)
    var lp: Biquad, active = 0, gain = 1.0, feed = 0.0, at = 0
    let lag: Int
    init(_ fs: Double) { lag = min(127, Int(0.0003 * fs)); lp = .eq("lowpass", Settings.crossfeedHz, 0, Settings.crossfeedQ, fs); eq.initialize(repeating: Biquad(), count: 12); delay.initialize(repeating: 0, count: 256) }
    deinit { eq.deallocate(); delay.deallocate() }
    /// Starts from the other chain's memory, so filters that did not change carry on without a bump.
    func copy(_ o: Chain) { memcpy(eq, o.eq, 12 * MemoryLayout<Biquad>.stride); memcpy(delay, o.delay, 256 * 8); lp = o.lp; active = o.active; gain = o.gain; feed = o.feed; at = o.at }
    @inline(__always) func tick(_ x: Double, _ y: Double) -> (Double, Double) {
        var a = x * gain, b = y * gain
        for k in 0..<active { a = eq[k].left(a); b = eq[k].right(b) }
        // Crossfeed: each ear also gets the other channel, low-passed and 0.3 ms late, as from speakers.
        let la = lp.left(a), lb = lp.right(b), p = (at &- lag) & 127
        let da = delay[p * 2], db = delay[p * 2 + 1]; delay[at * 2] = la; delay[at * 2 + 1] = lb; at = (at + 1) & 127
        if feed > 0.0001 { let g = 0.5 * feed, norm = 1 / (1 + g * 0.6); return ((a + g * db) * norm, (b + g * da) * norm) }
        return (a, b)
    }
}

/// Why a part of macOS's sound system could not be set up: the step that failed, and macOS's own error number (0 when it gives none).
struct UnitFailure: Equatable, Error { let step: String, code: OSStatus }

/// EQ, crossfeed and pitch. `process` runs on the audio thread: no allocation, no blocking.
/// Every change fades in over 50 ms, whatever changed.
final class Processor {
    let fs: Double
    private var lock = os_unfair_lock()
    // what `set` leaves for the audio thread
    private let coeffs = UnsafeMutablePointer<Biquad>.allocate(capacity: 12); private var waiting = false, nextActive = 0, nextGain = 1.0, nextFeed = 0.0, nextPitch = false, nextBypass = false
    private var cur: Chain, old: Chain, fade = 1.0, bypassed = false; private let fadeStep: Double
    private var turn = 0, intro = 1.0; private let introStep: Double
    /// The last stage (master.swift) follows and looks after full scale itself, so nothing is cut here.
    var open = false
    private var pitchUnit: AudioUnit?, pitching = false, stamp = 0.0
    // K-weighted loudness before and after the chain, for a bypass at equal loudness
    private var kd: (Biquad, Biquad), kp: (Biquad, Biquad), eDry = 0.0, eWet = 0.0; private let slow: Double
    /// [0] samples that had to be cut at full scale, [1] loudness of the processed sound against the original in dB (NaN until known),
    /// [2] buffers the pitch unit failed to make, [3] macOS's error number for the last of them, [4] 1 while the pitch unit is in use
    let shared = UnsafeMutablePointer<Double>.allocate(capacity: 5)
    /// Set when macOS's pitch unit can't be used. Everything else still works without it.
    private(set) var pitchFailure: UnitFailure?
    static let timePitch = AudioComponentDescription(componentType: kAudioUnitType_FormatConverter, componentSubType: kAudioUnitSubType_NewTimePitch, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
    fileprivate let fifo = Ring(15); fileprivate var primed = false
    private let bl: UnsafeMutablePointer<Float>, br: UnsafeMutablePointer<Float>, abl = AudioBufferList.allocate(maximumBuffers: 2)
    /// `unit` is only ever something else in the tests, to see a failure.
    init(_ fs: Double, unit: AudioComponentDescription = Processor.timePitch) {
        self.fs = fs; cur = Chain(fs); old = Chain(fs); fadeStep = 1 / (0.05 * fs); introStep = 1 / (0.03 * fs); slow = 1 / (1.5 * fs); kd = Biquad.kWeighting(fs); kp = kd
        coeffs.initialize(repeating: Biquad(), count: 12); shared.initialize(repeating: 0, count: 5); shared[1] = .nan
        bl = .allocate(capacity: 8192); br = .allocate(capacity: 8192)
        pitchFailure = openPitch(unit)
    }
    /// Sets up the pitch unit. Every step is checked, and the first one that fails is the answer.
    private func openPitch(_ want: AudioComponentDescription) -> UnitFailure? {
        var d = want, made: AudioUnit?
        guard let c = AudioComponentFindNext(nil, &d) else { return UnitFailure(step: "find", code: 0) }
        let e = AudioComponentInstanceNew(c, &made); guard e == noErr, let u = made else { return UnitFailure(step: "open", code: e) }
        var f = AudioStreamBasicDescription(mSampleRate: fs, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked | kAudioFormatFlagIsNonInterleaved, mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0)
        let n = UInt32(MemoryLayout<AudioStreamBasicDescription>.size); var most: UInt32 = 8192
        var cb = AURenderCallbackStruct(inputProc: { ref, _, _, _, frames, list in
            let p = Unmanaged<Processor>.fromOpaque(ref).takeUnretainedValue(), b = UnsafeMutableAudioBufferListPointer(list!)
            let l = b[0].mData!.assumingMemoryBound(to: Float.self), r = b[1].mData!.assumingMemoryBound(to: Float.self)
            for i in 0..<Int(frames) { let v = p.fifo.pop() ?? (0, 0); l[i] = v.0; r[i] = v.1 }
            return noErr
        }, inputProcRefCon: Unmanaged.passUnretained(self).toOpaque())
        let steps: [(String, () -> OSStatus)] = [
            ("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &f, n) }),
            ("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &f, n) }),
            ("buffer", { AudioUnitSetProperty(u, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &most, 4) }),
            ("connect", { AudioUnitSetProperty(u, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &cb, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) }),
            ("start", { AudioUnitInitialize(u) })]
        for (name, run) in steps { let e = run(); if e != noErr { AudioComponentInstanceDispose(u); return UnitFailure(step: name, code: e) } }
        pitchUnit = u; return nil
    }
    deinit { if let u = pitchUnit { AudioUnitUninitialize(u); AudioComponentInstanceDispose(u) }; bl.deallocate(); br.deallocate(); coeffs.deallocate(); shared.deallocate(); free(abl.unsafeMutablePointer) }

    /// For the status page: whether pitch can be used, why not, and whether it has failed while running.
    var pitchReport: [String: Any] {
        var d: [String: Any] = ["ready": pitchFailure == nil, "active": shared[4] == 1, "missed": Int(shared[2]), "last": Int(shared[3])]
        if let f = pitchFailure { d["step"] = f.step; d["code"] = Int(f.code) }
        return d
    }
    /// Starts silent and rises over 30 ms. Used when the output device changes.
    func fadeIn() { intro = 0 }
    func set(_ s: Settings) {
        let s = s.clamped, on = s.bands.filter(\.on)
        os_unfair_lock_lock(&lock)
        for (i, b) in on.enumerated() { coeffs[i] = .eq(b.type, b.freq, b.gain, b.q, fs) }
        nextActive = on.count; nextGain = pow(10, s.preamp / 20); nextFeed = s.crossfeed; nextPitch = s.pitch != 0; nextBypass = s.bypass ?? false; waiting = true
        os_unfair_lock_unlock(&lock)
        if let u = pitchUnit { AudioUnitSetParameter(u, kNewTimePitchParam_Pitch, kAudioUnitScope_Global, 0, Float(s.pitch * 100), 0) }
    }
    /// Picks up new settings, but only once the last fade is over.
    private func take() {
        guard fade >= 1, os_unfair_lock_trylock(&lock) else { return }
        defer { os_unfair_lock_unlock(&lock) }
        guard waiting else { return }
        waiting = false
        swap(&cur, &old); cur.copy(old); fade = 0
        if nextBypass {
            // The original at the loudness of the processed sound. Only ever turned down: if processing made it louder, the original stays at its own level.
            if !bypassed { cur.active = 0; cur.feed = 0; cur.gain = shared[1].isNaN ? 1 : min(1, pow(10, shared[1] / 20)) }
        } else {
            for i in 0..<12 { if i < nextActive { cur.eq[i].take(coeffs[i]) } else { cur.eq[i] = Biquad() } }
            cur.active = nextActive; cur.gain = nextGain; cur.feed = nextFeed
        }
        bypassed = nextBypass
        let p = nextPitch && pitchUnit != nil
        if p != pitching { pitching = p; shared[4] = p ? 1 : 0; primed = false; fifo.drain(); AudioUnitReset(pitchUnit!, kAudioUnitScope_Global, 0); intro = 0 }
    }
    func process(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        take()
        if pitching, let u = pitchUnit, n <= 8192 {
            for i in 0..<n { fifo.push(l[i], r[i]) }
            if !primed && fifo.count >= n + 6144 { primed = true; intro = 0 }
            if primed {
                abl[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: bl); abl[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: br)
                var ts = AudioTimeStamp(); ts.mSampleTime = stamp; ts.mFlags = .sampleTimeValid; var fl = AudioUnitRenderActionFlags(); stamp += Double(n)
                let e = AudioUnitRender(u, &fl, &ts, 0, UInt32(n), abl.unsafeMutablePointer)
                if e == noErr, let a = abl[0].mData, let b = abl[1].mData { memcpy(l, a, n * 4); memcpy(r, b, n * 4) } else { shared[2] += 1; shared[3] = Double(e) }     // this stretch is heard at its original pitch
            } else { memset(l, 0, n * 4); memset(r, 0, n * 4) }
        }
        let from = turn; turn = (turn + n) % 8192; let look = from < 3072 && !bypassed        // loudness before and after is a slow average: part of the time gives the same one, once the filters have settled
        var cut = 0
        for i in 0..<n {
            let x = Double(l[i]), y = Double(r[i])
            var (a, b) = cur.tick(x, y)
            if fade < 1 { let (c, d) = old.tick(x, y); a = c + (a - c) * fade; b = d + (b - d) * fade; fade += fadeStep }
            else if look {
                let u = kd.1.left(kd.0.left(x)), v = kd.1.right(kd.0.right(y)), p = kp.1.left(kp.0.left(a)), q = kp.1.right(kp.0.right(b))
                if from + i >= 1024 { eDry += (u * u + v * v - eDry) * slow * 3; eWet += (p * p + q * q - eWet) * slow * 3 }
            }
            if intro < 1 { a *= intro; b *= intro; intro += introStep }
            if open { l[i] = Float(a); r[i] = Float(b); continue }
            if abs(a) > 1 || abs(b) > 1 { cut += 1 }
            l[i] = Float(min(max(a, -1), 1)); r[i] = Float(min(max(b, -1), 1))
        }
        if cut > 0 { shared[0] += Double(cut) }
        if !bypassed && eDry > 1e-8 && eWet > 1e-12 { shared[1] = 10 * log10(eWet / eDry) }
    }
}

/// Peak level between the samples, by 4x oversampling with the 48-coefficient filter printed in BS.1770-5, Annex 2.
struct TruePeak {
    private static let taps: [[Float]] = {
        let a: [Float] = [0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875, 0.1373291015625, 0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125, 0.014892578125, -0.00830078125]
        let b: [Float] = [-0.0291748046875, 0.029296875, -0.0517578125, 0.0891113281250, -0.16650390625, 0.465087890625, 0.77978515625, -0.2003173828125, 0.1015625, -0.0582275390625, 0.0330810546875, -0.0189208984375]
        return [a, b, b.reversed(), a.reversed()]
    }()
    private let coef = UnsafeMutablePointer<Float>.allocate(capacity: 48), hist = UnsafeMutablePointer<Float>.allocate(capacity: 48)
    private var at = 0, hot = 0
    init() { for p in 0..<4 { for i in 0..<12 { coef[p * 12 + i] = Self.taps[p][11 - i] } }; hist.initialize(repeating: 0, count: 48) }
    func free() { coef.deallocate(); hist.deallocate() }
    /// Highest level around this sample, left and right. Samples that cannot beat `floor` skip the filter.
    @inline(__always) mutating func feed(_ l: Float, _ r: Float, _ floor: Float) -> (Float, Float) {
        hist[at] = l; hist[at + 12] = l; hist[at + 24] = r; hist[at + 36] = r; at = at == 11 ? 0 : at + 1
        var a = abs(l), b = abs(r)
        if max(a, b) > floor * 0.5 { hot = 12 }
        if hot > 0 {
            hot -= 1; let x = hist + at, y = hist + 24 + at
            for p in 0..<4 { let t = coef + p * 12; var u: Float = 0, v: Float = 0; for i in 0..<12 { u += t[i] * x[i]; v += t[i] * y[i] }; a = max(a, abs(u)); b = max(b, abs(v)) }
        }
        return (a, b)
    }
}

/// Moments that went over full scale. Overs less than 0.2 s apart count as one event. Keeps the last 200.
struct ClipLog {
    struct Event { var time: Double, at: Double, last: Double, peak: Float, left: Bool, right: Bool, samples: Int }   // time: seconds since 1970, at: seconds into the track
    static let limit = 200
    private(set) var events: [Event] = [], total = 0
    mutating func add(_ l: Float, _ r: Float, time: Double, at: Double) {
        if let e = events.last, at >= e.last, at - e.last < 0.2 { let i = events.count - 1; events[i].last = at; events[i].peak = max(e.peak, l, r); events[i].left = e.left || l > 1; events[i].right = e.right || r > 1; events[i].samples += 1; return }
        total += 1; events.append(Event(time: time, at: at, last: at, peak: max(l, r), left: l > 1, right: r > 1, samples: 1)); if events.count > Self.limit { events.removeFirst(events.count - Self.limit) }
    }
}

/// Loudness (ITU-R BS.1770-5 / EBU Tech 3341 and 3342), peak, crest factor and spectrum. Runs off the audio thread.
/// Works in 10 ms steps: momentary = the last 40, short-term = the last 300. Gating blocks are 400 ms, one every 100 ms (75% overlap).
final class Meter {
    let fs: Double, n = 4096
    private static let bins = 10000                                         // 0.01 LU each, from -70 to +30 LUFS
    private var k1: Biquad, k2: Biquad, acc = 0.0, sq = 0.0, top: Float = 0, inHop = 0; private let hop: Int
    private var subK = [Double](repeating: 0, count: 300), subSq = [Double](repeating: 0, count: 300), subPk = [Float](repeating: 0, count: 300), hops = 0
    private var hist = [Int32](repeating: 0, count: bins), histE = [Double](repeating: 0, count: bins), shortHist = [Int32](repeating: 0, count: bins), shortE = [Double](repeating: 0, count: bins)
    private var fresh = false, lastI: Double?, lastLra: Double?
    private var over = TruePeak(), peak: Float = 0
    private(set) var momentary: Double?, short: Double?, momentaryMax: Double?, shortMax: Double?, clips = ClipLog()
    /// Wall clock of the newest sample, set by the caller before feeding.
    var clock = 0.0
    var truePeak: Double { Double(peak) }
    var seconds: Double { Double(hops) / 100 }
    private var win: [Float], buf: [Float], pos = 0, re: [Float], im: [Float], mag: [Float], setup: FFTSetup
    init(_ fs: Double) {
        self.fs = fs; hop = Int((fs / 100).rounded()); (k1, k2) = Biquad.kWeighting(fs)
        win = [Float](repeating: 0, count: n); vDSP_hann_window(&win, vDSP_Length(n), 0)
        buf = .init(repeating: 0, count: n); re = .init(repeating: 0, count: n / 2); im = re; mag = re; setup = vDSP_create_fftsetup(12, FFTRadix(kFFTRadix2))!
    }
    deinit { vDSP_destroy_fftsetup(setup); over.free() }
    func reset() {
        hist = .init(repeating: 0, count: Self.bins); histE = .init(repeating: 0, count: Self.bins); shortHist = hist; shortE = histE
        subK = .init(repeating: 0, count: 300); subSq = subK; subPk = .init(repeating: 0, count: 300); hops = 0; acc = 0; sq = 0; top = 0; inHop = 0
        peak = 0; clips = ClipLog(); momentary = nil; short = nil; momentaryMax = nil; shortMax = nil; fresh = false; lastI = nil; lastLra = nil
    }
    static func lufs(_ e: Double) -> Double { e > 1e-10 ? -0.691 + 10 * log10(e) : -100 }
    static func db(_ x: Double) -> Double { x > 1e-6 ? 20 * log10(x) : -120 }
    func feed(_ l: Float, _ r: Float) {
        let a = Double(l), b = Double(r); let x = k2.left(k1.left(a)), y = k2.right(k1.right(b)); acc += x * x + y * y; sq += (a * a + b * b) / 2
        let (p, q) = over.feed(l, r, min(1, peak)), m = max(p, q); if m > peak { peak = m }
        if m > 1.0001 { clips.add(p, q, time: clock, at: seconds + Double(inHop) / fs) }
        top = max(top, abs(l), abs(r)); buf[pos] = (l + r) / 2; pos = (pos + 1) & (n - 1); inHop += 1
        if inHop >= hop { step() }
    }
    private func step() {
        let i = hops % 300, m = Double(inHop); subK[i] = acc / m; subSq[i] = sq / m; subPk[i] = top; hops += 1; acc = 0; sq = 0; top = 0; inHop = 0
        if hops >= 40 {
            var e = 0.0; for k in 0..<40 { e += subK[(i + 300 - k) % 300] }; e /= 40; let v = Self.lufs(e); momentary = v; momentaryMax = max(momentaryMax ?? -200, v)
            if hops % 10 == 0 { add(e, v, &hist, &histE) }
        }
        if hops >= 300 { let e = vDSP.sum(subK) / 300, v = Self.lufs(e); short = v; shortMax = max(shortMax ?? -200, v); if hops % 10 == 0 { add(e, v, &shortHist, &shortE) } }
    }
    private func add(_ e: Double, _ l: Double, _ h: inout [Int32], _ s: inout [Double]) { if l > -70 { let i = min(Self.bins - 1, Int((l + 70) * 100)); h[i] += 1; s[i] += e; fresh = true } }
    /// First bin above the relative threshold: the mean of everything above -70 LUFS, less `rel`.
    private func gate(_ h: [Int32], _ s: [Double], _ rel: Double) -> Int? { let c = h.reduce(0) { $0 + Int($1) }; return c == 0 ? nil : max(0, min(Self.bins - 1, Int(ceil((Self.lufs(vDSP.sum(s) / Double(c)) - rel + 70) * 100)))) }
    private func refresh() {
        guard fresh else { return }; fresh = false
        if let i = gate(hist, histE, 10) { let c = hist[i...].reduce(0) { $0 + Int($1) }; lastI = c == 0 ? nil : Self.lufs(histE[i...].reduce(0, +) / Double(c)) }
        if let i = gate(shortHist, shortE, 20) {
            let c = shortHist[i...].reduce(0) { $0 + Int($1) }
            func pct(_ p: Double) -> Double { var left = Int((p * Double(c - 1)).rounded()); for j in i..<Self.bins { left -= Int(shortHist[j]); if left < 0 { return Double(j) / 100 - 70 } }; return 0 }
            lastLra = c < 50 ? nil : pct(0.95) - pct(0.10)                  // under 5 s of short-term values says nothing yet
        }
    }
    var integrated: Double? { refresh(); return lastI }
    var range: Double? { refresh(); return lastLra }
    /// 96 log-spaced bands from 20 Hz to 20 kHz, in dBFS (a full-scale sine reads 0).
    func spectrum() -> [Int] {
        var w = [Float](repeating: 0, count: n); for i in 0..<n { w[i] = buf[(pos + i) & (n - 1)] * win[i] }
        re.withUnsafeMutableBufferPointer { rp in im.withUnsafeMutableBufferPointer { ip in
            var sp = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
            w.withUnsafeBytes { vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &sp, 1, vDSP_Length(n / 2)) }
            vDSP_fft_zrip(setup, &sp, 1, 12, FFTDirection(FFT_FORWARD)); ip[0] = 0; vDSP_zvabs(&sp, 1, &mag, 1, vDSP_Length(n / 2)) } }
        let step = pow(1000.0, 1 / 95.0), hz = fs / Double(n)
        return (0..<96).map { b in let c = 20 * pow(step, Double(b)), lo = c / sqrt(step) / hz, hi = c * sqrt(step) / hz; var m: Float = 0
            if c >= fs / 2 { return -120 }     // headphones in call mode run at 24 or 16 kHz, which has nothing up here
            if hi - lo < 1 { let x = c / hz, i = min(n / 2 - 2, Int(x)), t = Float(x - Double(i)); m = mag[i] * (1 - t) + mag[i + 1] * t } else { let a = min(n / 2 - 1, max(1, Int(lo.rounded(.up)))); for i in a...max(a, min(n / 2 - 1, Int(hi))) { m = max(m, mag[i]) } }
            return Int(max(-120, Self.db(Double(m) / Double(n) * 2)).rounded()) }
    }
    func report() -> [String: Any] {
        let got = min(hops, 300), rms = got == 0 ? 0 : vDSP.sum(subSq) / Double(got), pk = Double(subPk.max() ?? 0), tp = truePeak
        func r(_ x: Double?) -> Any { x.map { ($0 * 10).rounded() / 10 } ?? NSNull() }
        return ["m": r(momentary), "s": r(short), "i": r(integrated), "lra": r(range), "tp": r(tp > 0 ? Self.db(tp) : nil), "crest": r(rms > 1e-10 ? Self.db(pk) - 10 * log10(rms) : nil), "plr": r(integrated.map { Self.db(tp) - $0 }), "sec": r(seconds), "spec": spectrum(),
                "mMax": r(momentaryMax), "sMax": r(shortMax), "clips": clips.total]
    }
}
