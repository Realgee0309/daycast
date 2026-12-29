import { runSimulation, type RunOptions, type SimulationResult } from "./simulate";
import type { DaycastModel } from "./model";

export function runInProcess(model: DaycastModel, options: RunOptions): SimulationResult {
  return runSimulation(model, options);
}
