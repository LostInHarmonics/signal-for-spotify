/** Small seeded generator (mulberry32), so sampled statistics and shuffles can be reproduced. */
export function rng(seed = 1) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.int = n => Math.floor(next() * n)
  next.pick = list => list[next.int(list.length)]
  next.shuffle = list => {
    const out = list.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = next.int(i + 1)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  /** Index drawn with probability proportional to its weight; -1 when every weight is 0. */
  next.weighted = weights => {
    let sum = 0
    for (const w of weights) sum += w > 0 ? w : 0
    if (!(sum > 0)) return -1
    let r = next() * sum
    for (let i = 0; i < weights.length; i++) if (weights[i] > 0 && (r -= weights[i]) <= 0) return i
    return weights.length - 1
  }
  return next
}
