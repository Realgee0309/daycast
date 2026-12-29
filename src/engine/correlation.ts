import { normalInv } from "./math";
import { invCdf, type DistSpec } from "./distributions";
import { openUnit, standardNormal, type Rng } from "./rng";

export interface CorrPair {
  a: string;
  b: string;
  rho: number;
}

/** Cholesky factor of a correlation matrix. Throws if the matrix is not usable. */
export function cholesky(matrix: number[][]): number[][] {
  const n = matrix.length;
  const L = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = matrix[i][j];
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      if (i === j) {
        if (sum <= 1e-12) throw new Error("Those correlations cannot all be true at once. Loosen one of them.");
        L[i][j] = Math.sqrt(sum);
      } else {
        L[i][j] = sum / L[j][j];
      }
    }
  }
  return L;
}

export function correlationMatrix(ids: string[], pairs: CorrPair[]): number[][] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const m: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (const pair of pairs) {
    const i = index.get(pair.a);
    const j = index.get(pair.b);
    if (i == null || j == null) throw new Error("A correlation names an input that is not in the model.");
    if (i === j) continue;
    const rho = pair.rho;
    if (!Number.isFinite(rho) || rho <= -1 || rho >= 1) {
      throw new Error("A correlation must be between -1 and 1, not including the ends.");
    }
    m[i][j] = rho;
    m[j][i] = rho;
  }
  return m;
}

/**
 * Gaussian copula. Draws correlated uniforms, then maps each through its own inverse CDF.
 * Independent inputs (no pairs) skip the copula and sample each margin directly.
 */
export function sampleCorrelated(
  ids: string[],
  specs: Record<string, DistSpec>,
  pairs: CorrPair[],
  rng: Rng,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  if (pairs.length === 0) {
    for (const id of ids) out[id] = invCdf(specs[id], openUnit(rng));
    return out;
  }
  const L = cholesky(correlationMatrix(ids, pairs));
  const z = ids.map(() => standardNormal(rng));
  const correlated = ids.map((_, i) => {
    let s = 0;
    for (let k = 0; k <= i; k++) s += L[i][k] * z[k];
    return s;
  });
  for (let i = 0; i < ids.length; i++) {
    // Phi(z) via a stable transform of the normal CDF is not imported here; use a direct approximation.
    const u = normalCdfApprox(correlated[i]);
    out[ids[i]] = invCdf(specs[ids[i]], u);
  }
  return out;
}

function normalCdfApprox(x: number): number {
  // Use inverse round-trip free CDF from math via erf would be cleaner; local copy keeps this module small.
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  const cdf = 0.5 * (1 + sign * y);
  if (cdf <= 0) return 1e-12;
  if (cdf >= 1) return 1 - 1e-12;
  return cdf;
}

/** Latin hypercube uniforms, then the same copula reorder is not applied; used when there are no correlations. */
export function latinHypercube(n: number, dims: number, rng: Rng): number[][] {
  const cols: number[][] = [];
  for (let d = 0; d < dims; d++) {
    const col = Array.from({ length: n }, (_, i) => (i + openUnit(rng)) / n);
    for (let i = col.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = col[i];
      col[i] = col[j];
      col[j] = tmp;
    }
    cols.push(col);
  }
  return Array.from({ length: n }, (_, i) => cols.map((col) => col[i]));
}

export function unusedNormalInv(p: number): number {
  return normalInv(p);
}
