# Installing Signal

From an empty Mac to a finished setup takes about 20 minutes. You type a few commands into the Terminal app (**Applications > Utilities > Terminal**); each one is in a box you can copy. Nothing here needs an administrator password except Homebrew and Apple's tools.

**On this page:** [what you need](#1-what-you-need) · [install](#2-install-signal) · [the first start](#3-the-first-start) · [set it up](#4-set-it-up) · [the genre map](#5-the-genre-map-optional) · [updating](#updating) · [removing](#removing) · [if something goes wrong](#if-something-goes-wrong)

> Modifying the Spotify app is against Spotify's terms of use. That risk is yours.

## 1. What you need

A Mac with Apple silicon and macOS 14.4 or later. To see both, choose **Apple menu > About This Mac**.

**Step 1. Apple's command line tools.** They build the small sound app on your Mac. A window opens; choose Install.

```bash
xcode-select --install
```

**Step 2. Spotify.** Download the [desktop app from Spotify's site](https://www.spotify.com/download), not from the App Store. Open it, sign in, play something for a minute, and quit it with Cmd + Q. Spicetify needs the files this creates.

**Step 3. Homebrew**, if you don't have it. It installs the next two. Follow [brew.sh](https://brew.sh), and at the end run the two "Next steps" lines it prints.

**Step 4. Spicetify and Node.js** (22 or later).

```bash
brew install spicetify-cli node
```

**Step 5. Let Terminal change apps.** Open **System Settings > Privacy & Security > App Management** and switch on Terminal. Without this, macOS stops Spicetify from changing Spotify. You can switch it off again afterwards.

## 2. Install Signal

**Step 1. Download it.** Keep the folder, because updates and removal run from it.

```bash
git clone https://github.com/LostInHarmonics/signal-for-spotify.git ~/signal-for-spotify
```

```bash
cd ~/signal-for-spotify
```

**Step 2. Check your Mac.** This changes nothing. Every line should say `ok` or `note`; a line that says `missing` tells you what to do.

```bash
./install.sh --check
```

**Step 3. Install.** Pause Spotify first.

```bash
./install.sh
```

If you use [stats.fm](https://stats.fm), add your profile name, the last part of your profile's address:

```bash
./install.sh --stats-name YOUR-STATSFM-NAME
```

Your profile and its statistics must be public for this. Look in stats.fm's privacy settings.

| Option | What it does |
|---|---|
| `--check` | Only checks this Mac |
| `--stats-name NAME` | Uses your public stats.fm profile for listening statistics |
| `--every-noise FOLDER` | Also builds the genre map ([below](#5-the-genre-map-optional)) |
| `--no-audio` | Leaves out Signal Audio: no live graphs, equalizer, effects, slower songs or decks |
| `--scheme NAME` | First colors: `SunsetLight`, `Sunset` or `Signal`. The rest are chosen inside Spotify |
| `--undo` | Puts things back after an installation that was cut off |

This replaces your current Spicetify theme. Extensions and custom apps you already have stay.

## 3. The first start

Quit Spotify and open it again.

1. **macOS asks whether Signal Audio may capture audio.** Choose Allow for the live graphs, equalizer, effects, slower songs and decks. It measures Spotify's sound and records nothing. If you chose Don't Allow, change it under **System Settings > Privacy & Security > Screen & System Audio Recording**, in the list for system audio.
2. **A waveform icon appears in the menu bar.** That is Signal Audio. It starts at login and rests while nothing plays.
3. **A Signal button appears above your library**, also with a waveform. It opens Signal's pages.
4. If the button is missing or a page stays empty, quit and open Spotify once more.

## 4. Set it up

**Your sound.** Open **Equalizer**. Under **For your headphones**, search for yours and choose the closest result. Leave **Automatic preamp** on, so nothing gets louder than before. **Signal path** shows whether anything else changes the sound.

**Your listening history (5 to 15 minutes, runs by itself).**
With stats.fm: open **Signal > Listening data** and press **Get new plays**. It continues where it stopped if you close Spotify, and adds new plays once a day.
Without stats.fm: ask Spotify for your "Extended streaming history" on your account's privacy page. It arrives by email after some days. Drop the files on **Listening data**.
Without either, Signal counts from today.

**Your colors.** Open **Customize** at the bottom of Signal's sidebar. Choose a scheme, light, dark or black, and glass or solid panels. Under **Text in Signal's pages** you can make the text larger.

**Songs that sound alike.** Open **Songs** and press **Start**. It reads Spotify's analysis of your 1,000 most played songs in about 3 minutes.

**Battery.** Nothing to do. Signal follows the battery, Low Power Mode and heat, and slows its graphs down while you use another app. **System** shows what it uses and lets you choose.

## 5. The genre map (optional)

The genre data belongs to [Every Noise at Once](https://everynoise.com), so it isn't in this repository. You save two pages for your own use:

```bash
mkdir -p ~/everynoise && cd ~/everynoise
curl -fL --compressed -o index.html https://everynoise.com/engenremap.html
curl -fL --compressed -o list.html https://everynoise.com/everynoise1d.html
```

```bash
cd ~/signal-for-spotify && ./install.sh --every-noise ~/everynoise
```

Restart Spotify, open **Genre map**, choose **My listening** and run the scan once. It can take half an hour, and you can listen meanwhile. All genre statistics need this scan.

## Updating

```bash
cd ~/signal-for-spotify && git pull && ./install.sh
```

Add `--every-noise ~/everynoise` if you use the genre map. Your settings and history stay.

**After Spotify updates itself**, the mods are gone. Quit Spotify and run:

```bash
spicetify backup apply
```

To stop Spotify from updating itself, run `spicetify spotify-updates block`. You then also miss its security fixes, so update by hand now and then.

## Removing

```bash
cd ~/signal-for-spotify && ./uninstall.sh
```

Only files that are recognizably Signal's are removed. The installer keeps a list in `~/.config/spicetify/signal-for-spotify.receipt`, and without it the files are recognized by their content. So:

- Other themes, extensions and apps stay, even ones called `lab`, `dna`, `space`, `everynoise` or `Signal`.
- A Signal file you edited is moved to `~/.config/spicetify/signal-for-spotify.kept` instead of being deleted.
- A folder with your own files in it stays, with those files.

For plain Spotify, also run `spicetify restore`. Your history stays in Spotify's storage; signing out and clearing the cache in Spotify's settings removes it. Save a backup under **Listening data** first if you want to keep it.

## If something goes wrong

**The installation stops.** It puts everything back and says so. Before it starts, it copies everything it may change: Spicetify's settings and backup, Signal's own files, Signal Audio, and the part of Spotify that Spicetify changes. On a normal Mac disk these copies take no extra space, and they are removed afterwards. Fix the reason it shows and run it again.

**The Mac lost power halfway.** The next run asks you to put things back first:

```bash
./install.sh --undo
```

**It says a name is taken.** You already have another extension, app or theme with one of Signal's names. Nothing was changed. Rename or remove yours, then run it again.

**Spotify doesn't start any more.** Go back to plain Spotify, then install again:

```bash
spicetify restore
```

**All set?** The [tutorial](TUTORIAL.md) walks through every page. More help is in [troubleshooting](TROUBLESHOOTING.md). [Compatibility](COMPATIBILITY.md) lists the versions that have been tried.
