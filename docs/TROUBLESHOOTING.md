# Troubleshooting

| What you see | What to do |
|---|---|
| A custom tab stays on "Loading" | Repaired automatically since 2.0. If it happens, open **Console** and look for `signalRepaired` in the page, or restart Spotify |
| "Something went wrong" on every page | Spotify's own startup error. The page reloads itself up to twice |
| "The music engine isn't running" | Run `./install.sh` again and restart Spotify |
| No genres anywhere | Open Every Noise, choose **My listening**, run the scan |
| Import stops | **Data > Progress > Resume**. Finished months are kept |
| Fewer plays than stats.fm | Data shows how many exact duplicates were left out |
| Songs can't be played from a list | They have no Spotify link. **Data > Link songs to Spotify** |
| `install.sh` says something is missing | Nothing was changed. Fix that line and run it again |
| "Spicetify could not change Spotify" | Allow your terminal app under System Settings > Privacy & Security > App Management |
| Some tabs are blank after starting | Quit and reopen Spotify |
| The words in the lyrics are early or late | **−** and **+** on the lyrics page. The timing inside a line is an estimate |
| The lyrics button is missing | **Customize**, player buttons, **Lyrics** |
| All live graphs went blank | Signal Audio stopped. It restarts by itself within seconds; if not, open it from the Applications folder in your home folder |
| Lab shows nothing | Open Signal Audio. In System Settings > Privacy & Security, allow it under audio recording |
| Sound distorts with crossfeed or EQ | Turn on **Automatic preamp** in EQ & pitch |
| Everything vanished after a Spotify update | `spicetify backup apply` |
| Something else | **Console > Export** makes a file without secrets, names or paths. **Safe mode** stops background work |
