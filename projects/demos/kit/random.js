// Deterministic pseudo-random numbers for generating sample data (same data on every reset).
//   const rnd = seeded(42); rnd() -> [0,1); rnd.int(1, 6); rnd.pick(list); rnd.chance(0.3); rnd.shuffle(list)
export function seeded(seed = 1) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.int = (min, max) => min + Math.floor(next() * (max - min + 1));
  next.pick = list => list[Math.floor(next() * list.length)];
  next.chance = p => next() < p;
  next.shuffle = list => { const l = list.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  return next;
}
/** Timestamps relative to now so sample data always looks current. */
export const DAY = 864e5, HOUR = 36e5, MIN = 6e4;
export const daysAgo = (n, now = Date.now()) => now - n * DAY;
