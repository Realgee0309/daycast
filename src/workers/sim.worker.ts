import { runSimulation, type RunOptions } from "../engine/simulate";
import type { DaycastModel } from "../engine/model";

self.onmessage = (event: MessageEvent<{ model: DaycastModel; options: RunOptions }>) => {
  try {
    const result = runSimulation(event.data.model, event.data.options);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Simulation failed." });
  }
};
