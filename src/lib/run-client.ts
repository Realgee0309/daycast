import { runSimulation, type RunOptions, type SimulationResult } from "@/engine/simulate";
import type { DaycastModel } from "@/engine/model";

/** Run trials off the main thread when the browser can host a worker. */
export function runSimulationAsync(model: DaycastModel, options: RunOptions): Promise<SimulationResult> {
  if (typeof Worker === "undefined") return Promise.resolve(runSimulation(model, options));
  return new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(new URL("../workers/sim.worker.ts", import.meta.url));
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      try {
        resolve(runSimulation(model, options));
      } catch (error) {
        reject(error);
      }
    }, 20000);
    worker.onmessage = (event: MessageEvent<{ result?: SimulationResult; error?: string }>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      if (event.data.error || !event.data.result) {
        try {
          resolve(runSimulation(model, options));
        } catch (error) {
          reject(error);
        }
        return;
      }
      resolve(event.data.result);
    };
    worker.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      try {
        resolve(runSimulation(model, options));
      } catch (error) {
        reject(error);
      }
    };
    worker.postMessage({ model, options });
  });
}
