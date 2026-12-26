# Security and privacy

## What leaves your Mac

| To | What | When |
|---|---|---|
| Spotify | Requests its own app also makes, such as lyrics and track analysis | While you use it |
| `raw.githubusercontent.com` | Nothing about you. Reads AutoEq's public list of headphones, then the one you pick | Only when you search for headphone corrections |
| `api.stats.fm` | The public profile name you set | Once a day, and when you ask |
| `open.spotify.com` | Links of artists, albums and playlists, to find their covers | Only with the patched Constellation |
| `musicbrainz.org` | Links of artists, or one recording's public code (ISRC) | Only after you agree in **Connections > Places**, or press **Look it up** in **Songs** |
| Discord's app on your Mac | The song, artist, album and cover link you play | Only while **Show what I play on Discord** is on. It is off at first |

There is no analytics, no account and no server of this project.

## What stays on your Mac

- History, eras, notes and settings are in Spotify's own storage. **Listening data** can save and restore them.
- **Signal Audio** listens on `127.0.0.1` only. Spotify's page must show a 64-character key, made on your Mac at installation and readable only by you, and come from the right origin. Diagnostic tools use a second port that refuses browsers and can only ask for a snapshot. Sound is measured, never recorded.
- **Diagnostics** remove tokens, cookies, passwords, keys, e-mail and IP addresses, user names and home folders. Sharing them with a local tool is off by default.
- **Changes to your Spotify account** happen only from a button that shows the list and asks first.

## Things to know

- `tools/spotify.sh test` opens a debugging port. While it is open, other programs on your Mac can control Spotify. Close it with `tools/spotify.sh normal`.
- Staying on an old Spotify version for the sake of mods also means missing its security fixes.
- `private/`, `lab-tab/statsfm-user` and `lab-tab/fingerprint.json` hold personal data and are ignored by Git. Check `git status` before you commit all the same.

## Reporting a problem

Please report security problems privately, through **Security > Report a vulnerability** in this repository, not in a public issue.
