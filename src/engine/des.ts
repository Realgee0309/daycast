import { exponentialSample } from "./distributions";
import { hashSeed, mulberry32, type Rng } from "./rng";

export interface QueueConfig {
  arrivalRatePerHour: number;
  serviceMinutes: number;
  servers: number;
  hours: number;
  balkAt: number;
  seed: number;
  /** Record a short event log for playback. */
  trace?: boolean;
  traceLimit?: number;
}

export interface QueueResult {
  arrivals: number;
  served: number;
  balked: number;
  avgWaitMinutes: number;
  avgQueue: number;
  utilization: number;
  maxQueue: number;
  trace: TraceEvent[];
}

export interface TraceEvent {
  t: number;
  kind: "arrive" | "start" | "leave" | "balk" | "stockout" | "reorder" | "receive";
  queue: number;
  busy: number;
  stock?: number;
  note: string;
}

interface Ev {
  t: number;
  seq: number;
  kind: "arrive" | "done";
  server?: number;
}

/**
 * Multi-server queue with exponential arrivals and service (M/M/c), optional balking.
 * Event order is deterministic for a seed: time, then insertion order.
 */
export function simulateQueue(cfg: QueueConfig): QueueResult {
  const rng = mulberry32(cfg.seed >>> 0);
  const servers = Math.max(1, Math.round(cfg.servers));
  const horizon = Math.max(0.1, cfg.hours);
  const lambda = Math.max(0, cfg.arrivalRatePerHour);
  const serviceHours = Math.max(1 / 600, cfg.serviceMinutes / 60);
  const mu = 1 / serviceHours;

  const heap: Ev[] = [];
  let seq = 0;
  const push = (ev: Omit<Ev, "seq">) => {
    heap.push({ ...ev, seq: seq++ });
    heap.sort((a, b) => a.t - b.t || a.seq - b.seq);
  };

  if (lambda > 0) push({ t: exponentialSample(rng, 1 / lambda), kind: "arrive" });

  const queue: number[] = [];
  const busyUntil = new Array<number>(servers).fill(0);
  let busy = 0;
  let arrivals = 0;
  let served = 0;
  let balked = 0;
  let waitSum = 0;
  let areaQ = 0;
  let areaBusy = 0;
  let lastT = 0;
  let maxQueue = 0;
  const trace: TraceEvent[] = [];
  const limit = cfg.traceLimit ?? 80;

  const snapshot = (t: number, kind: TraceEvent["kind"], note: string) => {
    if (!cfg.trace || trace.length >= limit) return;
    trace.push({ t, kind, queue: queue.length, busy, note });
  };

  while (heap.length) {
    const ev = heap.shift()!;
    if (ev.t > horizon) break;
    areaQ += queue.length * (ev.t - lastT);
    areaBusy += busy * (ev.t - lastT);
    lastT = ev.t;

    if (ev.kind === "arrive") {
      arrivals++;
      const next = ev.t + (lambda > 0 ? exponentialSample(rng, 1 / lambda) : horizon + 1);
      if (next <= horizon) push({ t: next, kind: "arrive" });
      if (cfg.balkAt > 0 && queue.length >= cfg.balkAt && busy >= servers) {
        balked++;
        snapshot(ev.t, "balk", "A customer saw the line and left.");
        continue;
      }
      if (busy < servers) {
        const server = busyUntil.findIndex((until, idx) => until <= ev.t && idx < servers);
        const slot = server >= 0 ? server : 0;
        busy++;
        const done = ev.t + exponentialSample(rng, 1 / mu);
        busyUntil[slot] = done;
        push({ t: done, kind: "done", server: slot });
        served++;
        snapshot(ev.t, "start", "A customer started service with no wait.");
      } else {
        queue.push(ev.t);
        if (queue.length > maxQueue) maxQueue = queue.length;
        snapshot(ev.t, "arrive", "A customer joined the line.");
      }
    } else {
      busy = Math.max(0, busy - 1);
      if (queue.length) {
        const arrivedAt = queue.shift()!;
        waitSum += ev.t - arrivedAt;
        busy++;
        const slot = ev.server ?? 0;
        const done = ev.t + exponentialSample(rng, 1 / mu);
        busyUntil[slot] = done;
        push({ t: done, kind: "done", server: slot });
        served++;
        snapshot(ev.t, "leave", "A customer finished and the next person stepped up.");
      } else {
        snapshot(ev.t, "leave", "A customer finished and a server went free.");
      }
    }
  }
  if (lastT < horizon) {
    areaQ += queue.length * (horizon - lastT);
    areaBusy += busy * (horizon - lastT);
  }

  const waited = Math.max(0, served - (arrivals - balked - queue.length - served));
  void waited;
  return {
    arrivals,
    served,
    balked,
    avgWaitMinutes: served ? (waitSum / served) * 60 : 0,
    avgQueue: areaQ / horizon,
    utilization: areaBusy / (servers * horizon),
    maxQueue,
    trace,
  };
}

export interface InventoryConfig {
  days: number;
  openHours: number;
  demandPerDay: number;
  stockStart: number;
  reorderPoint: number;
  reorderQty: number;
  leadDays: number;
  seed: number;
  trace?: boolean;
}

export interface InventoryResult {
  sold: number;
  lost: number;
  stockouts: number;
  orders: number;
  endingStock: number;
  trace: TraceEvent[];
}

/** Daily demand is Poisson. A reorder arrives after a fixed lead time. */
export function simulateInventory(cfg: InventoryConfig): InventoryResult {
  const rng = mulberry32(cfg.seed >>> 0);
  let stock = Math.max(0, Math.round(cfg.stockStart));
  let onOrder = 0;
  let arriveDay = -1;
  let sold = 0;
  let lost = 0;
  let stockouts = 0;
  let orders = 0;
  const trace: TraceEvent[] = [];
  const days = Math.max(1, Math.round(cfg.days));

  for (let day = 1; day <= days; day++) {
    if (onOrder > 0 && day >= arriveDay) {
      stock += onOrder;
      if (cfg.trace && trace.length < 60) {
        trace.push({ t: day, kind: "receive", queue: 0, busy: 0, stock, note: `Delivery of ${onOrder} units arrived.` });
      }
      onOrder = 0;
    }
    const demand = poisson(rng, Math.max(0, cfg.demandPerDay));
    const filled = Math.min(stock, demand);
    const missed = demand - filled;
    stock -= filled;
    sold += filled;
    lost += missed;
    if (missed > 0) {
      stockouts++;
      if (cfg.trace && trace.length < 60) {
        trace.push({ t: day, kind: "stockout", queue: 0, busy: 0, stock, note: `${missed} sales lost because stock ran out.` });
      }
    }
    if (stock <= cfg.reorderPoint && onOrder === 0) {
      onOrder = Math.max(0, Math.round(cfg.reorderQty));
      arriveDay = day + Math.max(0, Math.round(cfg.leadDays));
      orders++;
      if (cfg.trace && trace.length < 60) {
        trace.push({ t: day, kind: "reorder", queue: 0, busy: 0, stock, note: `Reorder placed for ${onOrder} units.` });
      }
    }
  }
  return { sold, lost, stockouts, orders, endingStock: stock, trace };
}

function poisson(rng: Rng, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda < 30) {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= rng();
    } while (p > L);
    return k - 1;
  }
  // Normal approximation for large means, still seeded.
  const u = Math.max(rng(), 1e-12);
  const v = Math.max(rng(), 1e-12);
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
}

export interface OperationsRun {
  queue: QueueResult;
  inventory: InventoryResult;
  lostSales: number;
  served: number;
}

export function runOperations(
  scope: Record<string, number>,
  ops: {
    arrivalRate: string;
    serviceMinutes: string;
    servers: string;
    openHour: number;
    closeHour: number;
    balkAt: string;
    stockStart: string;
    reorderPoint: string;
    reorderQty: string;
    leadHours: string;
    unitsPerSale: string;
    days: number;
  },
  seed: number,
  trace = false,
): OperationsRun {
  const num = (ref: string) => (ref in scope ? scope[ref] : Number(ref));
  const hours = Math.max(1, ops.closeHour - ops.openHour);
  const days = Math.max(1, Math.round(ops.days));
  const queue = simulateQueue({
    arrivalRatePerHour: Math.max(0, num(ops.arrivalRate)),
    serviceMinutes: Math.max(0.2, num(ops.serviceMinutes)),
    servers: Math.max(1, num(ops.servers)),
    hours: hours * days,
    balkAt: Math.max(0, num(ops.balkAt)),
    seed: hashSeed(seed, 11),
    trace,
  });
  const units = Math.max(0, num(ops.unitsPerSale));
  const inventory = simulateInventory({
    days,
    openHours: hours,
    demandPerDay: (queue.served / days) * units,
    stockStart: num(ops.stockStart),
    reorderPoint: num(ops.reorderPoint),
    reorderQty: num(ops.reorderQty),
    leadDays: num(ops.leadHours) / Math.max(hours, 1),
    seed: hashSeed(seed, 29),
    trace,
  });
  const stockLimited = units > 0 ? inventory.sold / units : queue.served;
  const served = Math.min(queue.served, stockLimited);
  const lostSales = queue.balked + Math.max(0, queue.served - served) + inventory.lost / Math.max(units, 1e-9);
  return { queue, inventory, lostSales, served };
}

/** Analytical M/M/1 mean wait in queue, in the same time unit as 1/mu. */
export function mm1Wait(lambda: number, mu: number): number {
  if (lambda >= mu) return Number.POSITIVE_INFINITY;
  return lambda / (mu * (mu - lambda));
}

/** Analytical M/M/1 mean sojourn time. */
export function mm1Sojourn(lambda: number, mu: number): number {
  if (lambda >= mu) return Number.POSITIVE_INFINITY;
  return 1 / (mu - lambda);
}
