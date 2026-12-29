import { betaSample, clamp, normalInv } from "./math";
import { openUnit, type Rng } from "./rng";

export type DistKind =
  | "fixed"
  | "uniform"
  | "triangular"
  | "pert"
  | "normal"
  | "lognormal"
  | "exponential"
  | "poisson"
  | "bernoulli"
  | "discrete";

export interface DistSpec {
  kind: DistKind;
  /** fixed */
  value?: number;
  /** uniform, triangular, pert */
  min?: number;
  max?: number;
  /** triangular, pert */
  mode?: number;
  /** normal: mean; lognormal: mean of the underlying normal if logMean set, else median via `median` */
  mean?: number;
  sd?: number;
  /** lognormal median (exp of underlying mean). Preferred business input. */
  median?: number;
  /** exponential rate, or mean if `mean` is set and rate is omitted */
  rate?: number;
  /** poisson lambda */
  lambda?: number;
  /** bernoulli */
  p?: number;
  /** discrete */
  values?: number[];
  weights?: number[];
}

export function distMean(spec: DistSpec): number {
  switch (spec.kind) {
    case "fixed":
      return spec.value ?? 0;
    case "uniform":
      return ((spec.min ?? 0) + (spec.max ?? 1)) / 2;
    case "triangular": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      const c = spec.mode ?? (a + b) / 2;
      return (a + b + c) / 3;
    }
    case "pert": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      const c = spec.mode ?? (a + b) / 2;
      return (a + 4 * c + b) / 6;
    }
    case "normal":
      return spec.mean ?? 0;
    case "lognormal": {
      const { mu, sigma } = lognormalParams(spec);
      return Math.exp(mu + (sigma * sigma) / 2);
    }
    case "exponential":
      return spec.mean ?? (spec.rate ? 1 / spec.rate : 1);
    case "poisson":
      return spec.lambda ?? spec.mean ?? 1;
    case "bernoulli":
      return spec.p ?? 0.5;
    case "discrete": {
      const values = spec.values ?? [0];
      const weights = normalizedWeights(values, spec.weights);
      return values.reduce((s, v, i) => s + v * weights[i], 0);
    }
  }
}

export function distVariance(spec: DistSpec): number {
  switch (spec.kind) {
    case "fixed":
      return 0;
    case "uniform": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      return ((b - a) * (b - a)) / 12;
    }
    case "triangular": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      const c = spec.mode ?? (a + b) / 2;
      return (a * a + b * b + c * c - a * b - a * c - b * c) / 18;
    }
    case "pert": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      const mu = distMean(spec);
      return ((mu - a) * (b - mu)) / 7;
    }
    case "normal": {
      const sd = spec.sd ?? 1;
      return sd * sd;
    }
    case "lognormal": {
      const { mu, sigma } = lognormalParams(spec);
      const v = Math.exp(sigma * sigma) - 1;
      return v * Math.exp(2 * mu + sigma * sigma);
    }
    case "exponential": {
      const m = distMean(spec);
      return m * m;
    }
    case "poisson": {
      return distMean(spec);
    }
    case "bernoulli": {
      const p = spec.p ?? 0.5;
      return p * (1 - p);
    }
    case "discrete": {
      const values = spec.values ?? [0];
      const weights = normalizedWeights(values, spec.weights);
      const m = distMean(spec);
      return values.reduce((s, v, i) => s + weights[i] * (v - m) * (v - m), 0);
    }
  }
}

function lognormalParams(spec: DistSpec): { mu: number; sigma: number } {
  const sigma = spec.sd ?? 0.25;
  if (spec.median != null) return { mu: Math.log(Math.max(spec.median, 1e-12)), sigma };
  if (spec.mean != null && spec.mean > 0) {
    // mean of the lognormal, convert to underlying mu
    const mu = Math.log(spec.mean) - (sigma * sigma) / 2;
    return { mu, sigma };
  }
  return { mu: 0, sigma };
}

function normalizedWeights(values: number[], weights?: number[]): number[] {
  const w = values.map((_, i) => Math.max(0, weights?.[i] ?? 1));
  const s = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / s);
}

export function validateDist(spec: DistSpec): string | null {
  switch (spec.kind) {
    case "fixed":
      return Number.isFinite(spec.value) ? null : "A fixed input needs a number.";
    case "uniform":
      return finiteRange(spec.min, spec.max);
    case "triangular":
    case "pert": {
      const range = finiteRange(spec.min, spec.max);
      if (range) return range;
      const mode = spec.mode ?? ((spec.min ?? 0) + (spec.max ?? 1)) / 2;
      if (mode < (spec.min ?? 0) || mode > (spec.max ?? 1)) return "The most likely value must sit between the low and high ends.";
      return null;
    }
    case "normal":
      if (!Number.isFinite(spec.mean) || !Number.isFinite(spec.sd) || (spec.sd ?? 0) < 0) {
        return "A normal input needs a mean and a spread of zero or more.";
      }
      return null;
    case "lognormal":
      if ((spec.median ?? spec.mean ?? 0) <= 0) return "A lognormal input needs a positive median or mean.";
      if ((spec.sd ?? 0.25) < 0) return "Spread cannot be negative.";
      return null;
    case "exponential":
      if ((spec.mean ?? 0) <= 0 && (spec.rate ?? 0) <= 0) return "An exponential input needs a positive mean.";
      return null;
    case "poisson":
      if ((spec.lambda ?? spec.mean ?? -1) < 0) return "A count input needs a rate of zero or more.";
      return null;
    case "bernoulli":
      if ((spec.p ?? -1) < 0 || (spec.p ?? 2) > 1) return "A yes/no chance must be between 0 and 1.";
      return null;
    case "discrete":
      if (!spec.values || spec.values.length === 0) return "A list of outcomes needs at least one value.";
      if (spec.values.some((v) => !Number.isFinite(v))) return "Every outcome must be a number.";
      return null;
    default:
      return "Unknown distribution.";
  }
}

function finiteRange(min?: number, max?: number): string | null {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "Low and high ends are required.";
  if ((max as number) < (min as number)) return "The high end must be at least the low end.";
  return null;
}

/** Inverse CDF. u must be in (0, 1). */
export function invCdf(spec: DistSpec, u: number): number {
  const p = clamp(u, 1e-12, 1 - 1e-12);
  switch (spec.kind) {
    case "fixed":
      return spec.value ?? 0;
    case "uniform": {
      const a = spec.min ?? 0;
      const b = spec.max ?? 1;
      return a + (b - a) * p;
    }
    case "triangular":
      return triangularInv(spec.min ?? 0, spec.mode ?? ((spec.min ?? 0) + (spec.max ?? 1)) / 2, spec.max ?? 1, p);
    case "pert":
      return pertInv(spec, p);
    case "normal":
      return (spec.mean ?? 0) + (spec.sd ?? 1) * normalInv(p);
    case "lognormal": {
      const { mu, sigma } = lognormalParams(spec);
      return Math.exp(mu + sigma * normalInv(p));
    }
    case "exponential": {
      const mean = distMean(spec);
      return -mean * Math.log(1 - p);
    }
    case "poisson":
      return poissonInv(distMean(spec), p);
    case "bernoulli":
      return p < (spec.p ?? 0.5) ? 1 : 0;
    case "discrete":
      return discreteInv(spec, p);
  }
}

export function sampleDist(spec: DistSpec, rng: Rng): number {
  if (spec.kind === "pert") return pertSample(spec, rng);
  return invCdf(spec, openUnit(rng));
}

function triangularInv(a: number, c: number, b: number, p: number): number {
  if (b <= a) return a;
  const fc = (c - a) / (b - a);
  if (p < fc) return a + Math.sqrt(p * (b - a) * (c - a));
  return b - Math.sqrt((1 - p) * (b - a) * (b - c));
}

function pertParams(spec: DistSpec): { a: number; b: number; alpha: number; beta: number } {
  const a = spec.min ?? 0;
  const b = spec.max ?? 1;
  const c = spec.mode ?? (a + b) / 2;
  const alpha = 1 + 4 * ((c - a) / Math.max(b - a, 1e-12));
  const beta = 1 + 4 * ((b - c) / Math.max(b - a, 1e-12));
  return { a, b, alpha, beta };
}

function pertSample(spec: DistSpec, rng: Rng): number {
  const { a, b, alpha, beta } = pertParams(spec);
  if (b <= a) return a;
  return a + (b - a) * betaSample(rng, alpha, beta);
}

/** PERT inverse via bisection on a numerically integrated beta CDF. Used for correlated sampling. */
function pertInv(spec: DistSpec, p: number): number {
  const { a, b, alpha, beta } = pertParams(spec);
  if (b <= a) return a;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, alpha, beta) < p) lo = mid;
    else hi = mid;
  }
  return a + (b - a) * ((lo + hi) / 2);
}

function betaCdf(x: number, alpha: number, beta: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Continued fraction incomplete beta, Numerical Recipes
  const bt = Math.exp(
    logGammaSafe(alpha + beta) - logGammaSafe(alpha) - logGammaSafe(beta) + alpha * Math.log(x) + beta * Math.log(1 - x),
  );
  if (x < (alpha + 1) / (alpha + beta + 2)) return (bt * betacf(x, alpha, beta)) / alpha;
  return 1 - (bt * betacf(1 - x, beta, alpha)) / beta;
}

function logGammaSafe(z: number): number {
  // reuse Lanczos from math via a tiny local copy to avoid a circular import of the sampler
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of cof) {
    y += 1;
    ser += c / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(x: number, a: number, b: number): number {
  const maxIt = 80;
  const eps = 3e-12;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIt; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function poissonInv(lambda: number, p: number): number {
  if (lambda <= 0) return 0;
  // Sum pmf until CDF exceeds p. Fine for business rates (lambda well under a few thousand).
  const cap = Math.max(50, Math.ceil(lambda + 12 * Math.sqrt(lambda) + 20));
  let term = Math.exp(-lambda);
  let cdf = term;
  if (p <= cdf) return 0;
  for (let k = 1; k <= cap; k++) {
    term *= lambda / k;
    cdf += term;
    if (p <= cdf) return k;
  }
  return cap;
}

function discreteInv(spec: DistSpec, p: number): number {
  const values = spec.values ?? [0];
  const weights = normalizedWeights(values, spec.weights);
  let acc = 0;
  for (let i = 0; i < values.length; i++) {
    acc += weights[i];
    if (p <= acc) return values[i];
  }
  return values[values.length - 1];
}

export function exponentialSample(rng: Rng, mean: number): number {
  return -mean * Math.log(openUnit(rng));
}
