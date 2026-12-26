# Signal for Spotify

Signal adds audio tools, DJ decks and listening statistics to the Spotify desktop app on macOS. It runs on top of [Spicetify](https://spicetify.app), and everything happens on your own Mac.

![The Live page while a song plays: spectrum, spectrogram, stereo picture, loudness and dynamics](docs/images/live.jpg)

This is an unofficial project with no connection to Spotify, stats.fm or Every Noise at Once. Spotify's terms of use don't allow modifying the app, so you install this at your own risk.

It's a beta. I use it every day, but on one Mac and one version of Spotify, so check [what has been tested](docs/COMPATIBILITY.md) before you install.

## What it does

A waveform button above your library opens Signal. Its pages are grouped in one sidebar.

### Sound

Signal Audio, a small menu bar app that comes with it, reads Spotify's output as it plays. The Live page shows a spectrum, a spectrogram, the stereo image, loudness in LUFS (BS.1770 and EBU R128), true peak and crest factor. Signal path lists every stage between the stream and your output, how long each takes, and whether Spotify's own output is still bit-exact.

If you want to change the sound, there is a 12-band parametric EQ with headphone corrections from AutoEq, room correction from a WAV file, crossfeed, a compressor and true-peak limiter, reverb and tape effects, and separation into vocals, drums, bass and instruments. Settings can follow the output device, a song or an artist. A "Hear the original" button compares at matched loudness.

| Signal path | Equalizer |
|---|---|
| ![Each stage from the stream to the output](docs/images/signal-path.jpg) | ![Parametric EQ over the live spectrum](docs/images/equalizer.jpg) |

| Dynamics | Effects |
|---|---|
| ![Compressor, limiter and channel controls](docs/images/dynamics.jpg) | ![Speed, pitch, reverb, stems, tape and stereo](docs/images/effects.jpg) |

### Mixing

Two decks with beat and key matching, loops, cue points, EQ, filters and effects, plus MIDI controller support. Spotify only streams one song at a time, so the outgoing song is held as a loop while the next one comes in. You can rehearse a transition, or leave Automix running. The set planner orders songs by key, tempo and energy and tells you why two songs do or don't fit.

| Decks | Set planner |
|---|---|
| ![Gerry Mulligan on deck 1, GoGo Penguin loaded on deck 2](docs/images/decks.jpg) | ![A set of modern classical and Nordic jazz with keys and tempos](docs/images/set-planner.jpg) |

### Your music

With a public stats.fm profile or Spotify's own data export, Signal reads your full listening history. You get statistics for any period, a page for any past day, a written summary of your taste that you can refresh, and lists of things like songs you used to play a lot. The search on Discover takes plain sentences.

If you add the [Every Noise at Once](https://everynoise.com) data yourself, there is also a map of about 6,000 genres that shows which ones you know.

| Overview | Memory |
|---|---|
| ![Totals and most played artists for one day](docs/images/overview.jpg) | ![One day: covers, hours and songs](docs/images/memory.jpg) |

| Genres | Genre map |
|---|---|
| ![Dark jazz: artists, songs and related genres](docs/images/genres.jpg) | ![Folk and ambient corner of the genre map](docs/images/genre-map.jpg) |

| Discover | Connections |
|---|---|
| ![Searching for slow songs like Ludovico Einaudi](docs/images/discover.jpg) | ![Artists linked to Nils Frahm](docs/images/connections.jpg) |

| Songs | |
|---|---|
| ![Dynamic range, loudness and sections of one song](docs/images/songs.jpg) | [**A short video**](docs/images/demo.mp4) of Live, Decks, Connections and the genre map (no sound) |

### In Spotify itself

There are lyrics that follow the words, a waveform instead of the progress bar, a speed button for slowing songs down, eleven color schemes in light, dark and black, and a search on Cmd + J.

The screenshots are from my own install, with my library and listening history. My account and playlists are hidden, and on some pages I left out panels to make a smaller picture. Album covers belong to their owners.

## Installing

You need:

- an Apple silicon Mac with macOS 14.4 or later
- the [Spotify desktop app](https://www.spotify.com/download), [Spicetify](https://spicetify.app/docs/getting-started) and [Node.js](https://nodejs.org) 22 or later
- Apple's command line tools (`xcode-select --install`)

If most of that is new to you, use the [step-by-step guide](docs/INSTALL.md) instead. Otherwise, pause Spotify and run:

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git ~/signal-for-spotify
```

```bash
cd ~/signal-for-spotify && ./install.sh --check
```

That only checks your setup. To install:

```bash
./install.sh --stats-name YOUR-STATSFM-NAME
```

Leave out `--stats-name` if you don't use stats.fm. Then quit Spotify and open it again. If the installation fails partway, it restores what was there before. `./uninstall.sh` removes everything.

## Privacy

Signal has no accounts, analytics or server. It contacts Spotify the way the app already does, stats.fm for the profile you name, GitHub when you search for a headphone correction, and MusicBrainz when you ask for a lookup. Sound is processed as it plays and never saved; slowing songs down and mixing keep up to a minute of it in memory. [SECURITY.md](SECURITY.md) has the details.

## Documentation

- [Installation](docs/INSTALL.md), [tutorial](docs/TUTORIAL.md) and [troubleshooting](docs/TROUBLESHOOTING.md)
- [Feature reference](docs/FEATURES.md), [settings](docs/CONFIGURATION.md), [plugins](docs/PLUGINS.md)
- [How sound is measured](docs/DSP.md) and [how statistics are calculated](docs/STATISTICS.md)
- [Architecture](docs/ARCHITECTURE.md), [developing](docs/DEVELOPING.md), [changelog](CHANGELOG.md)

## Credits

Signal depends on [Spicetify](https://github.com/spicetify/cli), and uses data from [stats.fm](https://stats.fm) and Glenn McDonald's [Every Noise at Once](https://everynoise.com). It includes a performance patch for Ahmed Abdelaziz's [Constellation](https://github.com/Prog-Jacob/spicetify-apps). [THIRD_PARTY.md](THIRD_PARTY.md) has the full list with licenses.

## License

You can install Signal, use it and change your own copy for free. You can't redistribute it, sell it or present it as your own work without written permission. The [Signal Personal Use License](LICENSE) has the exact terms. Because of those limits it isn't open source, even though the code is public. GitHub forks are fine and keep the same license. Third-party parts keep [their own licenses](THIRD_PARTY.md).
