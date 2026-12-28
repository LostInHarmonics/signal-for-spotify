# How the sound is measured and changed

Signal Audio (`audio-helper/`) receives Spotify's sound through macOS's audio tap. The tap sits **after** Spotify has decoded the music, at the point where it leaves for the output device. The helper never touches files, streams or copy protection, and nothing is recorded: it holds at most the last 32,768 samples (0.7 s at 48 kHz) plus running totals. Signal's sound pages (`lab-tab/`) show the results.

What this means for the numbers: they describe what Spotify plays, including its volume slider, normalization, equalizer and crossfade. What happens later (Bluetooth compression, the amplifier, the speakers, the room) can't be seen.

## Units

| Unit | Meaning |
|---|---|
| dBFS | Sample level. 0 dBFS is the largest digital value. In spectra, a full-scale sine reads 0 dBFS. |
| dBTP | True peak: the level between samples. Can be above 0. |
| LUFS | Loudness on the absolute scale of BS.1770. |
| LU | A difference in loudness. |

RMS levels are plain averages, so a full-scale sine reads -3.01 dBFS, not 0 (the AES-17 convention differs by that amount).

## Loudness and peaks

Written to follow ITU-R BS.1770-5, EBU Tech 3341 (2023) and Tech 3342 (2023), for stereo. **This is not a certified meter.** The tests below use signals generated from the published descriptions, not the EBU's own files.

| Measurement | How |
|---|---|
| K-weighting | The two BS.1770 filters, worked out again for each sample rate |
| Momentary, short-term | Mean of the last 0.4 s and 3 s, moved on every 10 ms |
| Integrated ("This track") | 0.4 s blocks, one every 0.1 s (75% overlap); blocks below -70 LUFS dropped, then blocks more than 10 LU below the mean of the rest |
| Loudness range | 3 s values every 0.1 s (2.9 s overlap); gates at -70 LUFS and 20 LU below the mean; 95th minus 10th percentile. Shown after 5 s of values |
| True peak | 4x oversampling with the 48-coefficient filter printed in BS.1770-5, Annex 2 |
| Clipping history | Moments above 0 dBTP. Overs less than 0.2 s apart are one event. The last 200 are kept |
| Crest factor | Sample peak minus RMS over 3 s, in dB |
| Peak to loudness | True peak minus integrated loudness, in LU |

Results at 44.1, 48 and 96 kHz (worst of the three; all within tolerance):

| Published case | Expected | Measured |
|---|---|---|
| 3341-1, 2: steady tones, M, S and I | ±0.1 LU | within 0.02 |
| 3341-3, 4, 5: gating steps, I | -23.0 ±0.1 LUFS | within 0.04 |
| 3341-9, 12: S and M constant on changing tones | ±0.1 LU | within 0.05 |
| 3341-10, 11, 13, 14: highest S and M, 20 starting points | ±0.1 LU | within 0.02 |
| 3341-15 to 18: tones at fs/4, fs/6, fs/8 | -6.0 +0.2/-0.4 dBTP | -5.98 to -6.32 |
| 3341-19: +3 dBTP tone | +3.0 +0.2/-0.4 dBTP | +3.03 |
| 3341-20 to 23: one fast cycle, 4 sampling offsets | 0.0 +0.2/-0.4 dBTP | -0.12 to -0.28 |
| 3342-1 to 4: loudness range steps | 10, 5, 20, 15 ±1 LU | 10.0, 5.0, 20.0, 15.0 |

Not covered: 3341-6 (five channels; this meter only gets a stereo mix) and 3341-7, 8 and 3342-5, 6 (they need the EBU's recorded programmes).

## Spectrum

One transform per update, with mid as the real part and side as the imaginary part; symmetry separates them again. "Left + right" is the average power of both channels.

| Setting | Choices |
|---|---|
| Detail (FFT size) | 1,024 to 32,768 samples. Larger separates close tones, smaller follows fast sounds |
| Window | See below. Levels are divided by the window's mean, so a tone reads the same with each |
| Smoothing | Mean power over 1/12, 1/6 or 1/3 octave. Narrow tones read lower with it |
| Averaging | Exponential, on power |
| Falls | Limits how fast a level may drop |

| Window | Reads low between two bins by (measured) |
|---|---|
| None | 3.90 dB |
| Hamming | 1.75 dB |
| Hann | 1.42 dB |
| Blackman | 1.10 dB |
| Blackman-Harris | 0.83 dB |
| Flat top | 0.01 dB |

A centred full-scale tone reads 0 dBFS within 0.001 dB for all 36 window and size pairs. With 32,768 samples and Blackman-Harris, test tones at 31.5, 440, 1,234.5 and 15,000 Hz are read back within 0.1 Hz. Smoothed white noise lands within 0.5 dB of the level its power predicts.

The graph has 240 points from 20 Hz to 20 kHz. Without smoothing, each point shows the strongest bin in its range.

## Stereo and tone

| Measurement | Formula | Checked against |
|---|---|---|
| Correlation | ΣLR ÷ √(ΣL² ΣR²) over about 0.3 s. Blank if a side is silent | +1 same, 0 at 90° and for unrelated noise, -1 opposite |
| Width | S ÷ (M + S), as levels. 0% mono, 50% unrelated channels, 100% difference only | 0, 0.5 and 1 |
| Balance | Right RMS minus left RMS | 6.02 dB for half amplitude |
| Centre of the spectrum (centroid) | Power-weighted mean frequency, 20 Hz to 20 kHz | A 997 Hz tone; white noise at about 10 kHz |
| Rolloff | 85% of the power lies below it | White noise at about 17 kHz |
| Change (flux) | Rises in level since the last update ÷ total level | Steady tone near 0, new tone well above |

Centroid, rolloff and flux always use a 4,096-sample Hann window, so display settings don't move them.

## Processing

Order: pitch, preamp, up to 12 EQ bands (Audio EQ Cookbook shapes), crossfeed (the other channel, low-passed at 700 Hz, 0.3 ms late). It only runs when Processing is on; otherwise Spotify's own path is untouched.

**No sudden jumps.** Every change fades from the old settings to the new over 50 ms, by running both and mixing. A new output device starts from silence and rises over 30 ms.

**Automatic preamp.** Finds the highest combined boost of preamp, bands and crossfeed (at its worst case: the same low note in both ears) at 960 frequencies, and sets a preamp that keeps it at or below 0 dB. This guarantees single tones. Complex music can still go slightly over because filters shift peaks in time, so samples cut at full scale are counted and reported.

**Matching the level.** Loading a preset or switching device compares the average gain, weighted like hearing, before and after. If the new settings would be louder, they are held down by the difference until you choose **Use full level**. That estimate is for typical music; one song can differ by a dB or so. The Mac's own volume for each device is separate and isn't touched.

**Compare with the original.** The helper measures the loudness before and after processing. "Original" plays the untouched sound at the processed loudness, but only ever turns it down.

**Device profiles** are kept in Spotify's local storage under a shortened hash of the device's id, because the real id can contain a Bluetooth address.

**EQ files.** Reads AutoEq and Equalizer APO parametric files (PK, PEQ, LS, LSC, LSQ, HS, HSC, HSQ). Other filter types, more than 12 bands and gains over 18 dB are reported, not dropped silently. Graphic EQ files are refused with an explanation. A file's own preamp can lower the sound but not raise it.

## Slower songs

Spotify's player only accepts a speed for podcasts. For songs, the helper keeps what it has heard but not played yet in memory and plays it more slowly (macOS's time-pitch unit, or its varispeed unit when the pitch may fall). Spotify therefore gets ahead. When 5 to 9 seconds are waiting, depending on how long Spotify's last moves took, the page moves Spotify back a few seconds. What repeats is thrown away until the exact sample where the waiting sound ends comes by again, and the two are joined there. That place is found by correlating the last 1.5 seconds, not by when it should come, because Spotify can take more than two seconds to move. On made-up songs the result is identical to the original, sample for sample. With two real songs at 0.5× and 0.75×, 10 of 10 joins were exact. Only if nothing matches within 9 seconds are they joined by time. Slowed music plays 1 dB lower, because stretching can raise peaks.

## DJ mixer

One deck is Spotify; the other plays a loop taken from the last minute, kept in memory while the mixer is on. A loop's end fades into what came before its start, so the seam can't be heard, and at its own tempo it isn't stretched at all. Beats are lined up by Spotify's beat marks, then corrected by comparing when kicks and hats really hit on both decks, if they agree clearly enough. When both songs together would pass full scale, the level is pulled down at once and returns slowly.

## Effects

Order: stems, wow and flutter, 31 bands, middle and sides, tape, room correction, reverse reverb, reverb.

- **Stems.** The voice comes from macOS's AUSoundIsolation unit. The rest is split by median filtering of the spectrum: sudden broadband sounds are drums, steady ones below about 170 Hz bass, everything else instruments. All four at 100% add up to the original exactly, about 260 ms later.
- **Equalizers** first take off as much as the largest boost adds, so nothing gets louder.
- **Room correction** is exact convolution with your file (up to 2 seconds), turned down so that no single tone comes out louder than it went in.
- **Loudness** is compared with the original all the time, and anything reverb adds on top is taken off again.

## Dynamics

The last stage before your ears, in this order: dynamic equalizer, four bands, compressor, headphone simulation, channel tools, limiter.

- **Compressors** follow the peak level of both channels together, so the picture doesn't shift, and bend softly over the knee. The four bands are split with fourth-order crossovers and line up again when nothing is being turned down.
- **The limiter** looks 4 ms ahead and watches the peaks between samples too. Everything that can make the sound louder brings it along. The whole stage always adds the same 4 ms, so switching a part on or off never makes the sound jump.
- **Speakers in a room** gives each ear both channels, with the delay and shadow of a head and a little room.
- **Spectral freeze** keeps one moment going with overlapping pieces of it, each with new phases, so it doesn't sound like a loop.
- **Mono check.** Compares what both channels lose when they are added together, in bass, middle and treble.

## Untouched playback

Music from a 16- or 24-bit file sits on a fixed grid of values. Any change of volume, equalizer or sample rate moves it off. If every sample is on the grid, Spotify passed the bits on unchanged. This says nothing about what macOS or the headphones do afterwards.

**Match the output to the music's sample rate** sets the output device to the music's own rate, or an exact multiple, while it plays, and puts the old one back afterwards. The old rate is also kept in a file, so it comes back even if Signal Audio was stopped in between.

**Measure** sends silent test tones and a click through a copy of your current settings. Distortion counts harmonics 2 to 10; everything else includes noise and reverb tails.

## Voices and pitch

Shifting the pitch also moves the resonances of the throat, which is what makes a raised voice sound tiny. **Keep voices natural** finds the smooth outline of each short stretch of sound and bends it back, leaving the notes where they are.

## Instruments

macOS's sound classifier listens to 3-second windows, half overlapping. Its roughly 300 sounds are grouped into twelve families. Readings are averaged per song and only collected while the song plays unchanged.

## Messages (local WebSocket)

Port 47613 accepts only Spotify's page (by origin) and port 47614 only programs that send no origin. Both listen on 127.0.0.1 and need the private key.

| From | Message | Meaning |
|---|---|---|
| Page | `{key, listen, settings, analysis}` | First message. `listen: false` keeps the line open without any audio |
| Page | `{watch: true/false}` | Whether meters are on screen. When false, measuring goes on but readings are not sent |
| Page | `{every: seconds}` | How often the open page needs a reading, from 0.04 to 1. The quickest page decides |
| Page | `{ease: 1 to 4}` | Battery care: how much slower readings may come |
| Page | `{master: {...}}`, `{match: {on, rate}}`, `{bench: 1}`, `{cue: {uid, gain}}`, `{vitals: true/false}` | Dynamics; matching the output's rate; the silent measurement; the headphone output; what everything costs |
| Page | `{playing: true/false}` | Whether a song is playing. After 8 seconds of false, the helper lets go of the sound device |
| Page | `{analysis: {on, scope, sides, fft, window, smooth, average, fall}}` | Which graphs to work out. Off when no sound page is open or the window is hidden |
| Page | `{slow: {rate, keep}}`, `{moved: seconds}`, `{jumped: 1}` | Slower playback; Spotify was moved back; the listener went elsewhere |
| Page | `{desk: {...}}`, `{deck: {grab, ago, skip, drop, align, compare}}` | DJ mixer settings; one-time actions |
| Page | `{studio: {...}}`, `{room: {l, r, rate}}` | Studio settings; a room response as base64 floats |
| Page | `{hear: true/false}` | Recognize instruments |
| Page | `{diag: {...}}` | Diagnostic snapshot, up to 2 MB, saved to `~/Library/Application Support/Signal Audio/diagnostics/` (private files, last 20 kept) |
| Tool | `{key, ask: "diag"}` | Asks the page for a snapshot. Answers: `{saved: time}` or `{error}`. A tool can't change anything |
| Helper | `{slow}`, `{desk}`, `{studio}`, `{hear}` | State of each, sent when it changes |
| Helper | adds `v`, `dev`, `gain`, `a`, `mMax`, `sMax`, `clips` | Version, device, boost and loudness match, detailed analysis. Older fields are unchanged |

Older pages work with the new helper, and the new page works with an older helper, with only the basic graphs.

## Resting

Holding a sound device open keeps the sound hardware, and Bluetooth headphones, awake even in silence. So the helper works only when there is something to do:

- **Paused for 8 seconds:** it stops its audio, and macOS can switch the sound device off. It starts again when a song plays.
- **Nobody is looking at the meters:** it sends a message only when something changes.
- **Never louder on the way back:** if your settings turn the sound down, Spotify's own path stays silent until the helper is running, so a song can't start at full level first. Otherwise Spotify's own sound plays until the helper takes over.
- **Buffers:** 2,048 samples while processing and 4,096 while only listening, where the device allows it. Larger buffers wake the processor less often.

macOS announces device, sample rate and process changes, so nothing is polled for them. One check every 30 seconds runs only while audio does.

## Cost

Measured on this Mac (Apple silicon), as processor time per second of 48 kHz stereo sound, including writing the messages:

| | Time | Share of one core |
|---|---|---|
| Loudness only | 1.6 ms | 0.2% |
| Default graphs | 8.7 ms | 0.9% |
| Heaviest settings | 22 ms | 2.2% |
| 12 EQ bands, crossfeed and pitch | 4 ms | 0.4% |
| Taking a song apart | 50 ms, plus the neural engine | 5% |
| Everything else on the Effects page at once | 11 ms | 1.1% |
| DJ mixer with a loop | 1 ms | 0.1% |
| Recognizing instruments | 6 ms | 0.6% |

## Running the tests

```bash
zsh audio-helper/test/run.sh
```

```bash
node --test 'lab-tab/test/*.test.mjs'
```

The pages are checked outside Spotify with a made-up song:

```bash
node tools/demo/check.mjs /tmp/pages 1400,980,700 lab dark
```

None of them make a sound or touch the installed app.
