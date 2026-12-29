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
  free: { id: "free", name: "Free", monthlyUsd: 0, models: 3, trials: 400, seats: 1, advanced: false },
  studio: { id: "studio", name: "Studio", monthlyUsd: 12, models: 40, trials: 2500, seats: 3, advanced: true },
  team: { id: "team", name: "Team", monthlyUsd: 29, models: 200, trials: 6000, seats: 12, advanced: true },
};

export function planOf(id: string | null | undefined): Plan {
  if (id === "studio" || id === "team") return PLANS[id];
  return PLANS.free;
}
