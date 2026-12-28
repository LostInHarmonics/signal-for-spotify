# Troubleshooting

| What you see | What to do |
|---|---|
| There is no Signal button above the library | Quit and open Spotify once more. If Spotify updated itself, run `spicetify backup apply` |
| macOS asks about Signal Audio after every update | Its permission belongs to one exact build. With a signing certificate of your own it should carry over ([how](CONFIGURATION.md#signal-audio)) |
| Crackling on the decks or with Effects on | **Signal path > Delay: steadiest** |
| "Safe mode is on" | Signal didn't get going three times in a row. **System > Settings copies** goes back to earlier settings; then switch safe mode off under **Details for troubleshooting** |
| Something stopped working after a Spotify update | **System > Fits this Spotify** names what is missing |
| A page doesn't open since you moved its panels | Press **Put this page's tiles back as they came** on that page |
| A page stays on "Loading" | Quit and open Spotify once more |
| "Something went wrong" on every page | Spotify's own startup error. The page reloads itself up to twice |
| "The music engine isn't running" | Run `./install.sh` again and restart Spotify |
| No genres anywhere | Build the genre map ([how](INSTALL.md#5-the-genre-map-optional)), open it, choose **My listening** and run the scan |
| Import stops | **Listening data > Progress > Resume**. Finished months are kept |
| Fewer plays than stats.fm | **Listening data** shows how many exact duplicates were left out |
| Songs can't be played from a list | They have no Spotify link. **Listening data > Link songs to Spotify** |
| `install.sh` says something is missing | Nothing was changed. Fix that line and run it again |
| "Spicetify could not change Spotify" | Allow your terminal app under System Settings > Privacy & Security > App Management |
| The words in the lyrics are early or late | **−** and **+** on the lyrics page. The timing inside a line is an estimate |
| The lyrics button is missing | **Customize**, player buttons, **Lyrics** |
| All live graphs went blank | Signal Audio stopped. It restarts by itself within seconds; if not, open it from the Applications folder in your home folder |
| Slowing a song does nothing | It needs Signal Audio. The popup says if it isn't running or is too old |
| A slowed song repeats a few seconds again and again | Fixed in 2.3.0-beta.6. Update with `git pull` and `./install.sh` |
| The next song's title appears early while slowed | Spotify runs a few seconds ahead of what you hear. Normal |
| DJ: "Not enough of this song has been heard yet" | Loops are made from what has played since the mixer was turned on or the song started. Wait a few beats |
| DJ: loops or beat matching are off for a song | Spotify has no beat marks for some songs. If they are only shifted, open **Beat grid** and correct them |
| "Only vocals" leaves traces, or loses some singing | The voice model in macOS is made for speech |
| Lyrics or the time lag with Effects on | Taking a song apart holds the sound back about a quarter of a second. The time and lyrics follow it |
| Songs is empty | Press **Start** at the top of the page |
| Full screen does nothing | Click Spotify's window first. macOS only allows it for the app in front |
| Text is hard to read | **Customize > Colors**: try another mode, switch **Fill the background with color** off, or make the text larger |
| The video beside the song stands still | It rests on battery and while you use another app. **System > Battery care** changes that |
| Text is too small | **Customize > Text in Signal's pages**, or Cmd and + for all of Spotify |
| Pitch does nothing | **Signal path > Every part of Signal Audio** says whether macOS's pitch unit works, and which step failed if not. Everything else keeps working without it |
| Not sure what is wrong with the sound | **Signal path > Every part of Signal Audio** lists each one, the sample rates and what is being done to the sound. **Copy report** copies it without device names |
| "Spicetify could not download its current list" | GitHub limits requests per hour. Wait an hour, then run `spicetify restore backup apply` |
| "The installation did not finish" | Everything was put back. Fix the reason shown above that line and run it again |
| "An earlier installation was cut off" | Run `./install.sh --undo`, then install again |
| "A free place" is missing | Something else uses that name. Rename or remove it, then run the installer again |
| The sound pages show nothing | Open Signal Audio from the Applications folder in your home folder. In System Settings > Privacy & Security, allow it under audio recording |
| Sound distorts with crossfeed or EQ | Turn on **Automatic preamp** on the Equalizer page |
| Everything vanished after a Spotify update | `spicetify backup apply` |
| It uses too much battery | **System** shows what each part costs. **Battery care > Always light** redraws graphs less often |
| Something else | **System > Details for troubleshooting > Export** makes a file without secrets, names or paths. **Safe mode** stops background work |
