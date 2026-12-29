import { runSimulation, type SimulationResult } from "./simulate";
import { distMean } from "./distributions";
import type { DaycastModel } from "./model";
import { mean, quantile, sortedCopy } from "./math";
import { hashSeed } from "./rng";

export interface StressCase {
  name: string;
  detail: string;
  result: SimulationResult;
  deltaMean: number;
}

export function stressTest(model: DaycastModel, seed: number, trials: number): StressCase[] {
  const base = runSimulation(model, { trials, seed, playback: false });
  const cases: StressCase[] = [
    { name: "Base", detail: "Your current inputs.", result: base, deltaMean: 0 },
  ];
  const ranked = base.sensitivity.slice(0, 3);
  for (const row of ranked) {
    const input = model.inputs.find((i) => i.id === row.inputId);
    if (!input) continue;
    const shocked = structuredClone(model);
    const target = shocked.inputs.find((i) => i.id === row.inputId)!;
    const adverseHigh = row.correlation < 0;
    target.dist = adverseShock(target.dist, adverseHigh);
    const result = runSimulation(shocked, { trials, seed: hashSeed(seed, 77), playback: false });
    cases.push({
      name: `Stress: ${input.label}`,
      detail: adverseHigh
        ? `${input.label} is pushed toward its high end.`
        : `${input.label} is pushed toward its low end.`,
      result,
      deltaMean: result.primary.mean - base.primary.mean,
    });
  }
  const combined = structuredClone(model);
  for (const row of ranked) {
    const target = combined.inputs.find((i) => i.id === row.inputId);
    if (!target) continue;
    target.dist = adverseShock(target.dist, row.correlation < 0);
  }
  const combinedResult = runSimulation(combined, { trials, seed: hashSeed(seed, 91), playback: false });
  cases.push({
    name: "Combined stress",
    detail: "The three strongest drivers are all pushed the wrong way.",
    result: combinedResult,
    deltaMean: combinedResult.primary.mean - base.primary.mean,
  });
  return cases;
}

function adverseShock(dist: DaycastModel["inputs"][number]["dist"], high: boolean) {
  const copy = { ...dist };
  if (copy.kind === "fixed") {
    const v = copy.value ?? 0;
    copy.value = high ? v * 1.2 : v * 0.8;
    return copy;
  }
  if (copy.min != null && copy.max != null) {
    const span = copy.max - copy.min;
    if (high) copy.min = copy.min + span * 0.6;
    else copy.max = copy.max - span * 0.6;
    if (copy.mode != null) copy.mode = Math.min(copy.max, Math.max(copy.min, copy.mode));
    return copy;
  }
  if (copy.mean != null || copy.median != null) {
    const key = copy.median != null ? "median" : "mean";
    const v = (copy[key] as number) ?? 0;
    copy[key] = high ? v * 1.25 : v * 0.75;
    return copy;
  }
  if (copy.lambda != null) {
    copy.lambda = high ? copy.lambda * 1.25 : copy.lambda * 0.75;
    return copy;
  }
  return copy;
}

export interface GoalSeekResult {
  tried: number;
  best: { overrides: Record<string, number>; probGoal: number | null; mean: number; label: string } | null;
  feasible: number;
  note: string;
}

export function goalSeek(
  model: DaycastModel,
  seed: number,
  trials: number,
  constraint?: { outputId: string; maxProbBelow?: number; floor?: number },
): GoalSeekResult {
  const decisions = model.inputs.filter((i) => i.decision);
  if (decisions.length === 0) {
    return { tried: 0, best: null, feasible: 0, note: "Mark at least one input as a decision you can change." };
  }
  const grids = decisions.slice(0, 4).map((d) => {
    const min = d.decisionMin ?? distMean(d.dist) * 0.8;
    const max = d.decisionMax ?? distMean(d.dist) * 1.2;
    const step = d.decisionStep ?? (max - min) / 4;
    const values: number[] = [];
    for (let v = min; v <= max + 1e-9; v += Math.max(step, 1e-9)) values.push(round4(v));
    if (values[values.length - 1] !== round4(max)) values.push(round4(max));
    return { id: d.id, label: d.label, values: values.slice(0, 6) };
  });

  let tried = 0;
  let feasible = 0;
  const found: { best: GoalSeekResult["best"] } = { best: null };
  const walk = (idx: number, overrides: Record<string, number>, labels: string[]) => {
    if (tried >= 81) return;
    if (idx === grids.length) {
      tried++;
      const result = runSimulation(model, { trials, seed: hashSeed(seed, tried), overrides, playback: false });
      let ok = true;
      if (constraint?.floor != null) {
        const out = result.outputs.find((o) => o.id === constraint.outputId) ?? result.primary;
        const probBelow = out.samples.filter((x) => x < constraint.floor!).length / out.samples.length;
        if (constraint.maxProbBelow != null && probBelow > constraint.maxProbBelow) ok = false;
      }
      if (!ok) return;
      feasible++;
      const score = result.primary.probGoal ?? result.primary.mean;
      const current = found.best;
      const bestScore = current ? (current.probGoal ?? current.mean) : Number.NEGATIVE_INFINITY;
      if (!current || score > bestScore + 1e-9 || (Math.abs(score - bestScore) < 1e-9 && result.primary.mean > current.mean)) {
        found.best = {
          overrides: { ...overrides },
          probGoal: result.primary.probGoal,
          mean: result.primary.mean,
          label: labels.join(", "),
        };
      }
      return;
    }
    for (const value of grids[idx].values) {
      walk(idx + 1, { ...overrides, [grids[idx].id]: value }, [...labels, `${grids[idx].label} ${value}`]);
    }
  };
  walk(0, {}, []);
  return {
    tried,
    best: found.best,
    feasible,
    note: found.best
      ? `Best plan among ${tried} checked combinations: ${found.best.label}.`
      : "No combination met the constraint. Loosen the floor or widen the decision range.",
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export interface FitReport {
  column: string;
  n: number;
  recommended: "normal" | "lognormal" | "triangular";
  normal: { mean: number; sd: number; ks: number };
  lognormal: { median: number; sd: number; ks: number } | null;
  triangular: { min: number; mode: number; max: number; ks: number };
}

export function fitColumn(column: string, values: number[]): FitReport {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 5) throw new Error("Need at least 5 numeric rows to fit an input.");
  const m = mean(xs);
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
  const sorted = sortedCopy(xs);
  const normalKs = ksNormal(sorted, m, Math.max(sd, 1e-9));
  let lognormal: FitReport["lognormal"] = null;
  if (xs.every((x) => x > 0)) {
    const logs = xs.map((x) => Math.log(x));
    const mu = mean(logs);
    const sigma = Math.sqrt(logs.reduce((s, x) => s + (x - mu) ** 2, 0) / (logs.length - 1));
    lognormal = { median: Math.exp(mu), sd: sigma, ks: ksLognormal(sorted, mu, Math.max(sigma, 1e-9)) };
  }
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const mode = quantile(sorted, 0.5);
  const triangular = { min, mode, max, ks: ksTriangular(sorted, min, mode, max) };
  const candidates: { name: FitReport["recommended"]; ks: number }[] = [
    { name: "normal", ks: normalKs },
    { name: "triangular", ks: triangular.ks },
  ];
  if (lognormal) candidates.push({ name: "lognormal", ks: lognormal.ks });
  candidates.sort((a, b) => a.ks - b.ks);
  return {
    column,
    n: xs.length,
    recommended: candidates[0].name,
    normal: { mean: m, sd, ks: normalKs },
    lognormal,
    triangular,
  };
}

function ksNormal(sorted: number[], m: number, sd: number): number {
  return ks(sorted, (x) => normalCdf(x, m, sd));
}
function ksLognormal(sorted: number[], mu: number, sigma: number): number {
  return ks(sorted, (x) => (x <= 0 ? 0 : normalCdf(Math.log(x), mu, sigma)));
}
function ksTriangular(sorted: number[], a: number, c: number, b: number): number {
  return ks(sorted, (x) => triCdf(x, a, c, b));
}

function ks(sorted: number[], cdf: (x: number) => number): number {
  let d = 0;
  const n = sorted.length;
  for (let i = 0; i < n; i++) {
    const f = cdf(sorted[i]);
    d = Math.max(d, Math.abs(f - i / n), Math.abs((i + 1) / n - f));
  }
  return d;
}

function normalCdf(x: number, m: number, sd: number): number {
  const z = (x - m) / (sd * Math.SQRT2);
  // erf approximation
  const sign = z < 0 ? -1 : 1;
  const ax = Math.abs(z);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

function triCdf(x: number, a: number, c: number, b: number): number {
  if (x <= a) return 0;
  if (x >= b) return 1;
  if (x <= c) return ((x - a) ** 2) / ((b - a) * (c - a || 1e-9));
  return 1 - ((b - x) ** 2) / ((b - a) * (b - c || 1e-9));
}

export interface BacktestReport {
  train: number;
  test: number;
  modelMae: number;
  naiveMae: number;
  bias: number;
  rows: { index: number; predicted: number; actual: number; naive: number }[];
}

/** Walk forward: fit the mean of the past, predict the next point, compare with a naive last-value baseline. */
export function backtest(values: number[], train = 8): BacktestReport {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < train + 3) throw new Error("Need more history than the training window.");
  const rows: BacktestReport["rows"] = [];
  for (let i = train; i < xs.length; i++) {
    const past = xs.slice(0, i);
    const predicted = mean(past.slice(-train));
    const naive = xs[i - 1];
    rows.push({ index: i, predicted, actual: xs[i], naive });
  }
  const modelMae = mean(rows.map((r) => Math.abs(r.predicted - r.actual)));
  const naiveMae = mean(rows.map((r) => Math.abs(r.naive - r.actual)));
  const bias = mean(rows.map((r) => r.predicted - r.actual));
  return { train, test: rows.length, modelMae, naiveMae, bias, rows };
}

export interface VoiReport {
  expectedWithoutInfo: number;
  expectedWithPerfectInfo: number;
  evpi: number;
  note: string;
}

/**
 * Value of perfect information for a yes/no choice.
 * Decision: proceed if the base-case primary meets the goal, else do not.
 * Perfect information: in each simulated world, take the better of proceed vs skip (skip scores 0).
 */
export function valueOfInformation(model: DaycastModel, seed: number, trials: number): VoiReport {
  const result = runSimulation(model, { trials, seed, playback: false });
  const goal = result.primary.goal ?? 0;
  const proceed = result.primary.mean >= goal;
  const without = proceed ? result.primary.mean - goal : 0;
  let withInfo = 0;
  for (const sample of result.primary.samples) {
    withInfo += Math.max(0, sample - goal);
  }
  withInfo /= result.primary.samples.length;
  const evpi = Math.max(0, withInfo - without);
  return {
    expectedWithoutInfo: without,
    expectedWithPerfectInfo: withInfo,
    evpi,
    note:
      evpi < Math.abs(result.primary.mean) * 0.02
        ? "Knowing the uncertain inputs exactly would barely change the decision. Spend the time on the decision, not on more measurement."
        : "Perfect information would change the payoff. Measuring the top driver is worth considering before you commit.",
  };
}

export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length);
  if (lines.length < 2) throw new Error("The CSV needs a header row and at least one data row.");
  if (lines.length > 5001) throw new Error("CSV uploads are limited to 5,000 rows.");
  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });
  return { headers, rows };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}
