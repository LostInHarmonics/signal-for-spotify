# Signal for Spotify

Statistics, maps, lyrics and sound tools for the Spotify desktop app on macOS, built on [Spicetify](https://spicetify.app). Signal turns your own listening history into something you can explore, and shows what happens to the sound on its way to your ears. Your data stays on your Mac.

![The lyrics page following a song word by word](docs/images/lyrics.png)

> **Before you install:** this is an unofficial project. It isn't affiliated with or endorsed by Spotify, stats.fm or Every Noise at Once. Modifying the Spotify app is against Spotify's terms of use, and that risk is yours.

**Status:** beta, in daily use on one Mac with one version of Spotify. See [compatibility](docs/COMPATIBILITY.md) first.

## What you get

Everything sits behind one button above your library, in one sidebar.

| | |
|---|---|
| **You** | Your listening for any stretch of time, with 28 statistics, heatmaps down to minutes, habits by time of day and season, past days rebuilt from your plays, and eras found automatically |
| **Music** | Ask your library in plain words, find songs that sound alike, rank dynamic range and loudness, see 6,000 genres on a map with your own coverage, and explore how your artists connect |
| **Sound** | Live spectrum, stereo and loudness (LUFS), an equalizer with corrections for your headphones, slowed + reverb, vocals and drums apart, a compressor and limiter, and every step from the file to your ears |
| **Mix** | Two decks with loops, cues, effects and beat-matched mixes, loops on two more, a set planner, MIDI controllers, and a workspace of panels you arrange |
| **In Spotify itself** | Lyrics that follow the words, a waveform for a progress bar, slower songs from 0.5× to 1×, eleven color schemes that can fill the whole window, in light, dark and true black, and Cmd + J to find anything |

It is built to run all day: while the music is paused, nothing of it runs. Graphs slow down on battery, in Low Power Mode, and while you use another app.

## See it

[![Artists as a network, grouped by what belongs together. Click to watch the video](docs/images/connections-dark.jpg)](docs/images/demo.mp4)

**[Watch the 30-second video](docs/images/demo.mp4)** (no sound)

| Overview | Genre map |
|---|---|
| ![Totals and most played artists, songs and genres, light](docs/images/overview-light.jpg) | ![The genre map glowing where the listener spends time, dark](docs/images/genre-map-dark.jpg) |

| Live | Equalizer |
|---|---|
| ![Spectrum, spectrogram, stereo picture and loudness, dark](docs/images/live-dark.jpg) | ![A parametric equalizer over the live spectrum, dark](docs/images/equalizer-dark.jpg) |

| Effects | Dynamics |
|---|---|
| ![Speed, slowed + reverb, stems, tape and stereo, dark](docs/images/effects-dark.jpg) | ![Compressor, limiter and channel tools, light](docs/images/dynamics-light.jpg) |

| Decks | Set planner |
|---|---|
| ![Two decks with loops, cue pads and effects, dark](docs/images/decks-dark.jpg) | ![A set ordered by key, tempo and energy, light](docs/images/set-planner-light.jpg) |

| Songs | Discover |
|---|---|
| ![One song's dynamics, rhythm and parts, dark](docs/images/songs-dark.jpg) | ![Asking the library in plain words, light](docs/images/discover-light.jpg) |

| Habits | When you listen |
|---|---|
| ![Artists that belong to a time of day, dark](docs/images/habits-dark.jpg) | ![A month of listening, hour by hour, light](docs/images/when-you-listen-light.jpg) |

| Terrain | River |
|---|---|
| ![Listening time as a mountain landscape, dark](docs/images/terrain-dark.jpg) | ![A river of genres over four years, dark](docs/images/river-dark.jpg) |

These are the real pages, shown outside Spotify with made-up data: every artist, song, genre, cover and lyric is invented, and the sound is a test signal. How to use all of it is in the [tutorial](docs/TUTORIAL.md).

## Install

Signal is free for anyone to install and use. You may not redistribute it, sell it or claim it as your own; see the [license](#license).

You need macOS 14.4 or later on Apple silicon, the [Spotify desktop app](https://www.spotify.com/download), [Spicetify](https://spicetify.app/docs/getting-started), [Node.js](https://nodejs.org) 22 or later, and Apple's command line tools. **New to this? The [step-by-step guide](docs/INSTALL.md)** starts from an empty Mac and also covers the first start, permissions and setting it up.

If you have all of that, pause Spotify and run:

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git ~/signal-for-spotify
```

```bash
cd ~/signal-for-spotify && ./install.sh --check
```

The check changes nothing and tells you what is missing. Then:

```bash
./install.sh --stats-name YOUR-STATSFM-NAME
```

Leave out `--stats-name` if you don't use stats.fm. Quit Spotify, open it again, and click the waveform button above your library. If anything fails on the way, the installer puts everything back as it was. To remove everything, run `./uninstall.sh`.

## Your privacy

There are no accounts, analytics or servers. Signal talks to Spotify as its own app does, to stats.fm for the public profile you name, to MusicBrainz only when you ask for a lookup, and to GitHub only when you search for headphone corrections. Signal Audio works on the sound as it plays. For slower songs and the decks it keeps up to a minute in memory; it never saves any. Details in [SECURITY.md](SECURITY.md).

## Documentation

- **Start here:** [install, step by step](docs/INSTALL.md) · [tutorial for everything](docs/TUTORIAL.md)
- **Look things up:** [features](docs/FEATURES.md) · [settings](docs/CONFIGURATION.md) · [plugins](docs/PLUGINS.md) · [troubleshooting](docs/TROUBLESHOOTING.md) · [compatibility](docs/COMPATIBILITY.md)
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
