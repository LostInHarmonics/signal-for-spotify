# Signal for Spotify

Statistics, maps, lyrics and sound tools for the Spotify desktop app on macOS, built on [Spicetify](https://spicetify.app). Signal turns your own listening history into something you can explore, and shows what happens to the sound on its way to your ears. Your data stays on your Mac.

![The lyrics page following a song word by word](docs/images/lyrics.png)

> **Before you install:** this is an unofficial project. It isn't affiliated with or endorsed by Spotify, stats.fm or Every Noise at Once. Modifying the Spotify app is against Spotify's terms of use, and that risk is yours.

**Status:** beta, in daily use on one Mac with one version of Spotify. See [compatibility](docs/COMPATIBILITY.md) first.

## What you get

| Part | What it does |
|---|---|
| **Look and layout** | Eleven color schemes, each light and dark. Move the tab icons, trim the library, and hide parts of Spotify you don't use |
| **Lyrics** | A full page and a sidebar version that follow the words, with album-colored backdrop, full screen and per-song timing |
| **Waveform and loops** | The progress bar shows the song's loudness. Loop any section, and jump anywhere with Cmd + J |
| **Lab** | Live spectrum, spectrogram, stereo picture, loudness (LUFS), true peak, parametric EQ, crossfeed, pitch, a profile for each output device, and a status page that says what works on your Mac |
| **Music DNA** | 28 statistics for any period, past days rebuilt from your plays, automatic eras, a graph explorer, DJ sets, discovery and library checks |
| **Every Noise tab** | A map of over 6,000 genres with your own coverage on it (you add the genre data yourself) |

## See it

[![The graph explorer. Click to watch the 28-second video](docs/images/explorer-dark.png)](docs/images/demo.mp4)

**[Watch the 28-second video](docs/images/demo.mp4)** (no sound)

| Music DNA | Every Noise |
|---|---|
| ![Music DNA statistics, dark](docs/images/music-dna-dark.png) | ![The genre map glowing where the listener spends time, dark](docs/images/every-noise-dark.png) |
| ![Music DNA statistics, light](docs/images/music-dna-light.png) | ![The genre map, light](docs/images/every-noise-light.png) |

| DJ | Explorer |
|---|---|
| ![A set ordered by key, tempo and energy, dark](docs/images/dj-dark.png) | ![Listening time as a mountain landscape](docs/images/explorer-terrain-dark.png) |
| ![The DJ page, light](docs/images/dj-light.png) | ![The graph explorer, light](docs/images/explorer-light.png) |

| Genres over time | Lab |
|---|---|
| ![A river of genres over four years](docs/images/explorer-river-dark.png) | ![Live spectrum, stereo picture and loudness](docs/images/lab-sound.png) |

These are the real pages, shown outside Spotify with made-up data: every artist, song, genre, cover and lyric is invented, and the sound is a test signal. More in the [feature overview](docs/FEATURES.md).

## Install

Signal is free for anyone to install and use. You may not redistribute it, sell it or claim it as your own; see the [license](#license).

You need macOS 14.4 or later on Apple silicon, the [Spotify desktop app](https://www.spotify.com/download), [Spicetify](https://spicetify.app/docs/getting-started), [Node.js](https://nodejs.org) 22 or later, and Apple's command line tools (`xcode-select --install`).

Download the project and check your Mac:

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git
cd signal-for-spotify
./install.sh --check
```

The check changes nothing and tells you what is missing. Then:

```bash
./install.sh --stats-name YOUR-STATSFM-NAME
```

Leave out `--stats-name` if you don't use stats.fm. If anything fails on the way, the installer puts everything back as it was. To remove everything, run `./uninstall.sh`. [Full instructions](docs/INSTALL.md), including the Every Noise tab.

## Your privacy

There are no accounts, analytics or servers. Signal talks to Spotify as its own app does, to stats.fm for the public profile you name, and to MusicBrainz only if you agree to an artist lookup. Signal Audio measures sound and records nothing. Details in [SECURITY.md](SECURITY.md).

## Documentation

- **Using it:** [install](docs/INSTALL.md) · [features](docs/FEATURES.md) · [settings](docs/CONFIGURATION.md) · [troubleshooting](docs/TROUBLESHOOTING.md) · [compatibility](docs/COMPATIBILITY.md)
- **How the numbers are made:** [statistics](docs/STATISTICS.md) · [sound](docs/DSP.md)
- **Working on it:** [architecture](docs/ARCHITECTURE.md) · [developing](docs/DEVELOPING.md) · [changes](CHANGELOG.md)

## Credits

Signal is original work by its author. It stands on other people's work, above all [Spicetify](https://github.com/spicetify/cli), [stats.fm](https://stats.fm), Glenn McDonald's [Every Noise at Once](https://everynoise.com), and Ahmed Abdelaziz's [Constellation](https://github.com/Prog-Jacob/spicetify-apps). [THIRD_PARTY.md](THIRD_PARTY.md) lists what is original, what isn't, and under which terms.

## License

Free to use, under the [Signal Personal Use License](LICENSE):

| You may | You may not, without written permission |
|---|---|
| Install it and use it yourself, on all your Macs | Redistribute it, changed or unchanged |
| Read the code and learn from it | Sell it, or put it in something that is sold |
| Change your own copy for your own use | Claim it as your own, or remove the copyright notice |

To share it, share the link to this page. The source is public, but because of these limits it isn't open source in the usual sense. Forks on GitHub are fine, as GitHub's terms allow, and stay under the same license. Third-party parts keep [their own licenses](THIRD_PARTY.md).
