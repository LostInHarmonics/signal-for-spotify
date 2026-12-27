# Signal for Spotify

Signal is a [Spicetify](https://spicetify.app) mod for the Spotify desktop app on macOS. It puts an equalizer and level meters behind Spotify's sound, lets you mix songs on two decks, and turns your listening history into pages you can look through.

![The Live page while a song plays: spectrum, spectrogram, stereo picture, loudness and dynamics](docs/images/live.jpg)

It's a beta. I use it every day on one Mac with Spotify 1.3.14, and anything outside that is less certain. [COMPATIBILITY.md](docs/COMPATIBILITY.md) says what has been tried and what hasn't. Signal is unofficial, and Spotify's terms don't allow modifying the app, so installing it is your own risk.

After installing, click the waveform button above your library to open it.

## Sound

Spicetify can only change Spotify's pages, not its audio. That part is done by Signal Audio, a small menu bar app that picks up Spotify's output, processes it and plays the result. If you quit it, Spotify sounds the way it always did.

There's a 12-band parametric EQ with headphone corrections from AutoEq. Crossfeed is on the same page, and there are others for the compressor and limiter and for effects like reverb and tape. "Hear the original" switches back to the untouched sound at the same loudness, because louder nearly always seems better.

![Parametric EQ over the live spectrum](docs/images/equalizer.jpg)

It can also split a song into vocals, drums, bass and the rest. Vocals come out best, since they're the only part that uses a neural model. The others leak into each other a little.

The measurements follow BS.1770 and EBU R128, and [DSP.md](docs/DSP.md) explains how each one is made. The [signal path page](docs/images/signal-path.jpg) shows every step the sound goes through and how long it takes.

## Mixing

![Gerry Mulligan on deck 1, GoGo Penguin loaded on deck 2](docs/images/decks.jpg)

Spotify streams one song at a time, so two full songs can't play together. When you mix, Signal loops the last beats of the playing song while the next one starts underneath, lines up the beats and fades across. You can try a transition before using it, or let Automix do them all.

The [set planner](docs/images/set-planner.jpg) sorts songs by key, tempo and energy, and tells you why two of them don't fit. MIDI controllers should work, but I've only tested a simulated one.

## Your listening history

Signal can read your history from a public stats.fm profile or from the data export Spotify sends you on request. Without either, it starts counting on the day you install it.

Pick a day under Memory and you see what you played, hour by hour. Discover understands searches like "slow songs like Ludovico Einaudi". There's more in the [feature reference](docs/FEATURES.md), and [STATISTICS.md](docs/STATISTICS.md) has the formulas.

![One day: covers, hours and songs](docs/images/memory.jpg)

The genre map needs data from [Every Noise at Once](https://everynoise.com), which isn't included. [INSTALL.md](docs/INSTALL.md) explains how to add it. You then get about 6,000 genres, with the ones you know marked.

![Folk and ambient corner of the genre map](docs/images/genre-map.jpg)

<details>
<summary>More screenshots</summary>

Overview for one day:

![Totals and most played artists for one day](docs/images/overview.jpg)

The dark jazz page:

![Dark jazz: artists, songs and related genres](docs/images/genres.jpg)

Artists connected to Nils Frahm:

![Artists linked to Nils Frahm](docs/images/connections.jpg)

Search on Discover:

![Searching for slow songs like Ludovico Einaudi](docs/images/discover.jpg)

One song measured:

![Dynamic range, loudness and sections of one song](docs/images/songs.jpg)

Compressor and limiter:

![Compressor, limiter and channel controls](docs/images/dynamics.jpg)

Effects:

![Speed, pitch, reverb, stems, tape and stereo](docs/images/effects.jpg)

</details>

There's also a [19-second video](docs/images/demo.mp4) without sound. Everything in the pictures is my own library. I hid my account and playlists and left a few panels out. The album covers belong to their owners.

## Changes to Spotify itself

The progress bar becomes a waveform. The microphone in the player bar opens a lyrics page that fills in words as they're sung, though Spotify usually only sends the time of each line, so the timing inside a line is a guess. The 1.0× button slows songs down. It can't speed them up, because Spotify doesn't deliver them any faster.

Colors are under Customize, and Cmd + J opens a search for pages and songs.

## Installing

You need an Apple silicon Mac with macOS 14.4 or later, the [Spotify desktop app](https://www.spotify.com/download), [Spicetify](https://spicetify.app/docs/getting-started), [Node.js](https://nodejs.org) 22 or later, and Apple's command line tools (`xcode-select --install`). If you haven't used Terminal much, follow [INSTALL.md](docs/INSTALL.md), which goes one step at a time.

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git ~/signal-for-spotify
cd ~/signal-for-spotify
./install.sh --check
```

The last line only checks your Mac. If it finds nothing wrong, pause Spotify and install:

```bash
./install.sh --stats-name YOUR-STATSFM-NAME
```

Leave out `--stats-name` if you don't use stats.fm. Quit Spotify and open it again when it's done. An installation that fails partway puts back what was there before, and `./uninstall.sh` removes Signal.

The [tutorial](docs/TUTORIAL.md) is a good place to start after that. If something doesn't work, look in [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md). Spotify updates itself, and that removes the mod until you run `spicetify backup apply`.

## Privacy

There's no account and nothing is sent to me. Signal asks stats.fm for the profile you name once a day, GitHub when you look for a headphone correction, and MusicBrainz when you use one of its lookups. Lyrics and song analyses come from Spotify, like they do in the normal app.

Your music isn't recorded to disk. Slowing a song down or mixing keeps up to a minute of it in memory. The rest is in [SECURITY.md](SECURITY.md).

## Changing the code

Start with [ARCHITECTURE.md](docs/ARCHITECTURE.md) and [DEVELOPING.md](docs/DEVELOPING.md). [PLUGINS.md](docs/PLUGINS.md) is for adding a page without touching the rest, [CONFIGURATION.md](docs/CONFIGURATION.md) lists the settings, and the [changelog](CHANGELOG.md) has what's new.

## License and credits

You can use Signal and change your own copy for free. Redistributing it, selling it or presenting it as your own needs my written permission. That means it isn't open source, although you can read all of it here. Forks on GitHub are fine and keep the same license. The exact terms are in the [Signal Personal Use License](LICENSE).

None of this would run without [Spicetify](https://github.com/spicetify/cli). The history comes from [stats.fm](https://stats.fm), and the genres are Glenn McDonald's work at [Every Noise at Once](https://everynoise.com). Signal also includes a patch that makes Ahmed Abdelaziz's [Constellation](https://github.com/Prog-Jacob/spicetify-apps) run faster. Everything else it uses is in [THIRD_PARTY.md](THIRD_PARTY.md), with licenses. Spotify, stats.fm and Every Noise at Once have nothing to do with this project.
