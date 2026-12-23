# Installing

## 1. What you need

1. macOS 14.4 or later on a Mac with Apple silicon. Without Signal Audio, older versions may work.
2. The [Spotify desktop app](https://www.spotify.com/download) from Spotify's site. Open it, sign in, play something for a minute, and quit it.
3. [Spicetify](https://spicetify.app/docs/getting-started). Check that `spicetify -v` prints a version.
4. [Node.js](https://nodejs.org) 22 or later.
5. Apple's command line tools: `xcode-select --install`

Read [compatibility](COMPATIBILITY.md) if your Spotify isn't version 1.3.14.

## 2. Install

In the project's folder, check your Mac first. This changes nothing:

```bash
./install.sh --check
```

Then install:

```bash
./install.sh
```

This replaces your current Spicetify theme. Extensions and custom apps you already have stay.

Quit Spotify and open it again. macOS asks once whether Signal Audio may capture audio; the live graphs, EQ, crossfeed and pitch need it.

| Option | What it does |
|---|---|
| `--stats-name NAME` | Uses your public stats.fm profile for listening statistics |
| `--every-noise FOLDER` | Also builds the Every Noise tab (below) |
| `--no-audio` | Leaves out Signal Audio |
| `--scheme NAME` | Base colors: `SunsetLight`, `Sunset` or `Signal`. The other schemes are chosen inside Spotify |

If macOS stops Spicetify from changing Spotify, allow your terminal app under **System Settings > Privacy & Security > App Management** and run the command again.

## 3. The Every Noise tab (optional)

The genre data belongs to Every Noise at Once, so it isn't in this repository. You save two pages for your own use:

1. Make a folder, for example `~/everynoise`.
2. Save the source of `https://everynoise.com/engenremap.html` in it as `index.html`, and `https://everynoise.com/everynoise1d.html` as `list.html`.
3. Run `./install.sh --every-noise ~/everynoise`

In the tab, choose **My listening** and run the scan once. It can take half an hour.

## 4. Your listening history

Open **Music DNA > Data** and choose **Get new plays**. A long history takes several minutes, and it continues where it stopped. You can also drop in the files from Spotify's "Extended streaming history".

## Updating

Get the new version of the project and run `./install.sh` again. After a Spotify update removed the mods, run `spicetify backup apply`.

## Removing

```bash
./uninstall.sh
```

Other themes, extensions and apps stay. For plain Spotify, also run `spicetify restore`. Your history stays in Spotify's storage; signing out and clearing the cache in Spotify's settings removes it, so save a backup under **Music DNA > Data** first if you want to keep it.
