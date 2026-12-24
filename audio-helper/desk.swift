import Foundation
import AudioToolbox

/// One channel of the DJ mixer.
struct StripSettings: Equatable {
    var gain = 1.0, low = 0.0, mid = 0.0, high = 0.0      // gain 0...1, bands in dB: -40 is gone, +6 the most
    var filter = 0.0                                      // -1 only bass is left, 0 off, 1 only treble is left
    var open = true
    init() {}
    init(_ j: [String: Any]) {
        func n(_ k: String, _ a: Double, _ b: Double, _ d: Double) -> Double { guard let v = j[k] as? Double, v.isFinite else { return d }; return min(max(v, a), b) }
        gain = n("gain", 0, 1, 1); low = n("low", -40, 6, 0); mid = n("mid", -40, 6, 0); high = n("high", -40, 6, 0); filter = n("filter", -1, 1, 0); open = j["open"] as? Bool ?? true
    }
}
struct DeskSettings: Equatable {
    var on = false, live = StripSettings(), loop = StripSettings(), rate = 1.0, keep = true, shift = 0.0, liveFx = FxSettings(), loopFx = FxSettings()       // shift: semitones
    var extra = [StripSettings(), StripSettings()], extraRate = [1.0, 1.0], cue = 0      // decks 3 and 4; cue: what the headphones get, 0 nothing, 1 the live deck, 2 the loop, 3 decks 3 and 4, 4 everything
    init() {}
    init(_ j: [String: Any]) {
        on = j["on"] as? Bool ?? false; if let s = j["live"] as? [String: Any] { live = StripSettings(s) }; if let s = j["loop"] as? [String: Any] { loop = StripSettings(s) }
        if let r = j["rate"] as? Double, r.isFinite { rate = min(max(r, 0.5), 2) }; keep = j["keep"] as? Bool ?? true
        if let p = j["shift"] as? Double, p.isFinite { shift = min(max(p, -6), 6) }; if let f = j["liveFx"] as? [String: Any] { liveFx = FxSettings(f) }; if let f = j["loopFx"] as? [String: Any] { loopFx = FxSettings(f) }
        if let l = j["extra"] as? [[String: Any]] { for (i, s) in l.prefix(2).enumerated() { extra[i] = StripSettings(s); if let r = s["rate"] as? Double, r.isFinite { extraRate[i] = min(max(r, 0.5), 2) } } }; cue = min(max(j["cue"] as? Int ?? 0, 0), 4)
    }
}

/// Filters of one channel. Settings glide to their new place, a step every 64 samples, so nothing clicks.
private final class Strip {
    let fs: Double; var want = StripSettings(), now = StripSettings(), gate = 1.0, shown = 0.0
    private let f = UnsafeMutablePointer<Biquad>.allocate(capacity: 4); private var flat = true
    init(_ fs: Double) { self.fs = fs; f.initialize(repeating: Biquad(), count: 4) }
    deinit { f.deallocate() }
    private func tune() {
        flat = abs(now.low) < 0.01 && abs(now.mid) < 0.01 && abs(now.high) < 0.01 && abs(now.filter) < 0.01
        f[0].take(.eq("lowshelf", 180, now.low, 0.7, fs)); f[1].take(.eq("peak", 1000, now.mid, 0.5, fs)); f[2].take(.eq("highshelf", min(4500, fs * 0.4), now.high, 0.7, fs))
        if now.filter < -0.01 { f[3].take(.eq("lowpass", min(18000 * pow(0.006, -now.filter), fs * 0.45), 0, 0.9, fs)) } else if now.filter > 0.01 { f[3].take(.eq("highpass", 20 * pow(350, now.filter), 0, 0.9, fs)) } else { f[3].take(Biquad()) }
    }
    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        var i = 0, top: Float = 0; let step = 1 / (0.008 * fs)
        while i < n {
            let end = min(n, i + 64)
            if now != want {
                func glide(_ a: inout Double, _ b: Double, _ least: Double) { a = abs(b - a) < least ? b : a + (b - a) * 0.12 }
                glide(&now.gain, want.gain, 0.0005); glide(&now.low, want.low, 0.05); glide(&now.mid, want.mid, 0.05); glide(&now.high, want.high, 0.05); glide(&now.filter, want.filter, 0.002); now.open = want.open; tune()
            }
            let g = now.gain
            for k in i..<end {
                var x = Double(l[k]), y = Double(r[k])
                if !flat { for j in 0..<4 { x = f[j].left(x); y = f[j].right(y) } }
                gate = want.open ? min(1, gate + step) : max(0, gate - step)
                x *= g * gate; y *= g * gate; l[k] = Float(x); r[k] = Float(y); top = max(top, abs(l[k]), abs(r[k]))
            }
            i = end
        }
        shown = max(Double(top), shown * 0.8)
    }
}

/// Deck 3 or 4: a loop of something that was played, kept until it is stopped, with its own tempo and channel. Up to 20 seconds, in memory only.
private final class Extra {
    let fs: Double, most: Int, strip: Strip; private let tape: UnsafeMutablePointer<Float>, l: UnsafeMutablePointer<Float>, r: UnsafeMutablePointer<Float>, abl = AudioBufferList.allocate(maximumBuffers: 2)
    var len = 0, at = 0, rate = 1.0, seam = 0; private var unit: AudioUnit?, stamp = 0.0, plain = true, lag = 0
    init(_ fs: Double) {
        self.fs = fs; most = Int(20 * fs); strip = Strip(fs); tape = calloc((most + 4096) * 2, 4)!.assumingMemoryBound(to: Float.self); l = .allocate(capacity: 8192); r = .allocate(capacity: 8192)
        if case .success(let u) = openUnit(kAudioUnitSubType_NewTimePitch, fs, Unmanaged.passUnretained(self).toOpaque(), { ref, _, _, _, frames, list in let d = Unmanaged<Extra>.fromOpaque(ref).takeUnretainedValue(), b = UnsafeMutableAudioBufferListPointer(list!); d.read(b[0].mData!.assumingMemoryBound(to: Float.self), b[1].mData!.assumingMemoryBound(to: Float.self), Int(frames)); return noErr }) { unit = u; var t = 0.0, n = UInt32(8); if AudioUnitGetProperty(u, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &t, &n) == noErr { lag = Int(t * fs) } }
    }
    deinit { if let u = unit { AudioUnitUninitialize(u); AudioComponentInstanceDispose(u) }; Darwin.free(tape); l.deallocate(); r.deallocate(); Darwin.free(abl.unsafeMutablePointer) }
    func tempo(_ v: Double) { if let u = unit { AudioUnitSetParameter(u, kNewTimePitchParam_Rate, kAudioUnitScope_Global, 0, Float(v), 0) } }
    var phase: Double { len > 0 ? Double(((at - (plain ? 0 : Int(Double(lag) * rate))) % len + len) % len) / fs : 0 }
    func load(_ past: UnsafeMutablePointer<Float>, _ mask: Int, _ end: Int, _ n: Int, _ s: Int, _ ago: Int) { seam = s; let from = end - n - s; for i in 0..<(n + s) { let k = ((from + i) & mask) * 2; tape[i * 2] = past[k]; tape[i * 2 + 1] = past[k + 1] }; len = n; at = ago % n; strip.gate = 0; plain = true }
    func skip(_ n: Int) { if len > 0 { at = ((at + n) % len + len) % len; strip.gate = 0 } }
    private func read(_ a: UnsafeMutablePointer<Float>, _ b: UnsafeMutablePointer<Float>, _ n: Int) { guard len > 0 else { memset(a, 0, n * 4); memset(b, 0, n * 4); return }; for i in 0..<n { var x = tape[(seam + at) * 2], y = tape[(seam + at) * 2 + 1]; let left = len - at; if left <= seam { let g = Float(seam - left + 1) / Float(seam + 1), k = (seam - left) * 2; x += (tape[k] - x) * g; y += (tape[k + 1] - y) * g }; a[i] = x; b[i] = y; at += 1; if at >= len { at = 0 } } }
    private func stretch(_ n: Int) { guard let u = unit else { memset(l, 0, n * 4); memset(r, 0, n * 4); return }; abl[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: l); abl[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: r); var ts = AudioTimeStamp(); ts.mSampleTime = stamp; ts.mFlags = .sampleTimeValid; var fl = AudioUnitRenderActionFlags(); stamp += Double(n); if AudioUnitRender(u, &fl, &ts, 0, UInt32(n), abl.unsafeMutablePointer) != noErr { memset(l, 0, n * 4); memset(r, 0, n * 4) } }
    /// Returns its sound for this block, after its channel, or nil when it is empty.
    func run(_ n: Int, _ feed: (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>) -> Void) -> (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>)? {
        guard len > 0 else { strip.shown = 0; return nil }
        if plain != (abs(rate - 1) < 1e-6) { plain.toggle(); strip.gate = 0; if plain { at = ((at - lag) % len + len) % len } else { if let u = unit { AudioUnitReset(u, kAudioUnitScope_Global, 0) }; var todo = lag; while todo > 0 { let k = min(todo, 4096); stretch(k); todo -= k } } }
        plain ? read(l, r, n) : stretch(n); feed(l, r); strip.run(l, r, n); return (l, r)
    }
}

/// The DJ mixer. One deck is Spotify itself; the other plays a loop of what was heard a moment ago, so the next song can be mixed over it.
/// The last minute is kept in memory only, and only while the mixer is on. `run` works on the audio thread: no allocation, no blocking.
final class Desk {
    let fs: Double, size: Int, mask: Int
    private let past: UnsafeMutablePointer<Float>, tape: UnsafeMutablePointer<Float>, l2: UnsafeMutablePointer<Float>, r2: UnsafeMutablePointer<Float>
    private var wr = 0, len = 0, at = 0, seam = 0, stamp = 0.0, duck = 1.0, plain = true      // plain: at its own tempo the loop is played as it is, because stretching blurs beats a little
    private let live: Strip, loop: Strip, fx: (live: Fx, loop: Fx), hits: Hits
    private var lock = os_unfair_lock(), next = DeskSettings(), fresh = false, set = DeskSettings()
    private let more: [Extra]; private var moreOrder: [(kind: Int, len: Int, ago: Int)?] = [nil, nil], later: (live: FxSettings, loop: FxSettings, wait: Int)?, syncBeats: Double?
    /// Where the headphones listen. Called on the audio thread with a deck before its volume.
    var phones: ((UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int) -> Void)?
    private let cl: UnsafeMutablePointer<Float>, cr: UnsafeMutablePointer<Float>
    private var order = 0, sync: Double?, grabLen = 0, grabAgo = 0, move = 0          // guarded by `lock`: 1 take a loop, 2 stop it, 4 move inside it
    private var units: [AudioUnit?] = [nil, nil]; private var lag = [0, 0]; private(set) var failure: UnitFailure?
    private let abl = AudioBufferList.allocate(maximumBuffers: 2)
    init(_ fs: Double) {
        self.fs = fs; var p = 1; while Double(p) < 64 * max(fs, 8000) { p <<= 1 }; size = p; mask = p - 1; fx = (Fx(fs), Fx(fs)); hits = Hits(fs)
        past = calloc(p * 2, 4)!.assumingMemoryBound(to: Float.self); tape = calloc(p * 2, 4)!.assumingMemoryBound(to: Float.self)
        l2 = .allocate(capacity: 8192); r2 = .allocate(capacity: 8192); l2.initialize(repeating: 0, count: 8192); r2.initialize(repeating: 0, count: 8192); live = Strip(fs); loop = Strip(fs); more = [Extra(fs), Extra(fs)]; cl = .allocate(capacity: 8192); cr = .allocate(capacity: 8192)
        for (i, k) in [kAudioUnitSubType_NewTimePitch, kAudioUnitSubType_Varispeed].enumerated() { open(i, k) }
    }
    deinit { for u in units { if let u { AudioUnitUninitialize(u); AudioComponentInstanceDispose(u) } }; Darwin.free(past); Darwin.free(tape); l2.deallocate(); r2.deallocate(); cl.deallocate(); cr.deallocate(); Darwin.free(abl.unsafeMutablePointer) }
    private func open(_ i: Int, _ kind: OSType) {
        let ref = Unmanaged.passUnretained(self).toOpaque()
        switch openUnit(kind, fs, ref, { ref, _, _, _, frames, list in let d = Unmanaged<Desk>.fromOpaque(ref).takeUnretainedValue(), b = UnsafeMutableAudioBufferListPointer(list!); d.read(b[0].mData!.assumingMemoryBound(to: Float.self), b[1].mData!.assumingMemoryBound(to: Float.self), Int(frames)); return noErr }) {
        case .success(let u): units[i] = u; var t = 0.0, n = UInt32(8); if AudioUnitGetProperty(u, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &t, &n) == noErr { lag[i] = Int(t * fs) }
        case .failure(let e): failure = e }
    }

    // ---- the engine's queue
    func apply(_ s: DeskSettings) {
        for i in 0..<2 { more[i].tempo(s.extraRate[i]) }
        os_unfair_lock_lock(&lock); next = s; fresh = true; os_unfair_lock_unlock(&lock)
        if let u = units[0] { AudioUnitSetParameter(u, kNewTimePitchParam_Rate, kAudioUnitScope_Global, 0, Float(s.rate), 0); AudioUnitSetParameter(u, kNewTimePitchParam_Pitch, kAudioUnitScope_Global, 0, Float(s.shift * 100), 0) }; if let u = units[1] { AudioUnitSetParameter(u, kVarispeedParam_PlaybackRate, kAudioUnitScope_Global, 0, Float(s.rate), 0) }
    }
    /// Loops `seconds` of what was heard, ending `ago` seconds back. Returns false if that much has not been heard yet.
    @discardableResult func grab(_ seconds: Double, ago: Double) -> Bool {
        let n = Int(seconds * fs), a = Int(max(0, ago) * fs); guard seconds >= 0.05, n + a + seamLen < min(wr, size - 16384), units[0] != nil else { return false }
        os_unfair_lock_lock(&lock); order = 1; grabLen = n; grabAgo = a; move = 0; os_unfair_lock_unlock(&lock); return true
    }
    /// Keeps `seconds` of what was heard on deck 3 or 4 (0 or 1).
    @discardableResult func keep(_ deck: Int, _ seconds: Double, ago: Double) -> Bool { guard deck == 0 || deck == 1, seconds >= 0.05, ago.isFinite else { return false }; let n = Int(seconds * fs), a = Int(max(0, ago) * fs); guard n <= more[deck].most, n + a + seamLen < min(wr, size - 16384) else { return false }; os_unfair_lock_lock(&lock); moreOrder[deck] = (1, n, a); os_unfair_lock_unlock(&lock); return true }
    func clear(_ deck: Int) { guard deck == 0 || deck == 1 else { return }; os_unfair_lock_lock(&lock); moreOrder[deck] = (2, 0, 0); os_unfair_lock_unlock(&lock) }
    func shift(_ deck: Int, _ seconds: Double) { guard deck == 0 || deck == 1, abs(seconds) < 60 else { return }; os_unfair_lock_lock(&lock); moreOrder[deck] = (3, Int(seconds * fs), 0); os_unfair_lock_unlock(&lock) }
    /// New effects, `seconds` from now, to the sample.
    func effects(_ a: FxSettings, _ b: FxSettings, in seconds: Double) { os_unfair_lock_lock(&lock); later = (a, b, Int(min(max(seconds, 0), 10) * fs)); os_unfair_lock_unlock(&lock) }
    func drop() { os_unfair_lock_lock(&lock); order = 2; os_unfair_lock_unlock(&lock) }
    /// Seconds until the next beat, for the effects that follow it.
    func align(_ seconds: Double, beats: Double? = nil) { os_unfair_lock_lock(&lock); sync = seconds; syncBeats = beats; os_unfair_lock_unlock(&lock) }
    /// How far the live deck's drums are ahead of the loop's, from the sound itself.
    func compare() -> (ahead: Double, sure: Double)? { len > 0 ? hits.compare() : nil }
    /// Jumps inside the loop, to line up bars.
    func skip(_ seconds: Double) { os_unfair_lock_lock(&lock); move += Int(seconds * fs); os_unfair_lock_unlock(&lock) }
    private var seamLen: Int { Int(0.006 * fs) }
    var report: [String: Any] {
        let i = set.keep ? 0 : 1, p = len > 0 ? Double(((at - (plain ? 0 : Int(Double(lag[i]) * set.rate))) % len + len) % len) / fs : 0
        var d: [String: Any] = ["on": true, "looping": len > 0, "len": Double(len) / fs, "phase": p, "heard": Double(min(wr, size)) / fs, "live": live.shown, "loop": len > 0 ? loop.shown : 0, "duck": duck, "extra": more.map { ["len": Double($0.len) / fs, "phase": $0.phase, "level": $0.len > 0 ? $0.strip.shown : 0] }]; if let f = failure { d["failed"] = f.step; d["code"] = Int(f.code) }; return d
    }

    // ---- the audio thread
    /// The loop, without end. Its last moment fades into what came right before its start, so the seam can't be heard.
    private func read(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int) {
        guard len > 0 else { memset(l, 0, n * 4); memset(r, 0, n * 4); return }
        for i in 0..<n {
            var x = tape[(seam + at) * 2], y = tape[(seam + at) * 2 + 1]; let left = len - at
            if left <= seam { let g = Float(seam - left + 1) / Float(seam + 1), k = (seam - left) * 2; x += (tape[k] - x) * g; y += (tape[k + 1] - y) * g }
            l[i] = x; r[i] = y; at += 1; if at >= len { at = 0 }
        }
    }
    private func take() {
        guard os_unfair_lock_trylock(&lock) else { return }; defer { os_unfair_lock_unlock(&lock) }
        if fresh { fresh = false; if next.keep != set.keep, let u = units[next.keep ? 0 : 1] { AudioUnitReset(u, kAudioUnitScope_Global, 0) }; set = next; live.want = set.live; loop.want = set.loop; fx.live.want = set.liveFx; fx.loop.want = set.loopFx }
        for i in 0..<2 { more[i].strip.want = set.extra[i]; more[i].rate = set.extraRate[i] }
        if let s = sync { sync = nil; fx.live.align(s, syncBeats); fx.loop.align(s, syncBeats); syncBeats = nil }
        if let q = later { later = nil; fx.live.later(q.live, q.wait); fx.loop.later(q.loop, q.wait) }
        for i in 0..<2 { if let o = moreOrder[i] { moreOrder[i] = nil; if o.kind == 1 { more[i].load(past, mask, wr - o.ago, o.len, seamLen, o.ago) } else if o.kind == 2 { more[i].len = 0 } else { more[i].skip(o.len) } } }
        if order == 1 {
            seam = seamLen; let from = wr - grabAgo - grabLen - seam
            for i in 0..<(grabLen + seam) { let k = ((from + i) & mask) * 2; tape[i * 2] = past[k]; tape[i * 2 + 1] = past[k + 1] }
            len = grabLen; at = ((grabAgo % len) + len) % len; loop.gate = 0; plain = true; hits.clear()
        } else if order == 2 { len = 0 }
        if move != 0, len > 0 { at = (((at + move) % len) + len) % len; loop.gate = 0; hits.clear() }; order = 0; move = 0
        if len > 0, plain != (set.rate == 1 && (set.shift == 0 || !set.keep)) {
            let i = set.keep ? 0 : 1; plain.toggle(); loop.gate = 0
            if plain { at = ((at - lag[i]) % len + len) % len } else { if let u = units[i] { AudioUnitReset(u, kAudioUnitScope_Global, 0) }; var todo = lag[i]; while todo > 0 { let n = min(todo, 4096); render(i, n); todo -= n } }     // the unit starts with a moment of silence: get that over with now
        }
    }
    private func render(_ i: Int, _ n: Int) {
        guard let u = units[i] else { memset(l2, 0, n * 4); memset(r2, 0, n * 4); return }
        abl[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: l2); abl[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(n * 4), mData: r2)
        var ts = AudioTimeStamp(); ts.mSampleTime = stamp; ts.mFlags = .sampleTimeValid; var fl = AudioUnitRenderActionFlags(); stamp += Double(n)
        if AudioUnitRender(u, &fl, &ts, 0, UInt32(n), abl.unsafeMutablePointer) != noErr { memset(l2, 0, n * 4); memset(r2, 0, n * 4); return }
        if let a = abl[0].mData, a != UnsafeMutableRawPointer(l2) { memcpy(l2, a, n * 4) }; if let b = abl[1].mData, b != UnsafeMutableRawPointer(r2) { memcpy(r2, b, n * 4) }
    }
    /// `flowing`: Spotify is really playing. Pauses are not kept, so a loop never contains one.
    func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ n: Int, flowing: Bool) {
        take()                                             // before this block is kept, so a loop ends exactly where the listener is
        if flowing { for i in 0..<n { let k = ((wr + i) & mask) * 2; past[k] = l[i]; past[k + 1] = r[i] }; wr += n }
        let looping = len > 0
        if looping { if plain { read(l2, r2, n) } else { render(set.keep ? 0 : 1, n) }; for i in 0..<n { hits.feed(Double(l[i] + r[i]), Double(l2[i] + r2[i])) } } else { memset(l2, 0, n * 4); memset(r2, 0, n * 4) }
        let ear = set.cue; if ear > 0, phones != nil { memset(cl, 0, n * 4); memset(cr, 0, n * 4); func add(_ a: UnsafeMutablePointer<Float>, _ b: UnsafeMutablePointer<Float>) { for i in 0..<n { cl[i] += a[i]; cr[i] += b[i] } }; if ear == 1 || ear == 4 { add(l, r) }; if ear == 2 || ear == 4 { add(l2, r2) } }
        let c3 = more[0].run(n) { a, b in if ear >= 3, self.phones != nil { for i in 0..<n { self.cl[i] += a[i]; self.cr[i] += b[i] } } }, c4 = more[1].run(n) { a, b in if ear >= 3, self.phones != nil { for i in 0..<n { self.cl[i] += a[i]; self.cr[i] += b[i] } } }
        if ear > 0, let phones { phones(cl, cr, n) }
        live.run(l, r, n); fx.live.run(l, r, n); if looping { loop.run(l2, r2, n) }; fx.loop.run(l2, r2, n)      // the loop's effects may still ring after the loop has ended
        let back = 1 / (0.25 * fs)
        for i in 0..<n {
            var x = Double(l[i]) + Double(l2[i]), y = Double(r[i]) + Double(r2[i]); if let c3 { x += Double(c3.0[i]); y += Double(c3.1[i]) }; if let c4 { x += Double(c4.0[i]); y += Double(c4.1[i]) }
            // Two songs together can be too loud. The level is pulled down at once and comes back slowly; it is never pushed up.
            let top = max(abs(x), abs(y)) * duck; if top > 0.98 { duck *= 0.98 / top } else if duck < 1 { duck = min(1, duck + (1 - duck) * back * 4 + 1e-9) }
            l[i] = Float(x * duck); r[i] = Float(y * duck)
        }
    }
}
/// Opens one of macOS's stereo units that pull their input from `cb`. The first step that fails is the answer.
func openUnit(_ kind: OSType, _ fs: Double, _ ref: UnsafeMutableRawPointer, _ proc: @escaping AURenderCallback) -> Result<AudioUnit, UnitFailure> {
    var d = AudioComponentDescription(componentType: kAudioUnitType_FormatConverter, componentSubType: kind, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0), made: AudioUnit?
    guard let c = AudioComponentFindNext(nil, &d) else { return .failure(UnitFailure(step: "find", code: 0)) }
    let e = AudioComponentInstanceNew(c, &made); guard e == noErr, let u = made else { return .failure(UnitFailure(step: "open", code: e)) }
    var f = AudioStreamBasicDescription(mSampleRate: fs, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked | kAudioFormatFlagIsNonInterleaved, mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0), most: UInt32 = 8192
    let z = UInt32(MemoryLayout<AudioStreamBasicDescription>.size); var cb = AURenderCallbackStruct(inputProc: proc, inputProcRefCon: ref)
    let steps: [(String, () -> OSStatus)] = [("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &f, z) }), ("format", { AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &f, z) }),
        ("buffer", { AudioUnitSetProperty(u, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &most, 4) }), ("connect", { AudioUnitSetProperty(u, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &cb, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) }), ("start", { AudioUnitInitialize(u) })]
    for (name, run) in steps { let e = run(); if e != noErr { AudioComponentInstanceDispose(u); return .failure(UnitFailure(step: name, code: e)) } }
    return .success(u)
}
