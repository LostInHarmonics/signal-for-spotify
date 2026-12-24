# Settings

Almost everything is set inside Spotify, on Signal's own pages.

| Where | What | Default |
|---|---|---|
| **Customize**, at the bottom of the sidebar | Color scheme; light, dark or black; glass or solid panels; whether color fills the background; text size in Signal's pages; spacing; one button or several for Signal; library rows; hidden parts of Spotify; keys; plugins | Sunset, light |
| **Lyrics page** | Follow words or lines, text size, timing for each song | Words |
| **Equalizer** | Bands, 31 bands, presets, automatic preamp, headphone and room corrections, crossfeed, a profile for each device | Off |
| **Effects** | Speed, pitch, reverb, stems, tape, stereo, what is remembered per song and artist | Off |
| **Dynamics** | Compressor, limiter, four bands, dynamic equalizer, channels | Off |
| **Signal path** | Matching the output to the music's sample rate | Off |
| **Live > Settings** | Detail, window, smoothing, averaging, how long peaks stay | 8,192, Hann, none |
| **Decks**, menus at the top | Mix style and length, sync, effects timing, headphones, your own keys or controller | Mixer off |
| **Songs > This song** | Recognize instruments | Off |
| **Overview**, top line | Period, comparison, how shared songs and overlapping genres are counted | Lifetime, split equally |
| Any panel, **⋯** | Order, size, hidden, full screen, own window. **Reset layout** undoes it | |
| **Listening data** | stats.fm profile, daily update, backup and restore | |
| **System** | Battery care, background jobs, menu bar player, Discord | Automatic |
| **System > Details for troubleshooting** | Safe mode, compact layout, reduced motion, diagnostics for local tools | Off |

## Files

| File | What | In Git |
|---|---|---|
| `lab-tab/statsfm-user` | Your public stats.fm name. `lab-tab/statsfm-user.example` shows the format | Never |
| `lab-tab/fingerprint.json` | An optional personal report. With it, the sidebar has a Fingerprint page | Never |
| `~/.config/spicetify/config-xpui.ini` | Spicetify's config. [Example](../examples/config-xpui.example.ini) | Not part of the project |
| `~/Library/Application Support/Signal Audio/key` | The private key between Spotify and Signal Audio, made at installation | Never |

Settings live in Spotify's `localStorage` under `signal:`, `lab:`, `sig2:`, `lyrics:`, `dj:` and `everynoise:`. History, eras and notes are in the IndexedDB database `signal-intelligence`.

## Color schemes of your own

Make a file called `schemes.local.js` in the folder `spotify-signal`. Git ignores it, so it stays yours. Three colors are enough; Signal works out the rest and makes sure text stays readable:

```js
({
  replaces: [],                      // names of built-in schemes to leave out, for example ['pink']
  schemes: {
    harbor: {
      name: 'Harbor at night',       // what Customize shows
      group: 'Mine',                 // schemes with the same group are listed together
      coat: '#3f6f9c',               // the main color: backgrounds
      eyes: '#e08a2f',               // the accent: buttons and highlights
      stripes: ['#14304d', '#3f6f9c', '#f2b35e'],   // the waveform, and the light behind the panels
    },
  },
})
```

Check it, then install:

```bash
node spotify-signal/colors.mjs && ./install.sh
```

The check prints `All readable`, or the weakest contrast of each version that needs other colors.

## Signal Audio

It starts at login, and macOS restarts it after a crash. `zsh audio-helper/keepalive.sh off` makes it a plain login item instead. Quit it from its waveform icon in the menu bar.

**Fewer permission prompts (optional).** macOS remembers the permission to capture audio by the app's signature. Without a certificate that is this exact build, so an update can ask again. If you have a code signing certificate in your keychain, put its name in a file, and install again:

```bash
echo "Name of my certificate" > audio-helper/signing-name.local && zsh audio-helper/install.sh
```

You can make one in Keychain Access: **Certificate Assistant > Create a Certificate…**, type *Code Signing*. Anything that can use that certificate can pass itself off as Signal Audio, so make one only for this. Git ignores the file.

## Showing what you play on Discord (optional)

Discord only shows this for an application of your own, which is free:

1. Open [discord.com/developers](https://discord.com/developers/applications), choose **New Application** and give it the name you want people to see, for example *Spotify*.
2. Copy its **Application ID**.
3. In Spotify, open **System > Menu bar and Discord**, paste the ID and switch on **Show what I play on Discord**. Discord's desktop app must be open.

## Diagnostics for local tools (optional)

1. Switch on **Let developer tools on this Mac read diagnostics** under **System > Details for troubleshooting**.
2. Add this server to any program that speaks the Model Context Protocol (MCP). It runs on your Mac:

```bash
node tools/mcp/server.mjs
```

It has five read-only tools: `signal_snapshot`, `signal_refresh`, `signal_snapshots`, `signal_problems` and `signal_compare`.
