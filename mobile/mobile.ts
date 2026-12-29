import { TEMPLATES, templateById } from "../src/engine/templates";
import { distMean } from "../src/engine/distributions";
import { runSimulation, type SimulationResult } from "../src/engine/simulate";
import { goalSeek, stressTest, valueOfInformation } from "../src/engine/analysis";
import { validateModel, type DaycastModel } from "../src/engine/model";

type Tab = "home" | "build" | "run" | "saved" | "more";

interface SavedModel {
  id: string;
  name: string;
  body: DaycastModel;
  updated: number;
}

const root = document.getElementById("app")!;
let tab: Tab = "home";
let model: DaycastModel = structuredClone(templateById("shop")!);
let result: SimulationResult | null = null;
let note = "";
let frame = 0;
let timer = 0;

declare global {
  interface Window {
    daycastGo?: (next: Tab) => void;
    DaycastAndroid?: {
      share: (text: string) => void;
      request: (method: string, url: string, body: string, cookie: string) => string;
    };
  }
}

window.daycastGo = (next) => {
  tab = next;
  render();
};

function saved(): SavedModel[] {
  try {
    return JSON.parse(localStorage.getItem("daycast.models") || "[]") as SavedModel[];
  } catch {
    return [];
  }
}

function writeSaved(rows: SavedModel[]) {
  localStorage.setItem("daycast.models", JSON.stringify(rows.slice(0, 40)));
}

function backend(): string {
  return (localStorage.getItem("daycast.backend") || "").replace(/\/$/, "");
}

function cookie(): string {
  return localStorage.getItem("daycast.cookie") || "";
}

function render() {
  if (tab === "home") root.innerHTML = homeHtml();
  else if (tab === "build") root.innerHTML = buildHtml();
  else if (tab === "run") root.innerHTML = runHtml();
  else if (tab === "saved") root.innerHTML = savedHtml();
  else root.innerHTML = moreHtml();
  bind();
  if (tab === "run" && result?.day?.length) startPlay();
}

function homeHtml() {
  return `
    <h1>Daycast</h1>
    <p class="muted">Runs on this phone. Sample templates are labeled. Saved models stay on the device until you sync.</p>
    ${note ? `<div class="banner">${escapeHtml(note)}</div>` : ""}
    <label>Template</label>
    <select id="template">${TEMPLATES.map((t) => `<option value="${t.templateId}" ${t.templateId === model.templateId ? "selected" : ""}>${t.name}</option>`).join("")}</select>
    <button id="open-build">Edit this model</button>
    <button class="accent" id="run-now">Run</button>
  `;
}

function buildHtml() {
  return `
    <h2>Build</h2>
    ${model.sample ? `<div class="banner">Sample template. Change the numbers before you decide.</div>` : ""}
    <label>Name</label>
    <input id="name" value="${escapeAttr(model.name)}" />
    ${model.inputs.map((input) => `
      <div class="card">
        <label>${escapeHtml(input.label)}</label>
        <input data-id="${input.id}" type="number" value="${center(input)}" />
        <label>Low / usual / high stay editable as the usual figure for a quick change. Open advanced ranges below.</label>
        ${input.dist.kind === "triangular" ? `
          <label>Low</label><input data-range="${input.id}" data-k="min" type="number" value="${input.dist.min ?? ""}" />
          <label>High</label><input data-range="${input.id}" data-k="max" type="number" value="${input.dist.max ?? ""}" />
        ` : ""}
      </div>
    `).join("")}
    <button class="secondary" id="add-input">Add input</button>
    ${model.calculations.map((step, index) => `
      <label>${escapeHtml(step.label)}</label>
      <input data-formula="${index}" value="${escapeAttr(step.formula)}" />
    `).join("")}
    <button id="save-local">Save on this phone</button>
    <button class="accent" id="run-now">Run</button>
  `;
}

function runHtml() {
  if (!result) return `<h2>Run</h2><p class="muted">Run a model to see the odds.</p><button class="accent" id="run-now">Run current model</button>`;
  const chance = result.primary.probGoal == null ? "—" : `${Math.round(result.primary.probGoal * 100)}%`;
  const day = result.day?.[frame];
  return `
    <h2>Results</h2>
    <div class="card">
      <p class="odds">${escapeHtml(result.recommendation.headline)}</p>
      <p>${escapeHtml(result.recommendation.detail)}</p>
      <p>${escapeHtml(result.recommendation.action)}</p>
      <div class="stat"><span>Cautious</span><b>${result.primary.p10.toFixed(0)}</b></div>
      <div class="stat"><span>Middle</span><b>${result.primary.p50.toFixed(0)}</b></div>
      <div class="stat"><span>Strong</span><b>${result.primary.p90.toFixed(0)}</b></div>
      <div class="stat"><span>Chance of the goal</span><b>${chance}</b></div>
      <p class="muted">${result.trials} runs. Seed ${result.seed}.</p>
    </div>
    ${day ? `<div class="card"><strong>Simulated day</strong><p>${escapeHtml(day.note)}</p><p>Queue ${day.queue} · serving ${day.serving} · served ${day.served} · left ${day.left}</p></div>` : ""}
    <button class="secondary" id="stress">Stress test</button>
    <button class="secondary" id="goal">Goal seek</button>
    <button class="secondary" id="voi">Value of information</button>
    <button id="share">Share result</button>
    <div id="extra" class="card" hidden></div>
  `;
}

function savedHtml() {
  const rows = saved();
  return `
    <h2>Saved on this phone</h2>
    ${rows.length === 0 ? `<p class="muted">Nothing saved yet.</p>` : rows.map((row) => `
      <div class="card">
        <strong>${escapeHtml(row.name)}</strong>
        <button data-open="${row.id}">Open</button>
      </div>
    `).join("")}
  `;
}

function moreHtml() {
  return `
    <h2>Account and sync</h2>
    <p class="muted">The phone works without a server. To sync, enter the Daycast site address, sign in, then upload or download models.</p>
    <label>Backend address</label>
    <input id="backend" value="${escapeAttr(backend())}" placeholder="https://" />
    <label>Email</label>
    <input id="email" type="email" />
    <label>Password</label>
    <input id="password" type="password" />
    <button id="signin">Sign in to that site</button>
    <button class="secondary" id="upload">Upload saved models</button>
    <button class="secondary" id="download">Download account models</button>
    <div class="banner" id="sync-note">${escapeHtml(note || "Not signed in.")}</div>
  `;
}

function bind() {
  root.querySelector("#template")?.addEventListener("change", (event) => {
    const id = (event.target as HTMLSelectElement).value;
    model = structuredClone(templateById(id)!);
    result = null;
  });
  root.querySelector("#open-build")?.addEventListener("click", () => { tab = "build"; render(); });
  root.querySelector("#name")?.addEventListener("change", (event) => {
    model.name = (event.target as HTMLInputElement).value;
    model.sample = false;
  });
  root.querySelectorAll("input[data-id]").forEach((node) => {
    node.addEventListener("change", (event) => {
      const inputEl = event.target as HTMLInputElement;
      const input = model.inputs.find((item) => item.id === inputEl.dataset.id);
      if (!input) return;
      setCenter(input, Number(inputEl.value));
      model.sample = false;
    });
  });
  root.querySelectorAll("input[data-range]").forEach((node) => {
    node.addEventListener("change", (event) => {
      const inputEl = event.target as HTMLInputElement;
      const input = model.inputs.find((item) => item.id === inputEl.dataset.range);
      if (!input || input.dist.kind !== "triangular") return;
      const key = inputEl.dataset.k as "min" | "max";
      input.dist[key] = Number(inputEl.value);
      model.sample = false;
    });
  });
  root.querySelectorAll("input[data-formula]").forEach((node) => {
    node.addEventListener("change", (event) => {
      const inputEl = event.target as HTMLInputElement;
      const index = Number(inputEl.dataset.formula);
      model.calculations[index].formula = inputEl.value;
      model.sample = false;
    });
  });
  root.querySelector("#add-input")?.addEventListener("click", () => {
    model.inputs.push({ id: `input_${model.inputs.length + 1}`, label: "New input", dist: { kind: "triangular", min: 1, mode: 2, max: 3 } });
    model.sample = false;
    render();
  });
  root.querySelector("#save-local")?.addEventListener("click", () => {
    const issues = validateModel(model);
    if (issues.length) { note = issues[0].message; tab = "home"; render(); return; }
    const rows = saved().filter((row) => row.name !== model.name);
    rows.unshift({ id: `${Date.now()}`, name: model.name, body: structuredClone(model), updated: Date.now() });
    writeSaved(rows);
    note = "Saved on this phone.";
    tab = "saved";
    render();
  });
  root.querySelectorAll("#run-now").forEach((node) => node.addEventListener("click", runNow));
  root.querySelector("#stress")?.addEventListener("click", () => {
    const cases = stressTest(model, 2026, 80);
    showExtra(cases.map((c) => `${c.name}: ${c.deltaMean.toFixed(0)}`).join(" · "));
  });
  root.querySelector("#goal")?.addEventListener("click", () => {
    const sought = goalSeek(model, 2026, 60);
    showExtra(sought.best ? `${sought.note} Middle ${sought.best.mean.toFixed(0)}.` : sought.note);
  });
  root.querySelector("#voi")?.addEventListener("click", () => {
    const voi = valueOfInformation(model, 2026, 120);
    showExtra(`Value of perfect information ${voi.evpi.toFixed(0)}. ${voi.note}`);
  });
  root.querySelector("#share")?.addEventListener("click", () => {
    if (!result) return;
    const text = `${model.name}\n${result.recommendation.headline}\nMiddle ${result.primary.label}: ${result.primary.p50.toFixed(0)}\n${result.plain.join("\n")}`;
    if (window.DaycastAndroid) window.DaycastAndroid.share(text);
    else if (navigator.share) navigator.share({ text });
    else note = text;
  });
  root.querySelectorAll("button[data-open]").forEach((node) => {
    node.addEventListener("click", () => {
      const row = saved().find((item) => item.id === (node as HTMLButtonElement).dataset.open);
      if (!row) return;
      model = structuredClone(row.body);
      tab = "build";
      render();
    });
  });
  root.querySelector("#backend")?.addEventListener("change", (event) => {
    localStorage.setItem("daycast.backend", (event.target as HTMLInputElement).value.trim());
  });
  root.querySelector("#signin")?.addEventListener("click", signIn);
  root.querySelector("#upload")?.addEventListener("click", uploadModels);
  root.querySelector("#download")?.addEventListener("click", downloadModels);
}

function runNow() {
  const issues = validateModel(model);
  if (issues.length) { note = issues[0].message; render(); return; }
  result = runSimulation(model, { trials: model.operations ? 120 : 600, seed: 2026, playback: true });
  frame = 0;
  tab = "run";
  render();
}

function startPlay() {
  window.clearInterval(timer);
  timer = window.setInterval(() => {
    if (!result?.day?.length || tab !== "run") return;
    frame = (frame + 1) % result.day.length;
    const card = root.querySelectorAll(".card")[1];
    const day = result.day[frame];
    if (card && day) card.innerHTML = `<strong>Simulated day</strong><p>${escapeHtml(day.note)}</p><p>Queue ${day.queue} · serving ${day.serving} · served ${day.served} · left ${day.left}</p>`;
  }, 350);
}

function showExtra(text: string) {
  const box = root.querySelector("#extra") as HTMLElement | null;
  if (!box) return;
  box.hidden = false;
  box.textContent = text;
}

function signIn() {
  const base = (root.querySelector("#backend") as HTMLInputElement).value.trim().replace(/\/$/, "");
  const email = (root.querySelector("#email") as HTMLInputElement).value.trim();
  const password = (root.querySelector("#password") as HTMLInputElement).value;
  localStorage.setItem("daycast.backend", base);
  const reply = call("POST", `${base}/api/auth/sign-in/email`, JSON.stringify({ email, password }));
  note = reply.error || (reply.status === 200 ? "Signed in. You can upload or download models." : "Sign in failed.");
  render();
}

function uploadModels() {
  const base = backend();
  if (!base) { note = "Enter the backend address first."; render(); return; }
  let ok = 0;
  for (const row of saved()) {
    const reply = call("POST", `${base}/api/models`, JSON.stringify({ model: row.body }));
    if (reply.status === 200) ok++;
  }
  note = `Uploaded ${ok} model${ok === 1 ? "" : "s"}.`;
  render();
}

function downloadModels() {
  const base = backend();
  const reply = call("GET", `${base}/api/models`, "");
  if (reply.status !== 200) { note = reply.error || "Could not download models. Sign in first."; render(); return; }
  try {
    const body = JSON.parse(reply.body) as { models?: { name: string; body: DaycastModel }[] };
    const rows = (body.models ?? []).map((item, index) => ({ id: `remote-${index}`, name: item.name, body: item.body, updated: Date.now() }));
    writeSaved(rows);
    note = `Downloaded ${rows.length} models.`;
  } catch {
    note = "The backend reply could not be read.";
  }
  render();
}

function call(method: string, url: string, body: string): { status?: number; body: string; error?: string } {
  if (!window.DaycastAndroid) return { body: "", error: "Account sync needs the Android app." };
  const raw = window.DaycastAndroid.request(method, url, body, cookie());
  try {
    const parsed = JSON.parse(raw) as { status?: number; cookie?: string; body?: string; error?: string };
    if (parsed.cookie) localStorage.setItem("daycast.cookie", parsed.cookie.split(";")[0]);
    return { status: parsed.status, body: parsed.body || "", error: parsed.error };
  } catch {
    return { body: "", error: "The phone could not read the sync reply." };
  }
}

function center(input: DaycastModel["inputs"][number]) {
  if (input.dist.kind === "fixed") return input.dist.value ?? 0;
  if (input.dist.mode != null) return input.dist.mode;
  if (input.dist.median != null) return input.dist.median;
  if (input.dist.mean != null) return input.dist.mean;
  return distMean(input.dist);
}

function setCenter(input: DaycastModel["inputs"][number], value: number) {
  if (input.dist.kind === "fixed") input.dist.value = value;
  else if (input.dist.mode != null) input.dist.mode = value;
  else if (input.dist.median != null) input.dist.median = value;
  else if (input.dist.mean != null) input.dist.mean = value;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
}
function escapeAttr(value: string) {
  return escapeHtml(value);
}

render();
