# Feature reference

What each page does. For instructions, see the [tutorial](TUTORIAL.md). Pages are opened from the waveform button above your library, or with Cmd + J and the page's name.

## Sound

These pages need Signal Audio, the menu bar app installed with Signal. Changes fade in, and a new setting or output device never makes the sound suddenly louder. *Hear the original* switches to the untouched song at the same loudness.

### Live

Spectrum, spectrogram or waterfall, stereo image, loudness in LUFS, true peak and crest factor for the playing song. [DSP.md](DSP.md) explains how each is measured.

### Signal path

![Each stage from the stream to the output, with its delay](images/signal-path.jpg)

Lists every stage between the stream and your output, with its delay and what it changes. It also tells you whether Spotify's output is bit-exact, can switch your Mac's output to the music's sample rate, and measures the distortion of your current settings with silent test tones. The delay setting trades response time against power.

### Equalizer

Up to 12 parametric bands, or 31 fixed ones. Headphone corrections come from the measurements collected by [AutoEq](https://github.com/jaakkopasanen/AutoEq), and room correction from any impulse response in a WAV file. Crossfeed and a simulated pair of speakers are for headphones. You can save presets, and settings per output device.

### Dynamics

Compressor, true-peak limiter, four-band compressor and dynamic EQ, plus delay, level and mono for the two channels.

### Effects

Speed, pitch, reverb, tape, stereo width, tone for the middle and sides, and spectral freeze. Songs can be split into vocals, drums, bass and instruments. The vocals come from macOS's own neural model. The other three are separated by the shape of the sound and leak into each other. Any setup can be remembered for a song or an artist.

## Mix

### Decks

Turn the mixer on, load a song on the free deck and press *Mix in*. Spotify streams one song at a time, so Signal loops the last beats of the playing song, starts the next one silently, lines up the beats and fades across. Two full songs never play together, and decks 3 and 4 only hold loops.

Transitions can be a blend, an echo out, a filter sweep, a reverb wash or a cut on the bar. Each deck has loops, eight cue points, EQ, a filter, four effects synced to the beat, an XY pad and an editable beat grid. *Rehearse* plays a transition and returns to where you were. *Automix* keeps going on its own, and avoids singing when the lyrics have timing. A second output can be used to listen ahead, and MIDI controllers are supported, including lights and motor faders.

Section names such as *Chorus* and *Drop* are guesses based on loudness.

### Set planner

Orders songs by key, tempo, energy and other weights you choose. Point at a percentage to see why two songs fit. You can drag songs around, draw an energy curve, and see the keys on a wheel.

### Workspace

A page you put together from panels. *Pop out* opens a panel in a small window that stays on top, and *Own window* does the same with the whole page. Layouts can be shared as text. The *Listen*, *Studio* and *Mix* buttons at the top right switch between three of them. [Plugins](PLUGINS.md) can add panels.

## Music

### Discover

![Searching for slow songs like Ludovico Einaudi](images/discover.jpg)

Type what you want to hear, for example *20 sad slow songs from 2019 I played at night*. The sentence is read by fixed rules on your Mac, and the page shows how it was understood. Other panels list songs you may return to, songs you stopped playing, lesser-known songs by your artists, and small artists. Every list can be played, queued or saved as a playlist.

### Songs

Reads Spotify's analysis of your songs, about 0.1 MB each. With that it finds songs that sound like the current one or like one section of it, ranks songs, artists and albums by dynamic range and loudness, compares releases of the same song, and shows how an album flows. Samples and covers are looked up on MusicBrainz when you ask. *Recognize instruments* uses the sound classifier in macOS and is right about families more often than about single instruments. Spotify has no analysis for some songs.

### Genres and Genre map

![Dark jazz: artists, songs and related genres](images/genres.jpg)

A table and a map of more than 6,000 genres, showing how many of each genre's artists you know and how much you've listened to them. There are levels from Bronze (10%) to Completionist (100%), paths between two genres, and a list of genres you've missed. You [add the genre data yourself](INSTALL.md#5-the-genre-map-optional).

### Connections

Your artists and genres as a network, a galaxy, a landscape, a river, a calendar, a world map or a timeline. Click a dot for details. *Path from here* finds the strongest chain to another artist.

## You

### Overview

Totals, most played artists, songs, genres and albums, a heatmap that goes from all years down to five minutes, and 28 statistics. It works for any period and can compare two. Point at a number for its formula and range; *est* means it is an estimate. Exports to a web page, CSV or JSON.

### Habits

What you play more at certain times of day or year, songs you skip, how long songs take to grow on you, how your taste changed between two dates, and which parts of songs you replay.

### Memory

![One day: covers, hours and songs](images/memory.jpg)

Shows any past day, month or year, and can queue the plays from that time in their original order. It also splits your history into eras, which you can rename and add notes or pictures to.

### Fingerprint

A written summary of your whole history: how varied it is, which genres and artists shape it, and where you differ from what similar genres would suggest. *Refresh* fetches your newest plays and works it out again. The last twelve are kept, along with what changed between them. It needs your listening history and a finished genre scan.

## Setup

### Library check

Finds duplicates, songs that are no longer available, liked songs you never play and playlists that overlap, and keeps a history of your playlists. Only two actions change your account. Both show the full list and ask first, and both can be undone.

### Listening data

Import, progress, what is known and what's missing, backup and restore.

### System

Shows the power, processor and memory Signal uses. You can set how it behaves on battery, turn background jobs off, and switch on the menu bar player or Discord status. *Fits this Spotify* checks that everything Signal relies on is there. *Settings copies* goes back to earlier settings. After three failed starts, Signal opens in safe mode.

### Tour and Customize

The tour takes about two minutes. Customize has eleven color schemes in light, dark and black, [your own schemes](CONFIGURATION.md#color-schemes-of-your-own), glass or solid panels, text size, the library column, parts of Spotify to hide, keyboard shortcuts and plugins.

## In Spotify itself

The microphone in the player bar opens the lyrics. Words fill with color as they're sung, clicking a line jumps to it, and − and + shift the timing for that song. Spotify usually only sends the time of each line, so the timing within a line is estimated. The Now Playing panel has a smaller version.

The *1.0×* button next to the play controls slows songs down; double-click it to go back to normal. Songs can't go faster than normal, because Spotify delivers them at that speed. [DSP.md](DSP.md#slower-songs) explains how it works.

The progress bar is a waveform. The label by the volume shows the actual quality, and its dot shows when something changes the sound. Spotify's settings and profile pages use Signal's colors. Cmd + J, *Artwork* shows the cover, a record, the lyrics, or a ring or waves that follow the sound, full screen or in a window.

## Keys

| Key | Action |
|---|---|
| Cmd + J | Search, open pages, run commands |
| I | Signal path of the playing song |
| [ ] \ | Loop start, end, clear |
| , . | Back or forward 5 seconds |
| Z | Hide the sidebars |
| ? | List of shortcuts |
| ↑ ↓ in the sidebar | Previous or next page |
| Option + ↑ ↓ | Previous or next page, from anywhere |
| Esc | Close the lyrics, a full-screen panel, the tour or a menu |

On Decks, unless you change them under *Controllers > Assign keys and controls*:

| Key | Action |
|---|---|
| M | Mix in, or stop the mix |
| L | Loop 4 beats, or release |
| - and = | Halve or double the loop |
| 1 to 8 | Cues of the playing deck; with Shift, of the other one |
| Q, P | Bass of deck 1 or 2 off and on |
| R | Rescue: ends loops and mixes, clears effects |
| F | Full screen |
