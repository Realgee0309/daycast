/** Seeded PRNG. Same seed always yields the same stream. */

export type Rng = () => number;

export function hashSeed(seed: number, salt: number): number {
  let h = (seed >>> 0) ^ Math.imul(salt | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform in (0, 1), never 0 or 1, so inverse CDFs stay finite. */
export function openUnit(rng: Rng): number {
  const u = rng();
  if (u <= 0) return 1e-12;
  if (u >= 1) return 1 - 1e-12;
  return u;
}

export function normalPair(rng: Rng): [number, number] {
  const u = openUnit(rng);
  const v = openUnit(rng);
  const r = Math.sqrt(-2 * Math.log(u));
  const theta = 2 * Math.PI * v;
  return [r * Math.cos(theta), r * Math.sin(theta)];
}

export function standardNormal(rng: Rng): number {
  return normalPair(rng)[0];
}
