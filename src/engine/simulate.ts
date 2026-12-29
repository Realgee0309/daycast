import { distMean, invCdf } from "./distributions";
import { evalFormula, parseFormula, type Expr } from "./formula";
import { histogram, mean, quantile, sortedCopy, spearman } from "./math";
import { latinHypercube, sampleCorrelated } from "./correlation";
import { hashSeed, mulberry32 } from "./rng";
import { runOperations, type TraceEvent } from "./des";
import { dayFromScope, simulateAgentDay, type DayFrame } from "./agents";
import { assertModel, type DaycastModel } from "./model";

export interface TrialRecord {
  inputs: Record<string, number>;
  values: Record<string, number>;
}

export interface OutputSummary {
  id: string;
  label: string;
  mean: number;
  sd: number;
  p10: number;
  p50: number;
  p90: number;
  min: number;
  max: number;
  probGoal: number | null;
  goal: number | null;
  histogram: { edges: number[]; counts: number[] };
  samples: number[];
}

export interface SensitivityRow {
  inputId: string;
  label: string;
  correlation: number;
}

export interface SimulationResult {
  seed: number;
  trials: number;
  outputs: OutputSummary[];
  primary: OutputSummary;
  sensitivity: SensitivityRow[];
  recommendation: Recommendation;
  playback: TraceEvent[];
  day: DayFrame[];
  plain: string[];
  elapsedMs: number;
}

export interface Recommendation {
  headline: string;
  detail: string;
  action: string;
}

export interface RunOptions {
  trials: number;
  seed: number;
  /** Override fixed decision values for scenario comparison. */
  overrides?: Record<string, number>;
  latinHypercube?: boolean;
  playback?: boolean;
}

export function runSimulation(model: DaycastModel, options: RunOptions): SimulationResult {
  const started = Date.now();
  assertModel(model);
  const trials = Math.max(20, Math.min(20000, Math.round(options.trials)));
  const seed = options.seed >>> 0;
  const compiled = model.calculations.map((step) => ({ id: step.id, expr: parseFormula(step.formula) }));
  const inputIds = model.inputs.map((i) => i.id);
  const specs = Object.fromEntries(model.inputs.map((i) => [i.id, i.dist]));
  const rng = mulberry32(seed);

  const useLhs = options.latinHypercube !== false && model.correlations.length === 0;
  const lhs = useLhs ? latinHypercube(trials, inputIds.length, rng) : null;

  const columns: Record<string, number[]> = {};
  for (const id of inputIds) columns[id] = [];
  for (const step of model.calculations) columns[step.id] = [];

  let playback: TraceEvent[] = [];
  let day: DayFrame[] = [];

  for (let t = 0; t < trials; t++) {
    const scope: Record<string, number> = {};
    if (model.correlations.length) {
      const draw = sampleCorrelated(inputIds, specs, model.correlations, mulberry32(hashSeed(seed, t + 1)));
      Object.assign(scope, draw);
    } else if (lhs) {
      inputIds.forEach((id, d) => {
        scope[id] = invCdf(specs[id], lhs[t][d]);
      });
    } else {
      for (const id of inputIds) scope[id] = invCdf(specs[id], rng());
    }
    if (options.overrides) {
      for (const [k, v] of Object.entries(options.overrides)) {
        if (k in scope) scope[k] = v;
      }
    }
    applyFx(model, scope, mulberry32(hashSeed(seed, 100000 + t)));
    convertCurrencies(model, scope);

    if (model.operations) {
      const ops = runOperations(scope, model.operations, hashSeed(seed, 5000 + t), Boolean(options.playback && t === 0));
      scope.ops_served = ops.served;
      scope.ops_lost = ops.lostSales;
      scope.ops_wait = ops.queue.avgWaitMinutes;
      scope.ops_balked = ops.queue.balked;
      scope.ops_stockouts = ops.inventory.stockouts;
      scope.ops_utilization = ops.queue.utilization;
      if (options.playback && t === 0) {
        playback = [...ops.queue.trace, ...ops.inventory.trace];
        day = dayFromScope(
          scope,
          hashSeed(seed, 808),
          { open: model.operations.openHour, close: model.operations.closeHour },
          model.operations,
        ).frames;
      }
    } else if (options.playback && t === 0) {
      day = simulateAgentDay({
        arrivalRatePerHour: Math.max(1, (scope.customers ?? 40) / 10),
        serviceMinutes: 6,
        servers: 2,
        openHour: 8,
        closeHour: 18,
        patienceMinutes: 12,
        stockStart: 200,
        unitsPerSale: 1,
        spend: scope.basket ?? 400,
        seed: hashSeed(seed, 909),
      }).frames;
    }

    for (const step of compiled) {
      scope[step.id] = evalFormula(step.expr, scope);
    }
    if (options.playback && t === 0 && playback.length === 0) {
      playback = model.inputs.slice(0, 8).map((input, index) => ({
        t: index,
        kind: "arrive" as const,
        queue: 0,
        busy: 0,
        note: `${input.label}: ${scope[input.id].toFixed(2)}`,
      }));
      for (const step of model.calculations) {
        playback.push({
          t: playback.length,
          kind: "leave",
          queue: 0,
          busy: 0,
          note: `${step.label}: ${scope[step.id].toFixed(2)}`,
        });
      }
    }
    for (const key of Object.keys(columns)) columns[key].push(scope[key]);
  }

  const outputs = model.outputs.map((spec) => summarize(spec.id, spec.label, columns[spec.id] ?? [], spec.goal ?? null));
  const primary = outputs.find((o) => o.id === model.primaryOutput) ?? outputs[0];
  const primarySpec = model.outputs.find((o) => o.id === primary.id);
  const sensitivity = model.inputs
    .map((input) => ({
      inputId: input.id,
      label: input.label,
      correlation: spearman(columns[input.id], columns[primary.id] ?? []),
    }))
    .sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));

  const recommendation = recommend(model, primary, sensitivity, primarySpec?.higherIsBetter ?? true);
  const plain = plainLanguage(model, primary, sensitivity, recommendation);

  return {
    seed,
    trials,
    outputs,
    primary,
    sensitivity,
    recommendation,
    playback,
    day,
    plain,
    elapsedMs: Date.now() - started,
  };
}

function convertCurrencies(model: DaycastModel, scope: Record<string, number>) {
  for (const input of model.inputs) {
    if (!input.currency || input.currency === model.currency) continue;
    const rate = scope[`fx_${input.currency}_${model.currency}`];
    if (rate && Number.isFinite(rate)) scope[input.id] *= rate;
  }
}

function applyFx(model: DaycastModel, scope: Record<string, number>, rng: () => number) {
  if (!model.fx?.length) return;
  for (const fx of model.fx) {
    let rate = fx.rate;
    if (model.simulateFx && fx.vol && fx.vol > 0) {
      const u = Math.max(rng(), 1e-12);
      const v = Math.max(rng(), 1e-12);
      const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      // One horizon shock. vol is a fractional move, not a live market quote.
      rate = fx.rate * Math.exp(-0.5 * fx.vol * fx.vol + fx.vol * z);
    }
    scope[`fx_${fx.from}_${fx.to}`] = rate;
  }
}

function summarize(id: string, label: string, samples: number[], goal: number | null): OutputSummary {
  const sorted = sortedCopy(samples);
  const m = mean(samples);
  let ss = 0;
  for (const x of samples) ss += (x - m) * (x - m);
  const sd = samples.length > 1 ? Math.sqrt(ss / (samples.length - 1)) : 0;
  const probGoal = goal == null ? null : samples.filter((x) => x >= goal).length / samples.length;
  return {
    id,
    label,
    mean: m,
    sd,
    p10: quantile(sorted, 0.1),
    p50: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    min: sorted[0] ?? Number.NaN,
    max: sorted[sorted.length - 1] ?? Number.NaN,
    probGoal,
    goal,
    histogram: histogram(samples, 18),
    samples,
  };
}

function recommend(
  model: DaycastModel,
  primary: OutputSummary,
  sensitivity: SensitivityRow[],
  higherIsBetter: boolean,
): Recommendation {
  const top = sensitivity[0];
  const odds = primary.probGoal;
  const goalText = model.outputs.find((o) => o.id === primary.id)?.goalLabel ?? "the goal";
  if (odds != null && odds >= 0.75) {
    return {
      headline: `The odds favor going ahead.`,
      detail: `About ${pct(odds)} of simulated runs meet ${goalText}. The middle result is ${fmt(primary.p50)}.`,
      action: top
        ? `Keep an eye on ${top.label}. It moves the result more than the other inputs.`
        : "The inputs you entered already support the goal.",
    };
  }
  if (odds != null && odds >= 0.45) {
    return {
      headline: `This is close. A small change could tip it.`,
      detail: `About ${pct(odds)} of simulated runs meet ${goalText}. One weak month is still common: the low end of the usual range is ${fmt(primary.p10)}.`,
      action: top
        ? `Test a change to ${top.label} before you commit. It is the strongest driver of ${primary.label}.`
        : "Compare a cautious scenario with the base case before you commit.",
    };
  }
  if (odds != null) {
    return {
      headline: `The current plan often misses ${goalText}.`,
      detail: `Only about ${pct(odds)} of simulated runs meet it. The middle result is ${fmt(primary.p50)}.`,
      action: top
        ? `${higherIsBetter ? "Raise" : "Lower"} the chance of success by changing ${top.label}, then run the comparison again.`
        : "Change the plan and compare the new odds with this run.",
    };
  }
  return {
    headline: `${primary.label} usually lands near ${fmt(primary.p50)}.`,
    detail: `In most runs it falls between ${fmt(primary.p10)} and ${fmt(primary.p90)}.`,
    action: top ? `${top.label} is the input that moves this result the most.` : "Add a goal to see the odds of hitting it.",
  };
}

function plainLanguage(
  model: DaycastModel,
  primary: OutputSummary,
  sensitivity: SensitivityRow[],
  recommendation: Recommendation,
): string[] {
  const lines = [
    recommendation.headline,
    `Out of ${primary.samples.length} simulated runs, the middle ${primary.label.toLowerCase()} is ${fmt(primary.p50)}.`,
    `A cautious reading (bad luck, still plausible) is ${fmt(primary.p10)}. A strong reading is ${fmt(primary.p90)}.`,
  ];
  if (primary.probGoal != null) {
    lines.push(`The goal is met in about ${pct(primary.probGoal)} of runs. These are model odds, not a promise.`);
  }
  if (sensitivity[0]) {
    lines.push(`${sensitivity[0].label} is the input most tied to the result.`);
  }
  lines.push(recommendation.action);
  if (model.sample) lines.push("This run uses a sample template. Replace the numbers with your own before you decide.");
  return lines;
}

export function pct(p: number): string {
  return `${Math.round(p * 100)}%`;
}

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (abs >= 10) return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function baseCase(model: DaycastModel): Record<string, number> {
  const scope: Record<string, number> = {};
  for (const input of model.inputs) scope[input.id] = distMean(input.dist);
  for (const step of model.calculations) scope[step.id] = evalFormula(parseFormula(step.formula), scope);
  return scope;
}

export type { Expr };
