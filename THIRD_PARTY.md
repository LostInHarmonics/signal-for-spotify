# Original work and third-party work

## Original to this project

All code in `src/`, `lab-tab/`, `spotify-signal/`, `everynoise-tab/`, `audio-helper/`, `tools/` and `test/`, plus `install.sh` and `uninstall.sh`. It belongs to its author; see [LICENSE](LICENSE). There are **no installed dependencies**: only the standard libraries of Node.js, Python, Swift and zsh.

`constellation-fix/` is original code that works on someone else's app; see below.

## Contains or adapts other people's work

| What | By | How it is used here | License |
|---|---|---|---|
| [Constellation](https://github.com/Prog-Jacob/spicetify-apps) | Ahmed Abdelaziz | `constellation-fix/patch_constellation.py` changes **your own installed copy**. It contains short pieces of that app's built code to find the right places. The app is not included | [MIT](licenses/Constellation-MIT.txt) |
| [force-graph](https://github.com/vasturiano/force-graph) | Vasco Asturiano | Part of Constellation; some of those pieces come from it | [MIT](licenses/force-graph-MIT.txt) |
| [d3-force](https://github.com/d3/d3-force) | Mike Bostock | `constellation-fix/physics.js` follows its forces and formulas, rewritten to run in the background | [ISC](licenses/d3-force-ISC.txt) |
| mulberry32 | Tommy Ettinger | Seeded random numbers in tests and sampling | Public domain |
| Karate club network | W. Zachary (1977), values from NetworkX | Expected results in a test | Published data |

## Used, but not included

| What | By | How it is used | Terms |
|---|---|---|---|
| [Spicetify](https://github.com/spicetify/cli) | Spicetify contributors | Loads the mods into Spotify | LGPL-2.1 |
| Spotify desktop app | Spotify AB | The host app. Signal uses undocumented parts of it | Spotify's terms of use, which don't allow changing the app |
| [Every Noise at Once](https://everynoise.com) | Glenn McDonald | Genre names, map positions, colors and playlists. You save the pages yourself and the tab is built on your Mac | No license stated. **Don't publish the data or a built tab without permission** |
| [stats.fm](https://stats.fm) | stats.fm | Public profile data, through a web API that isn't officially documented | stats.fm's terms |
| [MusicBrainz](https://musicbrainz.org) | MetaBrainz Foundation | Artist countries, only when you ask for them | Core data CC0 |
| [AutoEq](https://github.com/jaakkopasanen/AutoEq) | Jaakko Pasanen, with measurements by oratory1990, crinacle, Rtings and others | Headphone corrections, read from its public list when you search. None are included | MIT |
| macOS sound models | Apple | Voice isolation and sound classification are parts of macOS. Signal asks macOS for them and includes none | macOS license |
| Lyrics | Spotify's lyrics providers | Shown from Spotify's own service, never stored or included | Copyright of their owners |

Signal also gets along with [Marketplace](https://github.com/spicetify/marketplace) (Spicetify contributors, MIT), [Data Porter](https://github.com/Prog-Jacob/spicetify-apps) (Ahmed Abdelaziz, MIT) and [Your Library](https://github.com/harbassan/spicetify-apps) (harbassan, no license stated). None of them is included or required.

## Methods and standards

- **Loudness:** ITU-R BS.1770-5, EBU Tech 3341 and 3342
- **Filters:** Audio EQ Cookbook by Robert Bristow-Johnson
- **EQ files:** the text format of [AutoEq](https://github.com/jaakkopasanen/AutoEq) and Equalizer APO. No profiles are included
- **Statistics and graphs:** Shannon; Hurlbert 1971; Leinster and Cobbold 2012; Brandes 2001; Blondel et al. 2008; Barnes and Hut 1986; Wilson 1927

## Names

Spotify is a trademark of Spotify AB. Other names belong to their owners and are used only to say what Signal works with.
