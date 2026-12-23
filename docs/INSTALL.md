# Installing

## 1. What you need

1. macOS 14.4 or later on a Mac with Apple silicon. Without Signal Audio, older versions may work.
2. The [Spotify desktop app](https://www.spotify.com/download) from Spotify's site. Open it, sign in, play something for a minute, and quit it.
3. [Spicetify](https://spicetify.app/docs/getting-started). Check that `spicetify -v` prints a version.
4. [Node.js](https://nodejs.org) 22 or later.
5. Apple's command line tools: `xcode-select --install`

The check in the next step looks inside your Spotify for everything Signal needs. [Compatibility](COMPATIBILITY.md) lists the versions that have been tried.

## 2. Install

Download the project. Keep the folder, because updates and removal run from it:

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git
cd signal-for-spotify
```

Check your Mac first. This changes nothing:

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

### If something goes wrong

The installer first copies everything it may change: Spicetify's settings and backup, Signal's own files, Signal Audio, and the part of Spotify that Spicetify changes. If any step fails, or you press Ctrl + C, it puts all of that back and says so. On a normal Mac disk the copies take no extra space, and they are removed afterwards.

If the Mac loses power halfway, the next run stops and asks you to put things back first:

```bash
./install.sh --undo
```

The installer also stops, without changing anything, if you already have another extension, app or theme with one of Signal's names.

## 3. The Every Noise tab (optional)

The genre data belongs to Every Noise at Once, so it isn't in this repository. You save two pages for your own use:

1. Make a folder, for example `~/everynoise`.
2. Save the source of `https://everynoise.com/engenremap.html` in it as `index.html`, and `https://everynoise.com/everynoise1d.html` as `list.html`.
3. Run `./install.sh --every-noise ~/everynoise`

In the tab, choose **My listening** and run the scan once. It can take half an hour.

## 4. Your listening history

Open **Music DNA > Data** and choose **Get new plays**. A long history takes several minutes, and it continues where it stopped. You can also drop in the files from Spotify's "Extended streaming history".

## Updating

In the project's folder, run `git pull`, then `./install.sh` again. After a Spotify update removed the mods, run `spicetify backup apply`.

## Removing

```bash
./uninstall.sh
```

Only files that are recognizably Signal's are removed. The installer keeps a list of what it installed in `~/.config/spicetify/signal-for-spotify.receipt`, and without it the files are recognized by their content. So:

- Other themes, extensions and apps stay, even ones called `lab`, `dna`, `everynoise` or `Signal`.
- A Signal file you edited is moved to `~/.config/spicetify/signal-for-spotify.kept` instead of being deleted.
- A folder with your own files in it stays, with those files.

For plain Spotify, also run `spicetify restore`. Your history stays in Spotify's storage; signing out and clearing the cache in Spotify's settings removes it, so save a backup under **Music DNA > Data** first if you want to keep it.
