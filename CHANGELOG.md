# Changes

## 2.3.0-beta.6

- Slowed songs no longer repeat a few seconds every so often. To slow a song, Signal has to move Spotify back now and then, and Spotify can take more than two seconds to get there. Signal only allowed for 1.5, then carried on in the wrong place. It now finds the place by the music itself, however long that takes
- A late answer from Spotify to one of these moves no longer counts as you moving in the song

Run `./install.sh` again to get this. The fix is in Signal Audio.

## 2.3.0-beta.5

This version changes how Signal looks. The features are the same.

- Surfaces are flat and each scheme has one frame color. The glow and the see-through panels are gone, and so is the choice between glass and solid
- Sections are separated by space and headings instead of boxes
- Statistics are plain rows, with the name on the left and the value on the right
- Bars for genres and song parts use one color. The cue points and deck waveforms keep theirs, because there the color means something
- Volume, EQ and effect sliders look like the faders on a mixer
- The sidebar uses words, and icons only when it is folded
- Dynamics shows the controls of a section once you switch it on
- Many explanations are gone or shorter, and errors are in plain words
- Narrow lists drop their bars, so the numbers no longer get cut off
- New installations start in dark. Yours keeps the colors you chose

If you resized panels on a page, they keep that size. **Reset layout** gives you the new arrangement.

## 2.3.0-beta.4

New:

- The Fingerprint page works for everyone. It is calculated from your own history, can be refreshed, and keeps the last twelve
- On Macs with 8 GB of memory, Signal rests Spotify's looping cover videos and closes its statistics engine sooner
- New screenshots and video, taken in Spotify

Fixed:

- The small lyrics in the Now Playing panel made Spotify measure the whole window for every word
- Songs could say "Spotify has no analysis of this song" when two panels asked for it at the same moment
- Labels on the Live page ran into each other in narrow windows
- The spectrogram emptied itself whenever the text below it got longer

Faster:

- Statistics for very long histories. With a million plays, a year takes about a third of the time it did, and lifetime about three quarters

## 2.3.0-beta.3

**Fixed**

- **Full screen for a panel** could cover everything with no way out. It now fills Spotify's window on a solid background, and always has **Close** and Esc
- The panel menus are no longer cut off at the edge of the page, and entries that would do nothing are greyed out
- Rearranging panels on **Songs** could break that page
- *Listen*, *Studio* and *Mix* had ended up on the same page. Each now keeps its own
- A small leak each time a chart was closed

**New**

- **Decks answer sooner.** Sound is handled in portions of about 5 ms while you mix, instead of about 43, and steps back by itself if the Mac can't keep up. **Signal path > Delay** sets it by hand
- **Tour**, at the foot of the sidebar: two minutes through the real pages
- **Keyboard everywhere.** Press **?** for the list
- **Safe mode** after three starts in a row that got nowhere, and **System > Settings copies** to go back to earlier settings
- **System > Fits this Spotify** looks up everything Signal needs in the running app, and tells you if something is gone after a Spotify update
- **Workspace: Share…** gives a layout as text or a file, and **Own window** puts the whole board in a window for another screen
- Two artwork looks that move with the sound: *Ring* and *Waves*
- Spotify's settings and profile pages share Signal's look
- Signal Audio can be signed with a certificate of your own, so macOS doesn't take every update for a new app ([how](docs/CONFIGURATION.md#signal-audio))

**Checked more strictly**

- Every sound stage is compared with stored results at three sample rates, 711 checks in all
- Statistics that can be worked out in two ways are, and have to agree
- Contrast is measured on the drawn pages, not only by calculation

## 2.3.0-beta.2

- **Sound and mixing come first**: in the sidebar, in the guides, and the first time you open Signal. The tutorial has a first evening for audiophiles
- **System adds up.** The headline was an average of 30 seconds while the rows showed the last two. Now every row and the total cover the same time, and there is a *Together* row
- **Signal Audio builds on macOS 15 again.** One line was too much for the older Swift compiler there, so installing the sound app stopped with an error
- Spotify's graphics process has its own row. It was counted under "other parts"
- The memory of the page's scripts is no longer shown as if it were all of the page's memory

## 2.3.0-beta.1

- **Colors that fill the window.** Schemes are stronger in light, dark and black, and cards stand clearly apart from the page. **Customize > Fill the background with color** switches it off
- **Easier to read.** Small text is larger and has at least 6 to 1 contrast on every surface, main text at least 9 to 1. This is checked by calculation for every scheme
- **Color schemes of your own** in a file that Git ignores
- **A [tutorial](docs/TUTORIAL.md) for everything**
- **Lighter again.** The graphics chip now moves the decks' waveforms by itself, the sound stages need a third less work for the same sound, and Spotify's looping cover videos rest while you use another app or run on battery. They took more power than the rest of the window
- Library check and Songs work without a listening history
- The small panel behind the quality chip has a name of its own, and leads to the Signal path page
- Loops on slowed songs show the right place

## 2.2.0-beta.1

**One Signal instead of five tabs**

- All pages share one sidebar: You, Music, Sound, Mix and Setup. Pages that did the same thing were merged, and every page has one plain name
- One button above the library instead of five. **Customize** can split them again
- Calmer pages: controls on the title's line, settings of the decks in menus, the same switches and buttons everywhere, and diagnostics folded away
- Spotify's own Home page keeps Spotify's layout

**New**

- **Workspace**: a board of panels you choose, move, resize and pop out into a window that stays on top. Boards for listening, sound and mixing
- **Dynamics**: compressor, limiter, four bands, dynamic equalizer, channel delay and level, mono check
- **Signal path**: every step with its delay, a check whether Spotify's output is bit-exact, matching the output's sample rate, and a silent measurement of distortion
- **Habits**: what belongs to a time of day, weekend or season, songs you leave early, how long songs take to stick, and how your taste moved
- **Ask your library** in plain words, songs you are likely to come back to, parts of songs, chords, samples and covers, and how an album flows
- **Decks**: loops on decks 3 and 4, effects on the beat, slip, rescue, rehearsal, mixes that avoid singing, listening ahead on headphones, MIDI clock, controller profiles, set history
- Speakers in a room, spectral freeze, and voices that stay natural when the pitch changes
- Artwork mode, a menu bar player, what you play on Discord, your own keys, and [plugins](docs/PLUGINS.md)
- **System**: what Signal costs, battery care, and background jobs you can switch off

**Lighter**

- The Effects page needs about a twentieth of the power it did, and the decks about a tenth. Nothing of Signal runs while the music is paused
- Graphs slow down on battery, in Low Power Mode, when the Mac is hot, and while you use another app
- Pages no longer leave parts of themselves in memory

**Fixed**

- Rehearsing returns to the playlist it came from, not just the song
- The Overview's lists were squeezed in medium-sized windows
- The installer asks you to pause first instead of cutting the music off

## 2.1.0-beta.1

- **DJ tab**: two decks, loops, eight cue pads, effects, XY pads, five mix styles, key matching, beat grid correction, Automix, set history, your own keys, and MIDI controllers with lights and motor faders
- **Slower songs**: a speed button beside the play controls, with or without the original pitch
- **Studio** in Lab: slowed + reverb, stems, tape, stereo width, middle and side EQ, 31 bands, room correction, comparison at equal loudness, settings remembered per song and artist
- **Headphone corrections** from AutoEq, by name
- **Acoustics** in Music DNA: songs that sound alike, dynamic range, loudness, rhythm, different masters of one song, and instruments heard while playing
- **When you listen**: heatmaps from all years to five-minute steps
- DJ sets also match timbre and rhythm
- **New look**: glass or solid panels, true black, larger text, and pages that fold at any window or text size. Nothing on Signal's own pages is smaller than 12 px
- Signal Audio is replaced in one step when updating, so macOS no longer logs a refused start
- Pictures and video can be made without Chrome

- **Anyone may now install and use Signal**, under the Signal Personal Use License. Redistributing it, selling it or claiming it as your own still isn't allowed

## 2.0.0-beta.2

- **Installing undoes itself.** If a step fails or is interrupted, Spicetify's settings, Signal's files, Signal Audio and Spotify go back to how they were. `./install.sh --undo` does the same after a power cut
- **Uninstalling checks what is Signal's.** Other people's `lab`, `dna`, `everynoise` or `Signal` stay, edited files are moved aside, and the installer refuses to overwrite them
- **Pitch says when it can't work.** Every step of starting macOS's pitch unit is checked. A failure is shown next to the slider, in the signal path and on the new page
- **New Status page in Lab**: parts, sample rates and processing, with a report to copy
- **Compatibility check** that looks inside any Spotify version, and an install test on clean Macs
- The Constellation comparison test runs from any folder and explains the file it needs. Lab's click-through test works again
- Pictures and a video, made from invented data

## 2.0.0-beta.1

First release prepared for the public.

- Music DNA: statistics, memory, eras, explorer, genres, discovery, DJ tools and library checks
- Lab: live graphs, loudness by published standards, EQ, crossfeed, pitch and device profiles
- Lyrics that follow the words, on a page and in the sidebar
- Eleven color schemes in light and dark, and a customizable layout
- Signal Audio rests while nothing plays, works at every sample rate, and restarts after a crash
- One installer that checks your Mac first, and an uninstaller
