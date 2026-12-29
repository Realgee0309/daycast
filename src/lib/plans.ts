export type PlanId = "free" | "studio" | "team";

export interface Plan {
  id: PlanId;
  name: string;
  monthlyUsd: number;
  models: number;
  trials: number;
  seats: number;
  advanced: boolean;
}

export const PLANS: Record<PlanId, Plan> = {
  free: { id: "free", name: "Free", monthlyUsd: 0, models: 3, trials: 800, seats: 1, advanced: false },
  studio: { id: "studio", name: "Studio", monthlyUsd: 12, models: 40, trials: 4000, seats: 3, advanced: true },
  team: { id: "team", name: "Team", monthlyUsd: 29, models: 200, trials: 10000, seats: 12, advanced: true },
};

/** Fixed list prices set for each currency. These are not converted from a sample exchange rate. */
export const PLAN_PRICES: Record<string, { studio: number; team: number }> = {
  USD: { studio: 12, team: 29 },
  KES: { studio: 1500, team: 3600 },
  NGN: { studio: 18000, team: 42000 },
  EUR: { studio: 11, team: 27 },
  GBP: { studio: 10, team: 24 },
  UGX: { studio: 45000, team: 110000 },
  TZS: { studio: 30000, team: 72000 },
  ZAR: { studio: 220, team: 520 },
  INR: { studio: 999, team: 2399 },
  CAD: { studio: 16, team: 39 },
  AUD: { studio: 18, team: 44 },
};

export function planOf(id: string | null | undefined): Plan {
  if (id === "studio" || id === "team") return PLANS[id];
  return PLANS.free;
}

export function priceFor(currency: string, plan: "studio" | "team"): { currency: string; amount: number } {
  const code = PLAN_PRICES[currency] ? currency : "USD";
  return { currency: code, amount: PLAN_PRICES[code][plan] };
}
