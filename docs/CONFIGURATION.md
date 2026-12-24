# Settings

Almost everything is set inside Spotify.

| Where | What | Default |
|---|---|---|
| **Customize** (sliders icon) | Color scheme, light, dark or black, glass or solid panels, text size in Signal's pages, spacing, where the tabs sit, library rows, hidden parts of Spotify | Sunset, light |
| **Lyrics page** | Follow words or lines, text size, timing for each song | Words |
| **Lab > EQ & pitch** | Bands, presets, automatic preamp, crossfeed, pitch, a profile for each device | Off |
| **Lab > Studio** | Reverb, stems, tape, stereo, 31 bands, room correction, what is remembered per song and artist | Off |
| **DJ tab** | Mix style and length, sync, effects timing, your own keys or controller | Mixer off |
| **Acoustics > This song** | Recognize instruments | Off |
| **Lab > Sound > Settings** | Detail, window, smoothing, averaging, how long peaks stay | 8,192, Hann, none |
| **Musical DNA**, top bar | Period, comparison, how shared songs and overlapping genres are counted | Lifetime, split equally |
| Any Music DNA panel, ⋯ | Order, size, hidden, full screen. **Reset layout** undoes it | |
| **Music DNA > Data** | stats.fm profile, daily update, backup and restore | |
| **Console > Switches** | Safe mode, compact layout, reduced motion, diagnostics for local tools | Off |

## Files

| File | What | In Git |
|---|---|---|
| `lab-tab/statsfm-user` | Your public stats.fm name. `lab-tab/statsfm-user.example` shows the format | Never |
| `lab-tab/fingerprint.json` | An optional personal report for the Lab's last page | Never |
| `~/.config/spicetify/config-xpui.ini` | Spicetify's config. [Example](../examples/config-xpui.example.ini) | Not part of the project |
| `~/Library/Application Support/Signal Audio/key` | The private key between Spotify and Signal Audio, made at installation | Never |

Settings live in Spotify's `localStorage` under `signal:`, `lab:`, `sig2:`, `lyrics:`, `dj:` and `everynoise:`. History, eras and notes are in the IndexedDB database `signal-intelligence`.

## Signal Audio

It starts at login, and macOS restarts it after a crash. `zsh audio-helper/keepalive.sh off` makes it a plain login item instead. Quit it from its waveform icon in the menu bar.

## Diagnostics for local tools (optional)

1. Switch on **Let local tools read diagnostics** in the Console.
2. Add this server to any program that speaks the Model Context Protocol (MCP). It runs on your Mac:

```bash
node tools/mcp/server.mjs
```

It has five read-only tools: `signal_snapshot`, `signal_refresh`, `signal_snapshots`, `signal_problems` and `signal_compare`.
