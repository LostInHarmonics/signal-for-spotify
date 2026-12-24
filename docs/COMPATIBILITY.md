# Compatibility

Signal uses parts of Spotify that are not documented and change between versions.

## Checking your own copy

```bash
node tools/compat.mjs
```

This looks inside your Spotify for the 39 things Signal relies on, and says which feature would miss what. It only reads. The installer runs it too: before installing, and again once Spicetify has prepared Spotify, because some of them only exist after that.

It can find missing parts, not changed behavior. "Found" is not the same as "tested".

## What has been tried

| | Tested | Notes |
|---|---|---|
| Spotify | 1.3.14.3042 | In daily use. For other versions, run the check above |
| Spicetify | 2.46.7 | Spicetify itself doesn't list Spotify 1.3.14 as supported yet |
| macOS | 27.3 | Installing, updating and removing also passed on clean Macs with macOS 15.8 and 26.7, without opening Spotify. 14.4 is the oldest that has the audio tap Signal Audio uses |
| Mac | Apple silicon | Intel is untested |
| Node.js | 24 | 22 or later should work |
| Windows, Linux | Not supported | The scripts and Signal Audio need macOS |

## Known issues

- **Spotify updates itself**, which removes the mods and may break them. `spicetify spotify-updates block` stops that. You then also miss Spotify's security fixes.
- **Startup.** With these versions Spicetify sometimes doesn't finish loading. Signal notices and reloads the page, at most twice.
- **Word timing in lyrics is nearly always an estimate.** Spotify usually sends the time of each line only. The page says which kind you are seeing.
- **Playback speed** can't be changed for music, only for podcasts and audiobooks.
- **The Constellation patch** fits version 1.3.0 of that app. It checks first and changes nothing if the app is different.
- **Dates before you started** come from stats.fm. Without a profile there, history begins on the day you install.

## Not tested yet

- Using it in Spotify on a second Mac, or on macOS versions other than 27.3
- Saving playlists, and adding to or removing from Liked Songs, on a real account
- Real files from Spotify's "Extended streaming history" (made-up files in both formats work)
- Cue points and beat loops during playback, and pop-out windows
- The **Places** lookup at MusicBrainz
