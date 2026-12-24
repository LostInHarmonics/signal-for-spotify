# Architecture

```mermaid
flowchart LR
  subgraph Spotify["Spotify (one web page)"]
    ext["signal-core.js<br/>service: state, worker link,<br/>Spotify access, diagnostics"]
    tab["You, Music and Setup pages<br/>src/app"]
    en["Genre map<br/>everynoise-tab"]
    lab["Sound pages + signal-lab.js<br/>lab-tab"]
    dj["Decks<br/>src/dj"]
    space["Workspace<br/>src/space"]
    theme["signal.js, -space, -layout, -colors, -lyrics, -speed"]
    worker["Worker<br/>src/worker + src/core"]
    db[("IndexedDB<br/>signal-intelligence")]
    tab --> ext --> worker --> db
    en --> ext
    theme --> ext
    dj --> ext
    dj --> lab
    space --> ext
    space --> lab
    theme --> lab
    en -. genre lists, read only .-> worker
  end
  worker -- "public profile" --> fm["api.stats.fm"]
  files["History files"] --> worker
  lab <-- "ws 127.0.0.1:47613 + key" --> helper["Signal Audio<br/>(Swift, menu bar)"]
  helper <-- "audio tap" --> mac["macOS audio"]
  mcp["tools/mcp"] <-- "ws 127.0.0.1:47614 + key" --> helper
  client["Any MCP client"] <-- stdio --> mcp
```

## Layers

| Folder | Role | Rule |
|---|---|---|
| `src/core` | Statistics, history, importers, jobs, graph, harmony, library, diagnostics | Pure: no DOM, no Spotify. Everything it needs is passed in |
| `src/worker` | `api.mjs` answers named requests with plain data; `main.mjs` is the message loop | The only place that opens the database |
| `src/ext` | Always-loaded service (`window.__sig`): shared state, worker link, all Spotify access | Anything that changes the account is marked and only called from a click |
| `src/app` | Pages, panels, charts, WebGL views | No calculations beyond display |
| `src/ext/recover.mjs`, `needs.mjs` | Copies of the settings and safe mode; what Signal needs of the running Spotify | The tests in `needs.mjs` only look, they never change anything |
| `src/space` | The Workspace board and its panels | A hidden panel is stopped, not just covered |
| `spotify-signal/signal-space.js` | The sidebar all pages share, opening pages, the floating window, artwork mode, plugins, workspace layouts | Every page asks it for its place: `__space.nav`, `open`, `at` |
| `src/dj` | The decks. `engine.mjs` runs them and stays when you leave the page, `midi.mjs` reads and answers controllers, `main.mjs` draws | Timing comes from Signal Audio's messages, so it holds when the window is covered. The arithmetic is in `src/core/mix.mjs` |

## Data

- **Plays**: parallel typed arrays (end time, length, song, sources, flags), sorted by time, one record per UTC month. Saving a new play rewrites one month.
- **Songs, artists, albums**: rows with permanent small numbers, stored in blocks of 1,000. Ids from Spotify and stats.fm point to the same row.
- **Provenance**: every play carries a bit per source. Two reports of a song are one play if their time spans overlap by at least half of the shorter; times come from the better source. Exact repeats within a source are dropped and counted.
- **Unknown is not zero**: a missing length sets a flag and is left out of minutes; missing names, popularity and genres stay `null`.
- **Migrations**: numbered steps. Old rows are copied to `backup` first; writes and the new version number are saved together, so a failure changes nothing.
- **Jobs**: each step's results and position are saved in one write. Interrupted jobs are found at the next start and can resume.
- **Caches**: 24 results, keyed by data revision. New data clears them.
- **Extras**: details that nothing reads while running (labels, follower counts, tags) are stored in blocks named `extra:` and never loaded.

## Staying quiet

The rule: nothing runs on a clock if something can announce the change.

| Part | Works when | Otherwise |
|---|---|---|
| Worker | A visible page needs it, or a job runs | Closes 45 seconds after the last request. After a quiet minute on an open page it drops cached answers and lookup tables, and keeps the history |
| Daily top-up | A day has passed since the last one | The time is kept in local storage, so checking doesn't start the worker |
| Waveform | The song reaches the next bar | Draws only that bar. Nothing while the window is hidden |
| Quality chip | A song starts, the window gets focus, the device changes, or every 30 seconds while visible | Writes only when its text changes. It sits inside an element that is watched, so an unneeded write would trigger itself |
| Play counts on pages | Rows appear | - |
| Decks | Something moves on screen | Draws nothing while paused, hidden or on another page. A running mix goes on |
| Sound pages | A reading arrives. Each page says how often it needs one: 25 a second for Live, 2 for Signal path | Only text and switches that changed are written |
| Battery care | The battery, Low Power Mode, heat, or Spotify's window losing the focus for 30 seconds | Graphs move and sound is measured half or a quarter as often. The music itself is never changed |
| Song analysis | You started it under Songs | Three songs at a time, pausing when Spotify asks |
| Sound helper | A song plays, and any processing, slower playback, the mixer or instrument recognition is on, or a sound page is open | See Resting in `docs/DSP.md` |
| Constellation (patched) | Something moves. While you pan or zoom, the last picture slides along and everything is drawn afresh about 16 times a second | Sleeps, and wakes at once on the pointer, a data change or an animated zoom. See `constellation-fix/loop.js` |
| Constellation's covers | An item is drawn wide enough to show one (12 points) | Not looked up or downloaded. See `constellation-fix/covers.js` |

**Pictures on a canvas.** Drawing an `<img>` keeps its full-size decoded copy in the browser's image cache (up to about 500 MB) and another in the graphics process, long after the element is gone. For many small pictures, decode with `createImageBitmap` and `resizeWidth`, put them on a shared sheet, and close the bitmap. Fill sheets between drawings: a canvas that is written to while something still reads from it gets copied whole. Avoid `save()` and `restore()` for every item; the leftover state ran to hundreds of MB.

**What makes a page expensive in Spotify.** Three things cost far more than any drawing. They are easy to bring back by accident:

1. **Style rules that look at inline styles**, such as `[style*="color"]`, above all inside `:has()`. With one of them, every small style change anywhere makes the browser recheck the whole window. `signal-colors.js` marks those boxes with `data-sig` instead, when a page changes.
2. **Changing things inside Spotify's scroll area.** Its scrollbar measures the page again after every change. Signal's pages sit beside it: see `lift` in `src/app/ui.mjs`.
3. **Asking for sizes while drawing** (`clientWidth`, `currentCSSZoom`), and replacing text that is the same. Use a `ResizeObserver` and `write()`.

Measured on an M5 Max with a song playing and Spotify in front, for Spotify's page and its graphics process together:

| Page | Before these three | Now |
|---|---|---|
| Effects | 976 mW | 43 mW |
| Decks | 3,405 mW | 305 mW |

While nothing plays, none of Signal's code runs at all.

Colors are remembered until `signal:colors` or `signal:tint` is sent. Anything that changes a `--spice-` color must send one of them.

## Startup repair

Spicetify 2.46 can fail to finish scanning Spotify 1.3.14 and then never sends the signal custom tabs wait for. `signal.js` notices, supplies the missing React piece, and sends the signal. See `docs/TROUBLESHOOTING.md`.
