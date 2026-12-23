# Changes

## Unreleased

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
