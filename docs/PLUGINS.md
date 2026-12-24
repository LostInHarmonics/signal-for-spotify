# Plugins

A plugin is an ordinary Spicetify extension that hands Signal an object. It can add panels to the Workspace, commands to the Cmd+J palette, and keys. Panels it adds can be moved, resized and popped out like any other.

**A plugin can do anything Spotify can do**, including reading your account and changing your library. Signal doesn't check or limit it. Only install ones you trust.

## The smallest plugin

Save this as `hello.js` in `~/.config/spicetify/Extensions/`:

```js
(window.signalPlugins ??= []).push({
  id: 'hello',                       // letters, digits, - and _; must be unique
  name: 'Hello',
  version: '1.0.0',
  panels: [{
    id: 'title', title: 'Now playing, big', w: 4, h: 160,
    build(body, ctx) {
      const text = ctx.h('h2')
      const show = song => { text.textContent = song ? song.name : 'Nothing playing' }
      body.append(text); show(ctx.now())
      const timer = setInterval(() => show(ctx.now()), 1000)
      return () => clearInterval(timer)      // called when the panel is hidden or the page closes
    },
  }],
  commands: [{ name: 'Say hello', key: 'h', run: ctx => ctx.toast(`Hello! ${ctx.now()?.name ?? 'Nothing is playing'}`) }],
})
```

Then switch it on:

```bash
spicetify config extensions hello.js && spicetify apply
```

In the Workspace tab, pick it under **Add a panel**. Its command is in Cmd+J, and its key can be changed under **Customize > Keys**. Plugins are switched on and off under **Customize > Plugins**.

It doesn't matter whether the plugin or Signal starts first.

## What a plugin can have

| Field | What it does |
|---|---|
| `id`, `name` | Needed. `version` is optional. |
| `panels` | `{ id, title, w, h, build(body, ctx) }`. `w` is 2 to 12 columns, `h` is pixels. `build` fills `body` and may return a function that cleans up. |
| `commands` | `{ name, run(ctx), key }`. `key` is one character and optional. If something else already uses that key, it keeps it. |
| `start(ctx)`, `stop(ctx)` | Called when the plugin is switched on or off. |

## `ctx`

| | |
|---|---|
| `ctx.now()` | `{ uri, name, artists, album, image, duration, position, paused }`, times in milliseconds, or `null` |
| `ctx.facts()` | `{ tempo, key, camelot, loudness }` of this song, as far as Spotify knows them |
| `ctx.onChange(f)` | Calls `f(now)` when the song or play state changes |
| `ctx.onSound(f)` | Calls `f({ lufs, shortTerm, momentary, truePeak, spectrum })` while music plays. Returns a function that stops it. It keeps Signal Audio measuring, so stop it when nobody is looking. |
| `ctx.storage.get(key, fallback)`, `.set(key, value)` | Settings for this plugin only |
| `ctx.toast(text)` | A short message |
| `ctx.h(tag, props, ...children)` | Makes an element |

`onChange` and `onSound` are cleaned up by themselves when the plugin is switched off.

If a plugin throws an error, it is switched off, the reason is shown, and everything else goes on. Reload Spotify or switch it on again to retry.
