# Compatibility

Signal uses parts of Spotify that are not documented and change between versions.

## Checking your own copy

```bash
node tools/compat.mjs
```

This looks inside your Spotify for the 39 things Signal relies on, and says which feature would miss what. It only reads. The installer runs it too: before installing, and again once Spicetify has prepared Spotify, because some of them only exist after that.

**System > Fits this Spotify** does something similar in the running app, and Signal tells you if a part is gone after an update.

Neither can tell whether a part still behaves the same, so a clean result doesn't mean that version was tested.

## What has been tried

| | Tested | Notes |
|---|---|---|
| Spotify | 1.3.14.3042 | In daily use. For other versions, run the check above |
| Spicetify | 2.46.7 | Spicetify itself doesn't list Spotify 1.3.14 as supported yet |
| macOS | 27.3 and 27.3.1 | Installing, updating and removing also passed on clean Macs with macOS 15.8 and 26.7, without opening Spotify. 14.4 is the oldest that has the audio tap Signal Audio uses |
| Mac | M5 Max with 48 GB, M2 MacBook Air with 8 GB | The M2 was used to record performance, not every feature. Intel is untested |
| Node.js | 24 | 22 or later should work |
| Windows, Linux | Not supported | The scripts and Signal Audio need macOS |

## Known issues

- **Spotify updates itself**, which removes the mods and may break them. `spicetify spotify-updates block` stops that. You then also miss Spotify's security fixes.
- **Startup.** With these versions Spicetify sometimes doesn't finish loading. Signal notices and reloads the page, at most twice.
- **Word timing in lyrics is nearly always an estimate.** Spotify usually sends the time of each line only. The page says which kind you are seeing.
- **Songs can be slowed but not sped up**, because Spotify only delivers them at normal speed. Podcasts and audiobooks can do both.
- **Full screen** only works while Spotify is the app in front.
- **Taking a song apart** uses a neural model for the voice only. Drums, bass and instruments leak into each other a little.
- **The Constellation patch** fits version 1.3.0 of that app. It checks first and changes nothing if the app is different.
- **Dates before you started** come from stats.fm. Without a profile there, history begins on the day you install.

## Not tested yet

- Every feature on a second Mac, and running in Spotify on macOS versions other than 27.3 and 27.3.1
- Saving playlists, and adding to or removing from Liked Songs, on a real account
- Real files from Spotify's "Extended streaming history" (made-up files in both formats work)
- The lookups at MusicBrainz (**Places** and **Samples and origins**)
- MIDI controllers other than a simulated one, a beat clock from real hardware, and listening ahead on a second output
- The workspace in its own window on a second screen
- The shorter delay on the decks with real music, only with test signals
- Runs of many hours: the leak test has only run for minutes
- Battery use on Macs other than an M5 Max
- The changes made for 8 GB Macs in beta 4, on such a Mac
