import { exponentialSample } from "./distributions";
import { hashSeed, mulberry32 } from "./rng";

export interface DayFrame {
  minute: number;
  queue: number;
  serving: number;
  stock: number;
  cash: number;
  arrived: number;
  left: number;
  served: number;
  note: string;
}

export interface AgentDayConfig {
  arrivalRatePerHour: number;
  serviceMinutes: number;
  servers: number;
  openHour: number;
  closeHour: number;
  patienceMinutes: number;
  stockStart: number;
  unitsPerSale: number;
  spend: number;
  seed: number;
}

export interface AgentDayResult {
  frames: DayFrame[];
  served: number;
  left: number;
  revenue: number;
  avgWait: number;
}

interface Customer {
  id: number;
  patience: number;
  arrived: number;
  spend: number;
}

interface Ev {
  t: number;
  seq: number;
  kind: "arrive" | "done" | "renege";
  server?: number;
  customer?: number;
}

/**
 * One open day. Each customer is an agent with their own patience and spend.
 * They join, wait, get served, or leave when the wait is too long or stock is gone.
 */
export function simulateAgentDay(cfg: AgentDayConfig): AgentDayResult {
  const rng = mulberry32(cfg.seed >>> 0);
  const servers = Math.max(1, Math.round(cfg.servers));
  const open = cfg.openHour * 60;
  const close = Math.max(open + 60, cfg.closeHour * 60);
  const lambda = Math.max(0.05, cfg.arrivalRatePerHour);
  const service = Math.max(1, cfg.serviceMinutes);
  const units = Math.max(0, cfg.unitsPerSale);
  const basePatience = Math.max(2, cfg.patienceMinutes);

  let stock = Math.max(0, cfg.stockStart);
  let cash = 0;
  let served = 0;
  let left = 0;
  let arrived = 0;
  let waitSum = 0;
  let seq = 0;
  let nextId = 1;

  const queue: Customer[] = [];
  const busyUntil = new Array<number>(servers).fill(open);
  const servingId = new Array<number>(servers).fill(0);
  const people = new Map<number, Customer>();
  const frames: DayFrame[] = [];
  const events: Ev[] = [];
  let lastNote = "Doors open.";

  const push = (ev: Omit<Ev, "seq">) => {
    events.push({ ...ev, seq: seq++ });
  };
  const pop = (): Ev | undefined => {
    if (!events.length) return undefined;
    let best = 0;
    for (let i = 1; i < events.length; i++) {
      if (events[i].t < events[best].t || (events[i].t === events[best].t && events[i].seq < events[best].seq)) best = i;
    }
    return events.splice(best, 1)[0];
  };

  const snap = (minute: number, note: string) => {
    lastNote = note;
    frames.push({
      minute: Math.round(minute * 10) / 10,
      queue: queue.length,
      serving: servingId.filter((id) => id > 0).length,
      stock: Math.round(stock * 100) / 100,
      cash: Math.round(cash * 100) / 100,
      arrived,
      left,
      served,
      note,
    });
  };

  const startService = (server: number, customer: Customer, now: number) => {
    const waited = Math.max(0, now - customer.arrived);
    waitSum += waited;
    if (units > 0) stock = Math.max(0, stock - units);
    cash += customer.spend;
    served++;
    const duration = Math.max(0.5, exponentialSample(rng, service));
    busyUntil[server] = now + duration;
    servingId[server] = customer.id;
    push({ t: busyUntil[server], kind: "done", server });
    snap(now, waited < 0.05 ? "A customer was served straight away." : "A waiting customer started being served.");
  };

  const freeServer = (now: number) => servingId.findIndex((id, i) => id === 0 && busyUntil[i] <= now + 1e-9);

  snap(open, "Doors open.");
  push({ t: open + exponentialSample(rng, 60 / lambda), kind: "arrive" });

  let guard = 0;
  while (events.length && guard++ < 20000) {
    const ev = pop()!;
    if (ev.t > close + 180) break;

    if (ev.kind === "arrive") {
      if (ev.t >= close) continue;
      arrived++;
      const customer: Customer = {
        id: nextId++,
        patience: Math.max(2, basePatience * (0.55 + rng() * 0.9)),
        arrived: ev.t,
        spend: Math.max(0, cfg.spend * (0.7 + rng() * 0.6)),
      };
      people.set(customer.id, customer);
      push({ t: ev.t + exponentialSample(rng, 60 / lambda), kind: "arrive" });

      if (units > 0 && stock < units) {
        left++;
        snap(ev.t, "A customer left because the shelf was empty.");
        continue;
      }
      const expectedWait = queue.length * (service / servers);
      if (queue.length > 0 && expectedWait > customer.patience) {
        left++;
        snap(ev.t, "A customer saw the line and left.");
        continue;
      }
      const server = freeServer(ev.t);
      if (server >= 0 && queue.length === 0) {
        startService(server, customer, ev.t);
      } else {
        queue.push(customer);
        push({ t: ev.t + customer.patience, kind: "renege", customer: customer.id });
        snap(ev.t, "A customer joined the line.");
      }
      continue;
    }

    if (ev.kind === "renege") {
      const idx = queue.findIndex((c) => c.id === ev.customer);
      if (idx < 0) continue;
      queue.splice(idx, 1);
      left++;
      snap(ev.t, "A waiting customer gave up and left.");
      continue;
    }

    const server = ev.server ?? 0;
    servingId[server] = 0;
    busyUntil[server] = ev.t;
    while (queue.length) {
      const customer = queue.shift()!;
      if (ev.t - customer.arrived > customer.patience) {
        left++;
        snap(ev.t, "A waiting customer gave up and left.");
        continue;
      }
      if (units > 0 && stock < units) {
        left++;
        snap(ev.t, "The next customer left because stock ran out.");
        continue;
      }
      startService(server, customer, ev.t);
      break;
    }
    if (servingId[server] === 0) snap(ev.t, "A server became free.");
  }

  snap(Math.min(close + 30, Math.max(close, busyUntil.reduce((m, t) => Math.max(m, t), close))), "The day closed.");
  const played = frames.length <= 180 ? frames : downsample(frames, 180);
  if (played[played.length - 1]?.note !== "The day closed.") {
    played.push({ ...frames[frames.length - 1], note: lastNote === "The day closed." ? "The day closed." : frames[frames.length - 1].note });
  }
  return {
    frames: played,
    served,
    left,
    revenue: cash,
    avgWait: served ? waitSum / served : 0,
  };
}

function downsample(frames: DayFrame[], limit: number): DayFrame[] {
  if (frames.length <= limit) return frames;
  const out: DayFrame[] = [frames[0]];
  const step = (frames.length - 1) / (limit - 1);
  for (let i = 1; i < limit - 1; i++) out.push(frames[Math.round(i * step)]);
  out.push(frames[frames.length - 1]);
  return out;
}

export function dayFromScope(
  scope: Record<string, number>,
  seed: number,
  hours: { open: number; close: number },
  ops?: {
    arrivalRate?: string;
    serviceMinutes?: string;
    servers?: string;
    stockStart?: string;
    unitsPerSale?: string;
  },
): AgentDayResult {
  const num = (key: string | undefined, fallback: number) => {
    if (!key) return fallback;
    if (Number.isFinite(Number(key)) && scope[key] == null) return Number(key);
    const value = scope[key];
    return Number.isFinite(value) ? value : fallback;
  };
  return simulateAgentDay({
    arrivalRatePerHour: num(ops?.arrivalRate, scope.arrivals ?? scope.customers ?? 8),
    serviceMinutes: num(ops?.serviceMinutes, scope.service ?? 12),
    servers: num(ops?.servers, scope.tables ?? scope.clinicians ?? scope.servers ?? 2),
    openHour: hours.open,
    closeHour: hours.close,
    patienceMinutes: scope.patience_min ?? 18,
    stockStart: num(ops?.stockStart, scope.stock ?? 80),
    unitsPerSale: num(ops?.unitsPerSale, scope.units ?? 1),
    spend: scope.spend ?? scope.basket ?? 400,
    seed: hashSeed(seed, 404),
  });
}
