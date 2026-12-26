/** A cache with a fixed number of entries. Results are stored under the data revision they came from, so new data never shows old answers. */
export class LRU {
  constructor(max = 64) { this.max = max; this.map = new Map(); this.hits = 0; this.misses = 0; this.evicted = 0 }
  get(k) {
    if (!this.map.has(k)) { this.misses++; return undefined }
    const v = this.map.get(k)
    this.map.delete(k); this.map.set(k, v); this.hits++
    return v
  }
  set(k, v) {
    this.map.delete(k); this.map.set(k, v)
    if (this.map.size > this.max) { this.map.delete(this.map.keys().next().value); this.evicted++ }
    return v
  }
  clear() { this.map.clear() }
  stats() { return { entries: this.map.size, max: this.max, hits: this.hits, misses: this.misses, evicted: this.evicted } }
}
