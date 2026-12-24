# Features

**Look and layout.** Eleven color schemes, each light, dark or true black (for OLED screens). Panels are glass, lit by the album's colors, or solid. **Customize** also has larger text for Signal's own pages, moves the tab icons, trims the library, and hides parts of Home, the sidebar and the player bar. Pages rearrange themselves when the window is small or the text is large.

**Slower songs.** Click **1.0×** beside the play controls. Double-click goes back to normal. With **Keep the pitch** off, songs get deeper as they slow down, like a record. Songs can't be sped up, because Spotify only delivers them at normal speed; podcasts use Spotify's own control. [How it works](DSP.md#slower-songs).

**DJ tab.** Turn the mixer on, load a song on the other deck and press **Mix in**. Signal loops the last beats of the playing song, starts the next one silently, lines up the beats and fades over: as a blend, echo out, filter sweep, reverb wash or a cut on the bar. **Spotify plays one song at a time**, so two full songs never run together. Each deck has loops, eight cue pads, EQ, a filter, four effects, an XY pad and a beat grid you can correct. **Automix** goes on by itself. Names like *Chorus* and *Drop* are estimates from loudness. **Controls** lets you choose keys or connect a MIDI controller, and sends its lights and motor faders back.

**Studio** (Lab). Slowed + reverb with full control of the room, reverse reverb, tape, wow and flutter, stereo width, separate EQ for the middle and the sides, 31 bands, and room correction from a WAV file. **Take the song apart** separates the voice with macOS's own neural model, and splits the rest into drums, bass and instruments by their shape, so those leak into each other a little. **Remember this sound** brings settings back for a song or an artist. **Original** plays the untouched song at the same loudness.

**Lyrics.** Click the microphone in the player bar. Each word fills with color as it is due; click a line to jump there, or scroll ahead and it returns by itself. **−** and **+** shift the timing for one song. Spotify usually sends the time of each line only, so the words inside a line are estimated and moved to nearby sounds. The sidebar has a smaller version. Songs without lyrics show their plays, tempo and key there instead.

**Waveform.** The progress bar is the song's loudness over time. The chip next to the volume shows the real quality, and a dot shows whether something is changing the sound.

**Musical DNA.** Periods from today to lifetime, single years, or any dates. Hover a number for its meaning, formula and range. *est* marks an estimate. Compare two periods, see how the method changes the result, export HTML, CSV or JSON.

**When you listen** (Musical DNA). A heatmap that zooms from all years to a year, month, week, or a day in five-minute steps.

**Acoustics.** Press **Start** to read Spotify's analyses of your songs; about 0.1 MB each, and Spotify has none for some. Then: songs that sound like the playing one, by timbre, rhythm, notes and dynamics; rankings of dynamic range, loudness and punch for songs, artists and albums; different masters of one song; and loudness through the years. It compares masters but doesn't judge them. **Recognize instruments** uses macOS's own sound classifier while music plays. Expect families, not certainty: related instruments get mixed up.

**Memory.** Pick a day, month, year or range. **Play it again** queues the original plays in order, your top songs, or a mix. Eras are found automatically; rename them and add notes and pictures.

**Explorer.** Click a node for its role in the network. **Path from here** finds the strongest chain to another. **Adjust** changes size, strength and a "known by" date. Kept views reopen exactly as they were. **Places** needs a one-time lookup at MusicBrainz, which it asks about first.

**Genres.** A sortable table of all genres, milestones from Bronze (10%) to Completionist (100%), the pathfinder, black hole, roulette, blind spots, iceberg and archaeology. The **Every Noise** tab shows the same on the map with eight kinds of glow.

**Discover.** Every list can be played, queued or saved as a new playlist.

**DJ** (Music DNA). Plans sets; the DJ tab plays them. Choose a source and what matters, then **Make the set**. Hover a percentage to see why two songs fit. Drag, or Alt + arrow keys, to reorder. Tempo, key and energy are Spotify's own measurements. Songs analysed under Acoustics are also matched by timbre and rhythm.

**Library.** **Read my library** first. Likely duplicates can be confirmed with their ISRC. The only two actions that change your account (adding to and removing from Liked Songs) show the full list, ask, and can be undone.

**Headphone corrections** (Lab > EQ & pitch). Search [AutoEq](https://github.com/jaakkopasanen/AutoEq)'s measurements by name and use one as an EQ.

**Lab.** Live graphs and sound processing through Signal Audio, a small menu bar app. Every change fades in, and switching devices never makes the sound suddenly louder. [How it measures](DSP.md). The **Status** page shows whether each part of macOS's sound system could be started, with the error number if not, the sample rates in use, and what is being done to the sound right now. It never shows a part as working unless Signal Audio reported it.

| Key | Does |
|---|---|
| Cmd + J | Search everything, open pages, run commands |
| I | Signal path |
| [ ] \ | Loop start, end, clear |
| , . | Back or forward 5 seconds |
| Z | Hide the sidebars |
| Esc | Close the lyrics page |

In the DJ tab, unless you choose your own under **Controls**:

| Key | Does |
|---|---|
| M | Mix in, or stop the mix |
| L | Loop 4 beats, or let go |
| - and = | Halve or double the loop |
| 1 to 8 | Cues of the playing deck; with Shift, of the next one |
| Q, P | Bass of deck 1 or 2 off and on |
| F | Full screen |
