import Foundation
import AVFoundation
import SoundAnalysis

/// Recognises instruments with the sound classifier built into macOS, on this Mac. It knows about 300 sounds; related ones are easily confused
/// (a flute for an organ), so they are reported as families. Runs on the engine's queue, a few milliseconds for every 1.5 seconds of music.
final class Ears: NSObject, SNResultsObserving {
    static let families: [(String, Set<String>)] = [
        ("Voice", ["singing", "choir_singing", "rapping", "humming", "yodeling"]), ("Guitar", ["guitar", "electric_guitar", "acoustic_guitar", "guitar_strum", "guitar_tapping", "steel_guitar_slide_guitar"]), ("Bass", ["bass_guitar", "double_bass"]),
        ("Piano", ["piano", "electric_piano", "harpsichord"]), ("Organ", ["organ", "electronic_organ", "hammond_organ", "accordion", "harmonica"]), ("Synthesizer", ["synthesizer", "theremin"]),
        ("Drums", ["drum_kit", "drum", "snare_drum", "bass_drum", "cymbal", "tabla", "timpani"]), ("Strings", ["bowed_string_instrument", "violin_fiddle", "cello"]), ("Brass", ["brass_instrument", "trumpet", "trombone", "french_horn"]),
        ("Woodwind", ["flute", "saxophone", "clarinet", "bassoon"]), ("Mallets and bells", ["mallet_percussion", "marimba_xylophone", "vibraphone", "glockenspiel", "steelpan", "bell", "gong"]), ("Other plucked", ["harp", "banjo", "mandolin", "ukulele", "sitar", "zither"])]
    var onHeard: (([String: Double]) -> Void)?; private(set) var failure: String?
    private let analyzer: SNAudioStreamAnalyzer, format: AVAudioFormat, buffer: AVAudioPCMBuffer; private var at: AVAudioFramePosition = 0
    init?(_ fs: Double) {
        guard fs >= 16000, let f = AVAudioFormat(standardFormatWithSampleRate: fs, channels: 1), let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: AVAudioFrameCount(fs / 4)) else { return nil }
        format = f; buffer = b; analyzer = SNAudioStreamAnalyzer(format: f); super.init()
        do { let r = try SNClassifySoundRequest(classifierIdentifier: .version1); r.overlapFactor = 0.5; try analyzer.add(r, withObserver: self) } catch { return nil }
    }
    func feed(_ l: Float, _ r: Float) { let n = Int(buffer.frameLength); buffer.floatChannelData![0][n] = (l + r) / 2; buffer.frameLength += 1; if buffer.frameLength == buffer.frameCapacity { flush() } }
    private func flush() { analyzer.analyze(buffer, atAudioFramePosition: at); at += AVAudioFramePosition(buffer.frameLength); buffer.frameLength = 0 }
    func request(_ request: SNRequest, didProduce result: SNResult) {
        guard let c = result as? SNClassificationResult else { return }; var by: [String: Double] = [:]; for k in c.classifications { by[k.identifier] = k.confidence }
        guard (by["music"] ?? 0) > 0.3 || Self.families[0].1.contains(where: { (by[$0] ?? 0) > 0.5 }) else { onHeard?([:]); return }      // speech or silence: nothing to say about instruments
        var out: [String: Double] = [:]; for (name, ids) in Self.families { let v = ids.compactMap { by[$0] }.max() ?? 0; if v >= 0.15 { out[name] = (v * 100).rounded() / 100 } }; onHeard?(out)
    }
    func request(_ request: SNRequest, didFailWithError error: Error) { failure = error.localizedDescription }
}
