# Signal for Spotify

**An audiophile's workbench and a DJ booth inside the Spotify desktop app on macOS.** Signal shows every step your music takes from the stream to your ears, measures it by published standards, corrects it for your headphones, and mixes it on beat-matched decks. Built on [Spicetify](https://spicetify.app). Everything runs on your Mac.

![Live spectrum, spectrogram, stereo picture, loudness and dynamics of a song](docs/images/live-dark.jpg)

> **Before you install:** this is an unofficial project. It isn't affiliated with or endorsed by Spotify, stats.fm or Every Noise at Once. Modifying the Spotify app is against Spotify's terms of use, and that risk is yours.

**Status:** beta, in daily use on one Mac with one version of Spotify. See [compatibility](docs/COMPATIBILITY.md) first.

## What you get

Everything sits behind one button above your library, in one sidebar.

### For listening closely

- **See the whole chain.** Every step with its delay, whether Spotify's output is bit-exact, and where something changes the sound
- **Measure it.** Loudness in LUFS after ITU-R BS.1770 and EBU R128, true peak, loudness range, crest factor, spectrum, spectrogram, stereo field, and distortion of your own settings
- **Match the sample rate.** Your output follows the music's own rate while it plays, and goes back afterwards
- **Correct your headphones.** Thousands of AutoEq measurements by name, 12 parametric bands or 31 fixed ones, room correction from a WAV file, crossfeed, and settings for each output device
- **Compare honestly.** The untouched song at the same loudness, one click away. Nothing ever gets louder by surprise
- **Judge the master.** Rank your library by dynamic range and loudness, and set different releases of one song side by side
- **Shape it if you want to.** Compressor, true-peak limiter, four bands, dynamic equalizer, channel delay and level

### For mixing

- **Two decks** with beat-matched, key-matched mixes, eight cue pads, loops, EQ, filter and effects on the beat, and loops on two more decks. Spotify plays one song at a time, so the leaving song carries on as a loop
- **Rehearse** a change-over, **Rescue** a mix that went wrong, or let **Automix** go on by itself and keep clear of singing
- **MIDI controllers** with lights and motor faders, a beat clock, and listening ahead on a second output
- **Set planner** by key, tempo and energy, with a key wheel and reasons for every transition
- **Vocals, drums, bass and instruments** apart, slowed + reverb, tape, and pitch that keeps voices natural

### And for the music itself

| | |
|---|---|
| **Music** | Songs that sound alike, your library in plain words, 6,000 genres on a map, and how your artists connect |
| **You** | 28 statistics for any stretch of time, heatmaps, habits, past days rebuilt from your plays, and eras found automatically |
| **In Spotify itself** | Lyrics that follow the words, a waveform for a progress bar, slower songs, eleven color schemes, and Cmd + J to find anything |

It is built to run all day: while the music is paused, nothing of it runs. Graphs slow down on battery, in Low Power Mode, and while you use another app.

## See it

[![Two decks with waveforms, loops, cue pads and effects. Click to watch the video](docs/images/decks-dark.jpg)](docs/images/demo.mp4)

**[Watch the 30-second video](docs/images/demo.mp4)** (no sound)

| Signal path | Equalizer |
|---|---|
| ![The steps from the stream to the headphones, light](docs/images/signal-path-light.jpg) | ![A parametric equalizer over the live spectrum, dark](docs/images/equalizer-dark.jpg) |

| Dynamics | Effects |
|---|---|
| ![Compressor, limiter and channel tools, light](docs/images/dynamics-light.jpg) | ![Speed, slowed + reverb, stems, tape and stereo, dark](docs/images/effects-dark.jpg) |

| Set planner | Songs |
|---|---|
| ![A set ordered by key, tempo and energy, light](docs/images/set-planner-light.jpg) | ![One song's dynamics, rhythm and parts, dark](docs/images/songs-dark.jpg) |

| Genre map | Connections |
|---|---|
| ![The genre map glowing where the listener spends time, dark](docs/images/genre-map-dark.jpg) | ![Artists as a network, grouped by what belongs together, dark](docs/images/connections-dark.jpg) |

| Overview | Discover |
|---|---|
| ![Totals and most played artists, songs and genres, light](docs/images/overview-light.jpg) | ![Asking the library in plain words, light](docs/images/discover-light.jpg) |

| Lyrics | Terrain |
|---|---|
| ![The lyrics page following a song word by word](docs/images/lyrics.png) | ![Listening time as a mountain landscape, dark](docs/images/terrain-dark.jpg) |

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
- **How the numbers are made:** [sound](docs/DSP.md) · [statistics](docs/STATISTICS.md)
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
