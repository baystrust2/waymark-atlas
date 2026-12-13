// Seeded randomness for Waymark Atlas.
//
// Every maze in the atlas is grown from a seed, so a campaign maze is the
// same maze on every visit and a time-trial best is always comparable.
// mulberry32 is small, fast, and good enough for shuffling corridors.

export function hashSeed(text) {
  // FNV-1a over the seed text, folded to an unsigned 32-bit integer.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let state = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    // Integer in [0, n).
    int(n) {
      return Math.floor(next() * n);
    },
    // Integer in [lo, hi], both ends included.
    range(lo, hi) {
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // Fisher-Yates shuffle, in place, driven by this rng.
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
      return list;
    },
    chance(p) {
      return next() < p;
    },
  };
}
