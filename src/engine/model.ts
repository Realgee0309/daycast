import { validateDist, type DistSpec } from "./distributions";
import { formulaIds, parseFormula, FormulaError } from "./formula";
import type { CorrPair } from "./correlation";

export const CURRENCIES = ["KES", "USD", "NGN", "EUR", "GBP", "UGX", "TZS", "ZAR", "INR", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface ModelInput {
  id: string;
  label: string;
  unit?: string;
  currency?: string;
  help?: string;
  dist: DistSpec;
  /** Decision inputs can be searched by the optimizer. */
  decision?: boolean;
  decisionMin?: number;
  decisionMax?: number;
  decisionStep?: number;
}

export interface CalcStep {
  id: string;
  label: string;
  formula: string;
}

export interface OutputSpec {
  id: string;
  label: string;
  /** Higher is better, except cash shortfalls and waits. */
  higherIsBetter: boolean;
  currency?: boolean;
  /** Goal used in plain-language odds, e.g. profit above 0. */
  goal?: number;
  goalLabel?: string;
}

export interface FxSpec {
  /** Quote currency per 1 unit of `from`, entered by the user or labeled as sample. */
  from: string;
  to: string;
  rate: number;
  /** Annualized volatility used only when simulateFx is on. */
  vol?: number;
}

export interface OperationsSpec {
  /** Mean arrivals per hour. May be an input id. */
  arrivalRate: string;
  /** Mean service minutes. May be an input id. */
  serviceMinutes: string;
  servers: string;
  openHour: number;
  closeHour: number;
  /** Customers leave if the queue is already this long. 0 means never balk. */
  balkAt: string;
  stockStart: string;
  reorderPoint: string;
  reorderQty: string;
  leadHours: string;
  /** Units consumed per served customer. */
  unitsPerSale: string;
  days: number;
}

export interface DaycastModel {
  version: 1;
  name: string;
  summary: string;
  templateId?: string;
  currency: string;
  horizonLabel: string;
  inputs: ModelInput[];
  correlations: CorrPair[];
  calculations: CalcStep[];
  outputs: OutputSpec[];
  primaryOutput: string;
  operations?: OperationsSpec;
  fx?: FxSpec[];
  simulateFx?: boolean;
  /** Sample models shipped with the product are labeled in the UI. */
  sample?: boolean;
}

export interface ModelIssue {
  path: string;
  message: string;
}

const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function validateModel(model: DaycastModel): ModelIssue[] {
  const issues: ModelIssue[] = [];
  if (!model || model.version !== 1) issues.push({ path: "version", message: "This model format is not supported." });
  if (!model.name?.trim()) issues.push({ path: "name", message: "Give the model a name." });
  if (!model.currency) issues.push({ path: "currency", message: "Choose a currency." });
  if (!Array.isArray(model.inputs) || model.inputs.length === 0) {
    issues.push({ path: "inputs", message: "Add at least one input." });
    return issues;
  }
  if (model.inputs.length > 40) issues.push({ path: "inputs", message: "A model can have at most 40 inputs." });
  const ids = new Set<string>();
  for (const input of model.inputs) {
    if (!ID.test(input.id)) issues.push({ path: input.id, message: "Input names must be letters, numbers, or underscores." });
    if (ids.has(input.id)) issues.push({ path: input.id, message: "Two inputs share the same name." });
    ids.add(input.id);
    const distIssue = validateDist(input.dist);
    if (distIssue) issues.push({ path: input.id, message: distIssue });
  }
  const known = new Set(ids);
  if (model.operations) {
    for (const id of ["ops_served", "ops_lost", "ops_wait", "ops_balked", "ops_stockouts", "ops_utilization"]) known.add(id);
  }
  for (const fx of model.fx ?? []) known.add(`fx_${fx.from}_${fx.to}`);
  for (const step of model.calculations ?? []) {
    if (!ID.test(step.id)) issues.push({ path: step.id, message: "Calculation names must be simple identifiers." });
    if (known.has(step.id)) issues.push({ path: step.id, message: "A calculation reuses an input name." });
    try {
      const expr = parseFormula(step.formula);
      for (const name of formulaIds(expr)) {
        if (!known.has(name)) issues.push({ path: step.id, message: `“${step.label}” uses “${name}”, which is not defined yet.` });
      }
    } catch (err) {
      issues.push({ path: step.id, message: err instanceof FormulaError ? err.message : "That formula could not be read." });
    }
    known.add(step.id);
  }
  if (!model.outputs?.length) issues.push({ path: "outputs", message: "Choose at least one result to watch." });
  for (const output of model.outputs ?? []) {
    if (!known.has(output.id)) issues.push({ path: output.id, message: `Result “${output.label}” is not calculated.` });
  }
  if (model.primaryOutput && !model.outputs?.some((o) => o.id === model.primaryOutput)) {
    issues.push({ path: "primaryOutput", message: "The main result must be one of the outputs." });
  }
  for (const pair of model.correlations ?? []) {
    if (!ids.has(pair.a) || !ids.has(pair.b)) issues.push({ path: "correlations", message: "A correlation names a missing input." });
  }
  if (model.operations) {
    const refs = [
      model.operations.arrivalRate,
      model.operations.serviceMinutes,
      model.operations.servers,
      model.operations.balkAt,
      model.operations.stockStart,
      model.operations.reorderPoint,
      model.operations.reorderQty,
      model.operations.leadHours,
      model.operations.unitsPerSale,
    ];
    for (const ref of refs) {
      if (!known.has(ref) && !Number.isFinite(Number(ref))) {
        issues.push({ path: "operations", message: `Operations refer to “${ref}”, which is not in the model.` });
      }
    }
    if (model.operations.closeHour <= model.operations.openHour) {
      issues.push({ path: "operations", message: "Closing time must be after opening time." });
    }
  }
  for (const fx of model.fx ?? []) {
    if (!(fx.rate > 0)) issues.push({ path: "fx", message: "An exchange rate must be positive." });
  }
  return issues;
}

export function assertModel(model: DaycastModel): void {
  const issues = validateModel(model);
  if (issues.length) throw new Error(issues[0].message);
}
