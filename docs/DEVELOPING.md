# Developing

No dependencies to install.

```bash
npm test                 # everything in test/
npm run names            # names that are used but never declared; syntax checks miss those
npm run build            # dist/
npm run bench            # a million made-up plays; add --expose-gc for memory
zsh audio-helper/test/run.sh
node --test 'lab-tab/test/*.test.mjs'
node tools/demo/check.mjs /tmp/pages 1400,980,700     # opens every page outside Spotify: errors, cut-off text, things sticking out, pictures
node tools/demo/buttons.mjs dna-dna,lab-eq            # presses every control on those pages and lists the ones that do nothing
node tools/demo/tiles.mjs dna-dna,dna-sound            # presses every entry of every panel menu
node tools/demo/keys.mjs                               # can everything be reached and seen without a mouse?
node tools/demo/contrast.mjs all light,dark,black 1/4  # contrast of the text as drawn; run the four parts side by side
node tools/demo/soak.mjs 3600                          # goes through the pages again and again and counts what stays behind
node tools/dev/audit.mjs             # exports, requests and styles nobody uses
node tools/test-install.mjs show     # installs, fails and uninstalls in a pretend home folder; the real one is never touched
```

`audio-helper/test/golden` compares 18 sound stages at three sample rates with stored results. After a change that is meant to be heard, run it with `--write` and commit the new `golden.json` with the reason.

On GitHub, `install.yml` installs on clean Macs with the current Spotify and Spicetify. Start it from the Actions tab when Spotify has a new version, then add the result to `tools/compat.json` and [COMPATIBILITY.md](COMPATIBILITY.md).

**Trying it in Spotify**

```bash
zsh tools/spotify.sh test      # restarts Spotify with a local debugging port, keeps your song
zsh tools/dev/reload.sh        # build, install, reload the page
node tools/dev/tour.mjs        # opens every page: errors, cut-off text, pages left behind, pictures
node tools/dev/leaks.mjs       # what each visit to a page leaves in memory
node tools/dev/prof.mjs 6      # processor time per function on the open page
node tools/dev/trace.mjs 3     # what makes the page restyle, lay out and paint
node tools/dev/heap.mjs        # memory of the page and the worker
node tools/dev/memdump.mjs     # what each process's memory is made of, itemized by the browser engine
node tools/dev/cst-memory.mjs /tmp/power <label>   # opens Constellation, zooms, moves, leaves; always the same steps and size
zsh tools/spotify.sh measure   # like test, but timers sleep as in normal use: use this for energy
zsh tools/spotify.sh normal    # always finish with this: while the port is open, other programs on the Mac can control Spotify
```

**Energy**: `swiftc -O tools/dev/power.swift -o /tmp/power && /tmp/power 20` reads the kernel's own energy counters for Spotify and the helper. Set `QUIET=1` for the tools above, or they make the page behave as if it were in front.

**Modules** use `export const/function/class` and single-line imports only, because `tools/bundle.mjs` joins them. It refuses anything else.

**Adding a statistic**: a line in `METRICS`, its value in `periodStats` with `known()` or `estimate()`, and a test with a hand-worked answer. Return `null` for "no data".

**Adding a request**: a method in `src/worker/api.mjs` that takes one object and returns plain data.

## Testing against Constellation

`node constellation-fix/physics_test.mjs` compares `physics.js` with the d3 forces inside Constellation. It runs from any folder, and needs a file that isn't in this repository: the **unmodified** `index.js` of [Constellation](https://github.com/Prog-Jacob/spicetify-apps) 1.3.0 (MIT). It is looked for in this order:

1. the path you give it: `node constellation-fix/physics_test.mjs path/to/index.js`
2. the `CONSTELLATION_BUNDLE` environment variable
3. `~/.config/spicetify/CustomApps/constellation/index.js.original`, which `patch_constellation.py` keeps, then `index.js` next to it

| Exit code | Meaning |
|---|---|
| 0 | Compared: the exact runs match d3 |
| 1 | Compared: the positions differ |
| 2 | Nothing was compared: no file, a patched file, or another version |

The two large runs use the approximate mode of both programs, so their positions differ by design; they compare speed and the overall shape.

## Pictures and video

The pictures and the video in `docs/images` were taken in a running Spotify. Before replacing one, check it for your account name, profile picture, playlists and device names.

To see the pages without Spotify, for example before and after a change:

```bash
node tools/demo/pictures.mjs /tmp/pictures
node tools/demo/film.mjs /tmp/demo.mp4
```

Both open the pages in a separate browser without internet: Google Chrome if it is installed, otherwise the WebKit in macOS. The listener in them is invented by `tools/demo/data.mjs`. Add names to redraw only some.
