# Features

Everything Signal can do, in short. The [tutorial](TUTORIAL.md) shows how, step by step.

All of Signal's pages share one sidebar. Open it with the waveform button above your library, or press Cmd + J and type a page's name.

## Sound

These pages need Signal Audio, a small menu bar app that is installed with the rest. Every change fades in, and switching devices never makes the sound suddenly louder. **Hear the original** plays the untouched song at the same loudness.

**Live.** Spectrum, spectrogram or waterfall, stereo picture, loudness (LUFS), true peak and dynamics. [How it measures](DSP.md).

![The steps from the stream to the headphones, light](images/signal-path-light.jpg)

**Signal path.** Every step from the file to your ears with its delay, whether Spotify's output is bit-exact, matching your Mac's output to the music's sample rate, a choice between the shortest and the steadiest delay, a silent measurement of distortion, and whether every part works.

**Equalizer.** Up to 12 bands you drag, or 31 fixed ones. Corrections for your headphones from [AutoEq](https://github.com/jaakkopasanen/AutoEq)'s measurements, room correction from a WAV file, crossfeed, speakers in a room, presets, and settings for each output device.

**Dynamics.** Compressor, limiter, four-band compressor, dynamic equalizer, and delay, level and mono for the channels.

**Effects.** Speed and pitch, slowed + reverb, tape, stereo width, separate tone for the middle and the sides, spectral freeze. **Take the song apart** separates the voice with macOS's own neural model, and splits the rest into drums, bass and instruments by their shape, so those leak into each other a little. **Remember this sound** brings settings back for a song or an artist.

## Mix

**Decks.** Switch the mixer on, load a song on the other deck and press **Mix in**. Signal loops the last beats of the playing song, starts the next one silently, lines up the beats and fades over: as a blend, echo out, filter sweep, reverb wash or a cut on the bar. **Spotify plays one song at a time**, so two full songs never run together, and decks 3 and 4 hold loops. Each deck has loops, eight cue pads, EQ, a filter, four effects on the beat, an XY pad and a beat grid you can correct. **Rehearse** plays the change-over and brings you back. **Automix** goes on by itself, away from singing where the lyrics are timed. **Headphones** sends the next song to a second output. **Controllers** connects MIDI controllers, with lights and motor faders. Names like *Chorus* and *Drop* are estimates from loudness.

**Set planner.** Choose a source and what matters, then **Make the set**. Hover a percentage to see why two songs fit. Drag, or Alt + arrow keys, to reorder. Draw the energy you want, and see keys on a wheel.

![A workspace with the player, lyrics and a spectrum, dark](images/workspace-dark.jpg)

**Workspace.** A board of panels you choose, move and resize. **Pop out** puts one in its own window that stays on top, **Own window** does that with the whole board, and **Share…** hands the layout to someone else. The three buttons at the top right switch between boards for listening, sound and mixing. [Plugins](PLUGINS.md) can add panels.

## Music

**Discover.** Ask in plain words: *20 sad slow songs from 2019 I played at night*. Fixed rules on your Mac read the sentence and show what they understood. Below: songs you are likely to come back to, forgotten favorites, deep cuts, small artists, and ways out of your comfort zone. Every list can be played, queued or saved as a new playlist.

**Songs.** Press **Start** to read Spotify's analyses of your songs, about 0.1 MB each; Spotify has none for some. Then: songs that sound like the playing one, or like one part of it; dynamic range, loudness and punch for songs, artists and albums; different masters of one song; how an album flows; and samples and covers according to MusicBrainz. **Recognize instruments** uses macOS's own sound classifier while music plays. Expect families, not certainty.

**Genres and Genre map.** A table of all genres, milestones from Bronze (10%) to Completionist (100%), paths between genres, blind spots and more. The map shows over 6,000 genres with eight kinds of glow. You add the genre data yourself ([how](INSTALL.md#5-the-genre-map-optional)).

**Connections.** Your artists and genres as a network, galaxy, landscape, river, calendar, world map or timeline. Click a dot for its role; **Path from here** finds the strongest chain to another.

## You

**Overview.** Totals, your most played artists, songs, genres and albums, a heatmap that zooms from all years to five-minute steps, and 28 statistics. Periods from today to lifetime, single years, or any dates, and a comparison between two. Hover a number for its meaning, formula and range; *est* marks an estimate. Export as a web page, CSV or JSON.

**Habits.** What you play at night, on weekends or in winter more than at other times. Songs you leave early, how long songs take to stick, how your taste moved between two dates, and the parts of songs you go back to.

**Memory.** Pick a day, month, year or range and see what it was like. **Play it again** queues the original plays in order, your top songs, or a mix. Eras are found automatically; rename them and add notes and pictures.

## Setup

**Library check.** Likely duplicates, confirmed by their recording code, forgotten and unavailable songs, similar playlists, and a history of your playlists. The only two actions that change your account show the full list, ask, and can be undone.

**Listening data.** Import, progress, what is known and what is missing, backup and restore.

**System.** What Signal costs in power, processor and memory. Battery care, which also rests Spotify's looping cover videos while you use another app, background jobs, a player in the menu bar, and what you play on Discord (with your own application ID). **Fits this Spotify** checks what Signal needs in the running app. **Settings copies** goes back to earlier settings, and after three starts that got nowhere Signal opens in safe mode.

**Tour.** Two minutes through the real pages, at the foot of the sidebar.

**Customize.** Eleven color schemes, each light, dark or true black, that fill the whole window or stay calm; [schemes of your own](CONFIGURATION.md#color-schemes-of-your-own); glass or solid panels, larger text, the library column, hidden parts of Spotify, your own keys, and plugins.

## In Spotify itself

**Lyrics.** Click the microphone in the player bar. Each word fills with color as it is due; click a line to jump there. **−** and **+** shift the timing for one song. Spotify usually sends the time of each line only, so the words inside a line are estimated. The sidebar has a smaller version.

**Slower songs.** Click **1.0×** beside the play controls; double-click for normal speed. Songs can't be sped up, because Spotify only delivers them at normal speed. [How it works](DSP.md#slower-songs).

**Waveform.** The progress bar is the song's loudness over time. The chip next to the volume shows the real quality, and a dot shows whether something is changing the sound.

**Settings and profile.** Spotify's own pages, in the same look as Signal's.

**Artwork.** The cover, a record, the lyrics, or a ring or waves that move with the sound, on the whole screen or in their own window: Cmd + J, *Artwork*.

## Keys

| Key | Does |
|---|---|
| Cmd + J | Search everything, open pages, run commands |
| I | Signal path of the playing song |
| [ ] \ | Loop start, end, clear |
| , . | Back or forward 5 seconds |
| Z | Hide the sidebars |
| ? | List of all shortcuts |
| ↑ ↓ in the sidebar | Previous or next page |
| Option + ↑ ↓ | Page above or below, from anywhere |
| Esc | Close the lyrics page, a full-screen panel, the tour or a menu |

On **Decks**, unless you choose your own under **Controllers > Assign keys and controls**:

| Key | Does |
|---|---|
| M | Mix in, or stop the mix |
| L | Loop 4 beats, or let go |
| - and = | Halve or double the loop |
| 1 to 8 | Cues of the playing deck; with Shift, of the next one |
| Q, P | Bass of deck 1 or 2 off and on |
| R | Rescue: ends loops and mixes and clears every effect |
| F | Full screen |
