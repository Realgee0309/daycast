import { TEMPLATES, templateById } from "../src/engine/templates";
import { distMean } from "../src/engine/distributions";
import { runSimulation } from "../src/engine/simulate";
import type { DaycastModel } from "../src/engine/model";

const root = document.getElementById("app")!;
let model: DaycastModel = templateById("shop")!;

function render(resultHtml = "") {
  root.innerHTML = `
    <h1>Daycast</h1>
    <p>On this phone, templates run without a server. Sample numbers are labeled. An account on the website is separate.</p>
    <div class="banner">Sample template. Replace these figures with your own before you decide.</div>
    <label>Template</label>
    <select id="template">${TEMPLATES.map((t) => `<option value="${t.templateId}" ${t.templateId === model.templateId ? "selected" : ""}>${t.name}</option>`).join("")}</select>
    ${model.inputs.map((input) => `
      <label>${input.label}</label>
      <input data-id="${input.id}" type="number" value="${center(input)}" />
    `).join("")}
    <button id="run">Run simulation</button>
    <div id="out">${resultHtml}</div>
  `;
  root.querySelector("#template")!.addEventListener("change", (event) => {
    const id = (event.target as HTMLSelectElement).value;
    model = templateById(id)!;
    render();
  });
  root.querySelectorAll("input[data-id]").forEach((node) => {
    node.addEventListener("change", (event) => {
      const inputEl = event.target as HTMLInputElement;
      const input = model.inputs.find((item) => item.id === inputEl.dataset.id);
      if (!input) return;
      const value = Number(inputEl.value);
      if (input.dist.kind === "fixed") input.dist.value = value;
      else if (input.dist.mode != null) input.dist.mode = value;
      else if (input.dist.median != null) input.dist.median = value;
      else if (input.dist.mean != null) input.dist.mean = value;
      model.sample = true;
    });
  });
  root.querySelector("#run")!.addEventListener("click", () => {
    const result = runSimulation(model, { trials: model.operations ? 80 : 300, seed: 2026, playback: true });
    const chance = result.primary.probGoal == null ? "—" : `${Math.round(result.primary.probGoal * 100)}%`;
    render(`<div class="card"><p class="odds">${result.recommendation.headline}</p><p>${result.recommendation.detail}</p><p>${result.recommendation.action}</p><p>Middle ${result.primary.label}: ${result.primary.p50.toFixed(1)}. Chance of the goal: ${chance}.</p><p>${result.playback[0]?.note ?? ""}</p></div>`);
  });
}

function center(input: DaycastModel["inputs"][number]) {
  if (input.dist.kind === "fixed") return input.dist.value ?? 0;
  if (input.dist.mode != null) return input.dist.mode;
  if (input.dist.median != null) return input.dist.median;
  if (input.dist.mean != null) return input.dist.mean;
  return distMean(input.dist);
}

render();
