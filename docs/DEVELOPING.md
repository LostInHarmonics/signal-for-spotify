# Developing

No dependencies to install.

```bash
npm test                 # everything in test/
npm run names            # names that are used but never declared; syntax checks miss those
npm run build            # dist/
npm run bench            # a million made-up plays; add --expose-gc for memory
zsh audio-helper/test/run.sh
node --test 'lab-tab/test/*.test.mjs'
```

**Trying it in Spotify**

```bash
zsh tools/spotify.sh test      # restarts Spotify with a local debugging port, keeps your song
zsh tools/dev/reload.sh        # build, install, reload the page
zsh tools/dev/flow.sh          # clicks through every page; playback calls are replaced, nothing is changed
node tools/dev/pages.mjs <folder> 1400x940 dna memory   # pictures, errors, low-contrast text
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
