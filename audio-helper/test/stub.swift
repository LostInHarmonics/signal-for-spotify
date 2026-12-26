import Foundation
import CoreAudio
// What cue.swift needs from engine.swift, so the mixer can be tested without a sound device
func prop<T>(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope, _ zero: T) -> T? { nil }
func text(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String? { nil }
func list(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> [AudioObjectID] { [] }
let system = AudioObjectID(1)
func describe(_ id: AudioObjectID, _ uid: String, _ hz: Double) -> [String: Any] { [:] }
