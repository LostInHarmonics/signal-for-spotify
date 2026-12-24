/** What Signal uses of Spotify, tried in the running app. Each entry: [feature, what is missing without it, a test that must not change anything]. */
const fn = (o, ...names) => names.every(n => typeof o?.[n] === 'function')
export const PARTS = [
  ['Playing and jumping', 'decks, waveform, slower songs', ({ P }) => fn(P.PlayerAPI, 'seekTo', 'play', 'pause', 'resume') && !!P.PlayerAPI._state],
  ['Hearing about changes', 'everything that follows the song', ({ P }) => typeof (P.PlayerAPI?._events ?? P.PlayerAPI?.getEvents?.())?.addListener === 'function'],
  ['The queue', 'decks, playing a set or a list', ({ P }) => fn(P.PlayerAPI, 'addToQueue', 'getQueue')],
  ['Your library and playlists', 'Library check, liked songs on the decks, saving playlists', ({ P }) => fn(P.LibraryAPI, 'getTracks') && !!P.PlaylistAPI && !!P.RootlistAPI],
  ['Recently played', 'counting new plays on this Mac', ({ P }) => !!P.PlayHistoryAPI],
  ['Song measurements', 'tempo, key, waveform and similar songs', ({ P }) => !!(P.RequestBuilder ?? P.Transport)],
  ['Moving between pages', 'the sidebar, workspaces and links', ({ P }) => fn(P.History, 'push', 'listen')],
  ['The player bar', 'speed, lyrics and quality buttons', ({ q }) => !!q('.Root__now-playing-bar') && !!q('.main-nowPlayingBar-extraControls')],
  ['The page area', 'every page of Signal', ({ q }) => !!q('.Root__main-view')],
  ['The top bar', 'Listen, Studio and Mix', ({ q }) => !!q('.Root__globalNav')],
  ['The library column', 'the Signal button', ({ q }) => !!q('.Root__nav-bar')],
  ['Extra windows', 'panels in a window of their own', ({ w }) => typeof w.documentPictureInPicture?.requestWindow === 'function'],
  ['Boxes above everything', 'tile menus, full-screen tiles and hints', ({ w }) => 'popover' in w.HTMLElement.prototype],
]
/** Returns [{ name, affects, ok }]. A test that throws counts as missing. */
export const examineHere = env => PARTS.map(([name, affects, test]) => { let ok = false; try { ok = !!test(env) } catch { /* missing */ } return { name, affects, ok } })
