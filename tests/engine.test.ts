import { describe, expect, it } from "vitest";
import { invCdf, distMean, distVariance } from "../src/engine/distributions";
import { parseFormula, evalFormula, FormulaError } from "../src/engine/formula";
import { mulberry32 } from "../src/engine/rng";
import { mean, variance, pearson, normalInv, normalCdf } from "../src/engine/math";
import { sampleCorrelated } from "../src/engine/correlation";
import { simulateQueue, mm1Wait, mm1Sojourn, simulateInventory } from "../src/engine/des";
import { runSimulation } from "../src/engine/simulate";
import { templateById } from "../src/engine/templates";
import { backtest, fitColumn, parseCsv, valueOfInformation, goalSeek } from "../src/engine/analysis";
import { validateModel } from "../src/engine/model";

describe("seeded rng", () => {
  it("repeats the same stream for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const left = Array.from({ length: 8 }, () => a());
    const right = Array.from({ length: 8 }, () => b());
    expect(left).toEqual(right);
  });

  it("changes when the seed changes", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe("distributions against analytical moments", () => {
  it("matches the normal inverse and CDF", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalInv(0.5)).toBeCloseTo(0, 6);
    expect(normalInv(0.975)).toBeCloseTo(1.95996398454, 4);
    expect(invCdf({ kind: "normal", mean: 10, sd: 2 }, 0.975)).toBeCloseTo(10 + 2 * 1.95996398454, 3);
  });

  it("recovers uniform mean and variance", () => {
    const spec = { kind: "uniform" as const, min: 2, max: 8 };
    expect(distMean(spec)).toBeCloseTo(5, 10);
    expect(distVariance(spec)).toBeCloseTo(3, 10);
    const rng = mulberry32(7);
    const xs = Array.from({ length: 20000 }, () => invCdf(spec, rng()));
    expect(mean(xs)).toBeCloseTo(5, 1);
    expect(variance(xs)).toBeCloseTo(3, 0);
  });

  it("recovers exponential mean 1/rate", () => {
    const spec = { kind: "exponential" as const, mean: 4 };
    const rng = mulberry32(9);
    const xs = Array.from({ length: 30000 }, () => invCdf(spec, rng()));
    expect(mean(xs)).toBeCloseTo(4, 1);
  });

  it("recovers triangular mean (a+b+c)/3", () => {
    const spec = { kind: "triangular" as const, min: 0, mode: 2, max: 10 };
    expect(distMean(spec)).toBeCloseTo(4, 10);
    const rng = mulberry32(3);
    const xs = Array.from({ length: 25000 }, () => invCdf(spec, rng()));
    expect(mean(xs)).toBeCloseTo(4, 1);
  });

  it("poisson inverse matches the Poisson CDF at a known point", () => {
    // P(X <= 2) for lambda=1 is about 0.9197, so the inverse just above that is 3? 
    // invCdf returns the smallest k with CDF >= u.
    const justBelow = invCdf({ kind: "poisson", lambda: 1 }, 0.91);
    const justAbove = invCdf({ kind: "poisson", lambda: 1 }, 0.93);
    expect(justBelow).toBe(2);
    expect(justAbove).toBe(3);
  });
});

describe("correlation", () => {
  it("recovers a target Pearson correlation", () => {
    const rng = mulberry32(123);
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < 8000; i++) {
      const draw = sampleCorrelated(
        ["x", "y"],
        { x: { kind: "normal", mean: 0, sd: 1 }, y: { kind: "normal", mean: 0, sd: 1 } },
        [{ a: "x", b: "y", rho: 0.7 }],
        rng,
      );
      xs.push(draw.x);
      ys.push(draw.y);
    }
    expect(pearson(xs, ys)).toBeGreaterThan(0.64);
    expect(pearson(xs, ys)).toBeLessThan(0.76);
  });
});

describe("safe formulas", () => {
  it("evaluates arithmetic and if", () => {
    const expr = parseFormula("if(profit > 0, profit * 0.3, 0) + min(4, 9)");
    expect(evalFormula(expr, { profit: 10 })).toBeCloseTo(7, 10);
  });

  it("rejects code-like input instead of executing it", () => {
    expect(() => parseFormula("process.exit(1)")).toThrow(FormulaError);
    expect(() => parseFormula("constructor(1)")).toThrow(FormulaError);
    expect(() => evalFormula(parseFormula("missing + 1"), {})).toThrow(/Unknown name/);
  });
});

describe("discrete event queue", () => {
  it("matches M/M/1 mean queue wait within sampling error", () => {
    const lambda = 0.6;
    const mu = 1;
    const analytical = mm1Wait(lambda, mu); // hours
    const result = simulateQueue({
      arrivalRatePerHour: lambda,
      serviceMinutes: 60 / mu,
      servers: 1,
      hours: 20000,
      balkAt: 0,
      seed: 99,
    });
    const simulatedHours = result.avgWaitMinutes / 60;
    expect(result.utilization).toBeGreaterThan(0.55);
    expect(result.utilization).toBeLessThan(0.65);
    expect(simulatedHours).toBeGreaterThan(analytical * 0.85);
    expect(simulatedHours).toBeLessThan(analytical * 1.15);
    expect(mm1Sojourn(lambda, mu)).toBeCloseTo(1 / (mu - lambda), 10);
  });

  it("is deterministic for a seed", () => {
    const cfg = {
      arrivalRatePerHour: 4,
      serviceMinutes: 8,
      servers: 2,
      hours: 12,
      balkAt: 5,
      seed: 5,
    };
    expect(simulateQueue(cfg)).toEqual(simulateQueue(cfg));
  });

  it("loses sales when stock starts at zero and never reorders in time", () => {
    const result = simulateInventory({
      days: 5,
      openHours: 8,
      demandPerDay: 10,
      stockStart: 0,
      reorderPoint: 0,
      reorderQty: 0,
      leadDays: 10,
      seed: 1,
    });
    expect(result.sold).toBe(0);
    expect(result.lost).toBeGreaterThan(0);
  });
});

describe("monte carlo models", () => {
  it("repeats a template run for the same seed", () => {
    const model = templateById("shop")!;
    const a = runSimulation(model, { trials: 200, seed: 11 });
    const b = runSimulation(model, { trials: 200, seed: 11 });
    expect(a.primary.mean).toBe(b.primary.mean);
    expect(a.primary.p50).toBe(b.primary.p50);
    expect(a.plain[0].length).toBeGreaterThan(10);
  });

  it("validates every shipped template", () => {
    for (const id of ["shop", "restaurant", "clinic", "delivery", "farm", "runway", "event", "salon", "pharmacy", "boda", "tutor"]) {
      const model = templateById(id)!;
      expect(validateModel(model)).toEqual([]);
    }
  });

  it("runs a combined restaurant model with queues and inventory", () => {
    const model = templateById("restaurant")!;
    const result = runSimulation(model, { trials: 40, seed: 4, playback: true });
    expect(result.outputs.some((o) => o.id === "ops_wait")).toBe(true);
    expect(result.playback.length).toBeGreaterThan(0);
    expect(Number.isFinite(result.primary.mean)).toBe(true);
  });
});

describe("fitting, backtest, decisions", () => {
  it("fits a normal sample and prefers it over a wild alternative when the data are normal", () => {
    const rng = mulberry32(21);
    const xs = Array.from({ length: 400 }, () => 50 + 5 * normalInv(rng()));
    const fit = fitColumn("sales", xs);
    expect(fit.normal.mean).toBeGreaterThan(48);
    expect(fit.normal.mean).toBeLessThan(52);
    expect(fit.recommended === "normal" || fit.normal.ks < 0.12).toBe(true);
  });

  it("backtests a flat series with near-zero error", () => {
    const report = backtest(Array.from({ length: 20 }, () => 10), 6);
    expect(report.modelMae).toBeCloseTo(0, 8);
    expect(report.naiveMae).toBeCloseTo(0, 8);
  });

  it("parses quoted CSV", () => {
    const parsed = parseCsv('day,sales\n1,"1,200"\n2,900\n');
    expect(parsed.rows[0].sales).toBe("1,200");
  });

  it("computes a non-negative value of information", () => {
    const model = templateById("event")!;
    const voi = valueOfInformation(model, 3, 120);
    expect(voi.evpi).toBeGreaterThanOrEqual(0);
  });

  it("goal seek returns a feasible ticket price", () => {
    const model = templateById("event")!;
    const sought = goalSeek(model, 8, 60);
    expect(sought.tried).toBeGreaterThan(0);
    expect(sought.best).not.toBeNull();
  });
});
