# How the statistics work

Code: `src/core/stats.mjs`, `dna.mjs`, `genres.mjs`, `eras.mjs`, `explore.mjs`. Tests with known answers: `test/`.

## Counting

- **Minutes** come only from plays whose length is known. Others count as plays, not minutes.
- **Shared songs**: divided equally between credited artists by default. *Main artist only* and *in full to everyone* are available; the last one counts minutes more than once and the page says how much.
- **Overlapping genres**: an artist's minutes are divided between the genres that list the artist, equally or in favor of small genres. The total never grows. Artists on no list are left out of genre numbers, and their share is shown.
- *How much the method matters* shows all nine combinations side by side.

## Measures

p are shares of minutes.

| Measure | Formula |
|---|---|
| Shannon entropy H | −Σ p log₂ p |
| Normalized entropy | H ÷ log₂(all genres on the map) |
| Effective number | 2^H |
| Similarity-adjusted genres | exp(−Σ pᵢ ln Σⱼ sᵢⱼ pⱼ); s = shared artists ÷ √(sizeᵢ·sizeⱼ), 40 closest genres each (Leinster and Cobbold 2012, order 1) |
| Simpson | 1 − Σ p² |
| HHI | 10,000 × Σ p² |
| Gini | over the artists played, not over all artists that exist |
| Novelty | first-ever plays ÷ plays |
| New genre | the third artist from its list is heard for the first time |
| Exploration velocity | (JSD − chance) ÷ (1 − chance) between neighboring 30-day windows; chance = JSD of a random split of the same plays |
| Artists per 500 plays | Hurlbert rarefaction |
| Retention | artists with 3+ plays in their first 30 days that were played again in month k; 90% Wilson range |
| Obscurity | 100 − popularity, weighted by minutes |

**Ranges** redraw whole days with replacement 120 times and show the 5% to 95% spread, centered on the measured value. They describe how much your days vary, not errors in the data.

## Eras

Four-week windows become lists of genre and artist shares, square-rooted (Hellinger distance). Optimal partitioning finds the breaks. The price per break is the 95th percentile of what 200 shuffled versions of your history would justify, so a steady listener gets one era: in tests, 30 steady histories gave at most 4 false splits, and planted changes were found within four weeks. Era names list what was over-represented. They describe plays, not feelings or reasons.

## Genres

- **Corrected coverage** mixes in 20 typical artists, so 2 of 3 doesn't outrank 200 of 300.
- **Blind spot**: the 90% range of your coverage lies below the likeness-weighted average of the 12 closest genres.
- **Paths**: cheapest route with cost −ln(likeness) plus 0.6 per step.

## Limits

- stats.fm lists plays of 30 seconds or more, and nothing before you connected it unless you imported your files.
- Popularity and genre lists are today's, not historical. Every Noise is no longer updated.
- Days use the Mac's current time zone for all of your history.
- "First" means first on record. The first 180 days are marked.
- Likeness of artists comes from shared genre lists, so artists on one small list look isolated.

## How songs sound

From Spotify's own analysis: about a thousand short stretches per song, each with loudness, twelve timbre numbers and twelve notes.

- **Range:** loudest moments (95%) minus quiet ones (10%), weighted by time. **Time at full level:** within 3 dB of the loud moments. **Punch:** the median rise of a hit.
- **Rhythmic density:** hits a second, where a hit is a rise of at least 4 dB. **Off the beat:** hits further than 14% of a beat from Spotify's beat marks.
- **Alike:** distance in timbre (weight 50%), rhythm (22%), dynamics (15%) and notes relative to the key (13%), each number measured against how much it varies in your library. Shown as a rank: 90% means closer than 90% of random pairs of your analysed songs.
- **Check:** on several hundred songs of one real library, the nearest song was by the same artist about three times in ten. Chance would be about once in a hundred. The calculation doesn't know who made a song.

Songs without an analysis are left out and counted, never treated as zero.

## Heatmaps

Each play is spread over the minutes it really covered. All scales add up to the same total. Plays of unknown length are left out and counted.
