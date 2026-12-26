# Tutorial

How to use each page. The parts can be read in any order. If you haven't installed Signal yet, start [here](INSTALL.md).

**Parts:** [1 Finding your way](#1-finding-your-way) · [2 Your history](#2-bring-in-your-listening-history) · [3 Colors and text](#3-colors-and-text) · [4 In Spotify itself](#4-in-spotify-itself) · [5 Sound](#5-sound) · [6 Mix](#6-mix) · [7 Music](#7-music) · [8 You](#8-you) · [9 Setup](#9-setup) · [10 Battery](#10-battery) · [11 Tips](#11-tips) · [12 When something is wrong](#12-when-something-is-wrong)

---

## 1. Finding your way

### Opening Signal

Click the waveform button above your library. The first time you get the Live page, after that the page you used last.

### The sidebar

All pages are listed on the left in five groups: *Sound*, *Mix*, *Music*, *You* and *Setup*. In a narrow window it shrinks to icons; the small button at its foot does the same by hand.

### The tour

**Tour**, at the foot of the sidebar, shows you the main pages in about two minutes. You can stop and continue later.

### Search

Cmd + J searches Signal's pages, songs, artists, playlists and commands such as *Open queue*.

### Panels

Most pages are made of panels. Point at one and press **⋯**:

| | |
|---|---|
| **Move earlier**, **Move later** | Changes the order. You can also drag the dots at its left edge |
| **Wider**, **Narrower**, **Original size** | Changes the size. You can also drag its lower right corner |
| **Full screen** | This panel fills Spotify's window. **Close** or Esc ends it |
| **Pop out** | Puts it in a small window that stays on top of other apps |
| **Hide** | Takes it away. Hidden panels are listed at the end of the page |

### Without a mouse

Press **?** for every shortcut. The arrow keys move through the sidebar, Option + ↑ or ↓ goes to the page above or below, and Tab reaches every control.

**Reset layout** appears once you have changed something, and puts everything back.

### Numbers

Point at one to see what it means, how it is worked out, and how sure it is. *est* marks an estimate. A dash means "not known", never zero.

## 2. Bring in your listening history

The pages under *You*, and much of *Music*, count your individual plays. There are three ways to get them in. You can combine them; a play that arrives twice is counted once.

**With stats.fm**

1. Make sure your stats.fm profile is public.
2. Open **Listening data**. If you didn't give your name when installing, press **Add profile** and type the last part of your profile's address.
3. Press **Get new plays**. **Progress** shows how far it is. A long history takes 5 to 15 minutes. You can close Spotify; it continues where it stopped.
4. Leave **Add new plays every day** on.

**With Spotify's own files**

1. On Spotify's website, open your account's privacy page and ask for your *Extended streaming history*. The email comes after some days.
2. Drop the zip file on **Listening data**, or click there to choose it.

### From now on

Without either, Signal counts what you play from the day you installed it.

### Songs without a link

Old plays sometimes have only a name. **Link the 500 most played** finds them on Spotify, so they can be played from lists.

### Backup

**Save a backup** writes one file with your history, eras, notes and settings. **Restore a backup** reads it on this or another Mac. Do this before you reset your Mac.

## 3. Colors and text

Open **Customize** at the foot of the sidebar.

| | |
|---|---|
| **Mode** | Light, dark, or black. Black turns off the pixels of an OLED screen |
| **Panels** | Glass lets the light behind shine through. Solid doesn't |
| **Fill the background with color** | On: the scheme's colors fill the whole window. Off: calm surfaces with a hint of color |
| Color schemes | Click one. It changes at once |
| **Colored stripes on the waveform** | The played part of the progress bar shows the scheme's stripes |
| **Accent from album art** | Buttons and highlights follow the cover of the playing song |
| **Text in Signal's pages** | A to A+++. For all of Spotify, press Cmd and + |

Every scheme is checked by calculation: small text has a contrast of at least 6 to 1 on every surface, main text at least 9 to 1. To make a scheme of your own, see [settings](CONFIGURATION.md#color-schemes-of-your-own).

### Tidying Spotify

The other parts of Customize hide what you don't use: library filters, sections of the Now Playing panel, buttons in the top and player bar. **Layout** sets the spacing and where the tab buttons sit. **One button for all of Signal** can be switched off to get a button for each part.

## 4. In Spotify itself

### Lyrics

Click the microphone in the player bar. Each word fills with color as it is due.

- Click a line to jump there. Scroll ahead freely; after five seconds it returns to the song.
- Too early or late? **−** and **+** shift the timing, and it is remembered for that song.
- **Words** switches between following words and lines. **A** changes the size.
- Close it with **✕**, Esc, or the microphone.

Spotify usually sends the time of each line only, so the words inside a line are an estimate. The page says which kind you see.

**The waveform** replaces the progress bar and shows how loud the song is over time. Click or drag as before.

### Looping a part

Press **[** where it should start and **]** where it should end. **\\** ends the loop. **,** and **.** go five seconds back and forward.

**The quality chip** beside the volume shows what is really playing, for example 16/44.1. A colored dot means something changes the sound. Click it, or press **I**, for the list and switches, the song's tempo and key, and your plays of it.

### Slower songs

Click **1.0×** beside the play buttons and choose a speed. With **Keep the pitch** off, the song gets deeper as it slows, like a record. Double-click for normal speed.

### Play counts

With stats.fm, your own plays appear beside songs in lists and under the names of songs and artists.

### Artwork

Cmd + J, *Artwork mode*: the cover, a turning record, the lyrics, or the cover with the sound moving around it (*Ring*, *Waves*) on the whole screen. *Artwork in its own window* keeps it beside your work.

## 5. Sound

These pages use Signal Audio, the waveform icon in your menu bar. If macOS asks whether it may capture audio, they need a yes. Each page has an **On** switch; off means the sound isn't touched. **Hear the original** lets you compare at the same loudness.

Signal lowers the overall level before it raises any band, and a limiter catches peaks. It's still a good idea to change one thing at a time.

**Getting an untouched signal**

1. Play an album you know well and open **Signal path**. It says what happens to the sound before it reaches you.
2. In Spotify, set the volume to full and switch normalization, equalizer and crossfade off. **Untouched playback** should now say *bit-exact*. Turn the volume down on your Mac or amplifier first.
3. Switch on **Match the output to the music's sample rate**.
4. Open **Equalizer**, find your headphones, and use **Hear the original** to judge the correction at equal loudness.
5. Open **Live** and compare a loud modern master with an old one: watch *This track*, *True peak* and *Crest factor*.

### Live

The spectrum shows which notes are loud, low on the left. **Freeze** holds it; **Compare with now** keeps a line to compare with. The spectrogram is the same over time. **Loudness** is in LUFS: streaming services aim for about −14, modern loud masters reach −7. **True peak** above −1 can distort on some gear. **Dynamics** below the dashed line usually means heavy limiting.

### Signal path

Every step from the stream to your ears, what it does and how long it takes. **Untouched playback** says whether Spotify's output is bit-exact; for that, set Spotify's volume to full and switch off its normalization, equalizer and crossfade. **Match the output to the music's sample rate** avoids a conversion. **Measure** tests distortion silently. **Delay** decides how sound is handled: *automatic* answers quickly while you mix and saves power otherwise, *shortest* always answers quickly, *steadiest* helps if you ever hear crackling. **Every part of Signal Audio** shows what works, and **Copy report** copies it for a bug report.

### Equalizer

1. Switch **On**.
2. Under **For your headphones**, type your model, press **Search**, and choose the closest result. For most headphones this makes the biggest difference.
3. To shape it yourself, double-click the graph to add a point. Drag it, and scroll on it to make it wider or narrower.
4. Leave **Automatic preamp** on.
5. Type a name under **Your presets** and press **Save**.

**Crossfeed** lets each ear hear a little of the other side, which is easier on long sessions with headphones. **Speakers in a room** goes further. Use one or the other. **Remember settings for each device** switches by itself when you change headphones.

### Effects

**Speed and pitch**, then **Slowed + reverb** with ready-made moods to start from. **Take the song apart** gives you sliders for vocals, drums, bass and instruments, with buttons such as **Karaoke** and **Only vocals**. The voice comes out cleanly; the other three leak into each other a little. **Hold this moment** freezes the sound of an instant. Under **Remember this sound**, **Remember for this song** or **For this artist** brings your settings back whenever it plays.

### Dynamics

Start with **Night listening** (quiet parts up, loud parts down), **Even out** or **Tame harshness**. The **Compressor** makes loud and quiet parts more alike: lower **Threshold** for more. The **Limiter** sets a ceiling nothing passes. **Channels** delays or lowers one side, for a speaker that is closer; **Listen in mono** shows what a single speaker would lose.

## 6. Mix

### Decks

Spotify plays one song at a time, so a mix works like this: the last beats of the leaving song carry on as a loop while the next one comes in.

**Your first mix**

1. Start a song and switch **Mixer** on.
2. In the list below, press **Load** on another song. *Fits what's playing* sorts by tempo, key and energy.
3. When you like, press **Mix in**. Signal loops, matches the beats and fades over.

**More**

| | |
|---|---|
| **Automix** | Goes on by itself |
| **Mixing** | How songs change over, how long it takes, and what is matched. *Avoid singing* waits for a gap in the lyrics |
| **Rehearse** | Tries the change-over now, then brings you back to where you were |
| **Loop** | ½ to 16 beats. Press again to let go |
| **Cues** | Press an empty pad to keep this spot; press it again to jump there; right-click removes it. **Suggest** finds good places |
| **Effects** | Turn a knob, or press **On** to bring it in on the beat |
| Decks 3 and 4 | **4**, **8** or **16** keeps the last beats as a loop beside the song |
| **Headphones** | Sends the next song to a second output, to listen ahead |
| **Controllers** | Connects a MIDI controller. **Assign keys and controls…**, click something on screen, then move the control you want for it |
| **Rescue** | Ends everything and keeps the music going |

If the beats are off, open **Beat grid** and shift them. Loops need a few seconds of the song first.

### Set planner

Choose a source and an energy curve, then **Make the set**. The percentage before each song says how well it follows the last; point at it to see why. Drag to reorder. **Key wheel** shows which keys go together. **Play**, **Save as playlist**, or **Keep in Signal**.

### Workspace

A page you arrange yourself. Choose **Add a panel…** from the list, arrange them, and **Save as…** to keep it. The three buttons at the top right of Spotify, *Listen*, *Studio* and *Mix*, each open a workspace of their own; which one, you choose at the top of the page. [Plugins](PLUGINS.md) add more panels.

- **Own window** puts the whole board in a window you can drag to another screen. It stays on top.
- **Share…** gives you the layout as text or a file for someone else, or for another Mac. It holds the names and sizes of the panels and nothing about you. The same place reads one you were given.

## 7. Music

### Discover

Type what you're looking for under **Ask your library**. For example:

- *20 sad slow songs I play at night*
- *most played dubstep from 2015 to 2018*
- *songs like my favorites I haven't heard in a year*
- *instrumental songs under 100 bpm*

Below the box you see how it understood you. The panels under it are ready-made lists: **Likely to come back**, **Forgotten favorites**, **Deep cuts**, artists with few listeners in **The road less traveled**, and more. Every list can be played, queued or saved.

**Musical compatibility** compares you with a friend: both press **Save my file to share**, swap files, and choose the other's. Nothing is uploaded.

### Songs

1. Press **Start** once. Signal reads Spotify's analysis of your 1,000 most played songs in about three minutes.
2. **Songs that sound like it** finds matches for the playing song by timbre, rhythm, harmony and dynamics. To match only one part, switch on **Also read each song's sections** first.
3. **Rankings** orders songs, artists or albums by dynamic range, loudness and more. **Same song, different master** compares releases. It can't tell you which is better.
4. **Parts of this song** shows its sections. Click one to jump there.
5. **Samples and origins** asks MusicBrainz when you press **Look it up**.
6. **Recognize instruments** listens while music plays. It is a hint, not a fact.

### Genres and Genre map

You need the genre data first ([how](INSTALL.md#5-the-genre-map-optional)), and one scan: open **Genre map**, choose **My listening**, and start it. It takes up to half an hour.

On the map, up is electric, down is organic, left is dense, right is bouncy. Click a genre to hear it; its card opens the playlist. **Glow** chooses what lights up: minutes, how many of its artists you know, plays, and more. *Unexplored* shows only what is new to you.

**Genres** has the same as a table, the levels from Bronze to Completionist, a **Genre pathfinder** between any two, a **Musical black hole** that drifts ever further away, and a **Genre roulette**.

### Connections

Choose a view at the top. *Constellation* links artists that share genres or listeners. Click a dot for its place in the network, then **Path from here** and click another to see how they connect; **Queue these songs** plays the way there. *Terrain* shows your minutes as mountains, *River* how genres came and went, *Timeline* each artist's months. *Places* puts artists on a map and asks MusicBrainz first.

## 8. You

### Overview

1. Choose a period at the top: today, a year, everything, or **Choose dates…**
2. Choose a second one next to it to compare. Changes appear beside each number.
3. **When you listen** is a heatmap. Click a year, month, week or day to go closer, down to five-minute steps; **Zoom out** goes back.
4. The panels below hold 28 statistics. Good ones to start with: **Effective genres** (how many genres you would have if you played all equally), **Repeat plays**, and **Obscurity**.
5. **Export…** saves the page as a web page, CSV or JSON.

*Shared between artists* and *Split equally* decide how a song with several artists, or an artist in several genres, is counted. **How much the method matters** shows the difference.

### Habits

**What belongs to when** lists artists, songs or genres you play clearly more at one time of day, on weekends, or in one season. **Songs you leave early** and **How long songs take to stick** say what they do. In **How your taste moved away**, pick two dates to see what came and went. **Parts you play again** fills up as you use Spotify.

### Memory

1. Pick a month or day at the top, or press **Surprise me**. **This day, other years** steps back a year at a time.
2. **Your eras** are periods in which your mix of music stayed similar. They are found by calculation. Click one, then **Rename or add a note**, or **Add a picture**.
3. **Play it again** rebuilds that time as a queue: the plays in their order, the most played, or a mix. **Save as playlist** keeps it.

### Fingerprint

A written summary of your whole history. Press **Refresh** (the first time, **Make my fingerprint**) to fetch your newest plays and calculate it again. The menu next to the button goes back to earlier ones, and *Since…* lists what changed. It needs the genre scan described [above](#genres-and-genre-map).

## 9. Setup

### Library check

Press **Read my library**. It only reads. You then see duplicates, liked songs you never play, songs you play but never liked, songs that disappeared from Spotify with **Find a replacement**, and playlists that overlap. Anything that changes your account shows the list and asks first, and **Undo** is under **Changes made from here**.

### System

**What it costs right now** shows power, processor and memory for each part, averaged over the same 30 seconds, and what they add up to. **Background jobs** are small chores that wait for a quiet moment; switch off what you don't want. **Player in the menu bar** gives you play, next, like and the cover without opening Spotify. **Show what I play on Discord** needs a free application ID ([how](CONFIGURATION.md#showing-what-you-play-on-discord-optional)).

**Fits this Spotify** lists what Signal needs from Spotify and whether it is there. Look here first after Spotify has updated itself.

### Settings copies

Signal keeps a copy of its settings about once a day. **Go back to this** returns to one; your listening history isn't touched. **Keep a copy now** is a good idea before you change a lot.

### Keys

Under **Customize > Keys** you can change every shortcut. The full list is in the [feature overview](FEATURES.md#keys).

## 10. Battery

Signal's own code stops while the music is paused. The rest of the time, **Battery care** decides:

| | |
|---|---|
| Plugged in, Spotify in front | Everything moves as smoothly as your screen allows |
| On battery, or while you use another app | Graphs move about 30 times a second, and Spotify's looping cover videos stand still |
| Low Power Mode, a hot Mac, or under 20% | Graphs move about 16 times a second, and moving backgrounds stand still |

The music itself is never changed. **System > Battery care** overrides all of this. Spotify's looping cover videos use more power than the rest of the screen, so *Looping videos: never play* saves the most.

## 11. Tips

- **Pop out** the spectrum or lyrics to keep them above other windows.
- Press **Z** to hide the side columns.
- Slow a song down, add some reverb and press *Remember for this song*, and it will always play that way.
- Save a backup every few months.

## 12. When something is wrong

1. Quit Spotify and open it again.
2. Sound pages empty? Check the waveform icon in the menu bar, then **Signal path**.
3. Everything gone? Spotify updated itself: run `spicetify backup apply`.
4. Look it up under [troubleshooting](TROUBLESHOOTING.md).
5. Something odd since you changed a setting? **System > Settings copies** goes back to an earlier day.
6. **System > Details for troubleshooting > Export** makes a report without names, keys or paths.
