import { describe, expect, it } from "vitest";
import { simulateAgentDay } from "../src/engine/agents";
import { runSimulation } from "../src/engine/simulate";
import { templateById, TEMPLATES } from "../src/engine/templates";
import { validateModel } from "../src/engine/model";
import { goalSeek } from "../src/engine/analysis";
import { priceFor } from "../src/lib/plans";
import { paymentsTestMode, verifyPaystackSignature } from "../src/lib/payments";
import { createHmac } from "node:crypto";
import { buildPdfReport } from "../src/lib/pdf-report";

describe("agent day", () => {
  const cfg = {
    arrivalRatePerHour: 9,
    serviceMinutes: 7,
    servers: 2,
    openHour: 8,
    closeHour: 17,
    patienceMinutes: 10,
    stockStart: 40,
    unitsPerSale: 1,
    spend: 350,
    seed: 19,
  };

  it("repeats the same day for the same seed", () => {
    expect(simulateAgentDay(cfg)).toEqual(simulateAgentDay(cfg));
  });

  it("serves some customers and records a day that ends", () => {
    const day = simulateAgentDay(cfg);
    expect(day.served).toBeGreaterThan(5);
    expect(day.frames.length).toBeGreaterThan(5);
    expect(day.frames[0].note).toMatch(/Doors open/);
    expect(day.frames[day.frames.length - 1].note).toMatch(/closed/);
    expect(day.revenue).toBeGreaterThan(0);
  });

  it("turns customers away when stock starts empty", () => {
    const day = simulateAgentDay({ ...cfg, stockStart: 0, seed: 3 });
    expect(day.served).toBe(0);
    expect(day.left).toBeGreaterThan(0);
  });
});

describe("v2 models and playback", () => {
  it("validates the new templates", () => {
    for (const id of ["salon", "pharmacy", "boda", "tutor"]) {
      expect(validateModel(templateById(id)!)).toEqual([]);
    }
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(11);
  });

  it("attaches an animated day to a shop run and a restaurant run", () => {
    const shop = runSimulation(templateById("shop")!, { trials: 40, seed: 5, playback: true });
    const restaurant = runSimulation(templateById("restaurant")!, { trials: 30, seed: 5, playback: true });
    expect(shop.day.length).toBeGreaterThan(3);
    expect(restaurant.day.some((frame) => frame.served > 0)).toBe(true);
    expect(restaurant.day[restaurant.day.length - 1].note).toMatch(/closed/);
  });

  it("goal seek can search more than one decision", () => {
    const model = structuredClone(templateById("tutor")!);
    model.inputs.push({
      id: "helpers",
      label: "Helpers",
      dist: { kind: "fixed", value: 1 },
      decision: true,
      decisionMin: 0,
      decisionMax: 2,
      decisionStep: 1,
    });
    model.calculations[0].formula = "students * keep * fee - venue - helpers * 2000";
    const sought = goalSeek(model, 4, 40);
    expect(sought.tried).toBeGreaterThan(3);
    expect(sought.best).not.toBeNull();
    expect(Object.keys(sought.best!.overrides).length).toBeGreaterThan(1);
  });
});

describe("prices, payments, pdf", () => {
  it("uses fixed local plan prices", () => {
    expect(priceFor("KES", "studio")).toEqual({ currency: "KES", amount: 1500 });
    expect(priceFor("USD", "team")).toEqual({ currency: "USD", amount: 29 });
    expect(priceFor("XXX", "studio").currency).toBe("USD");
  });

  it("keeps test payments off when explicitly disabled", () => {
    const previous = process.env.PAYMENTS_TEST_MODE;
    process.env.PAYMENTS_TEST_MODE = "0";
    expect(paymentsTestMode()).toBe(false);
    process.env.PAYMENTS_TEST_MODE = "1";
    expect(paymentsTestMode()).toBe(true);
    if (previous == null) delete process.env.PAYMENTS_TEST_MODE;
    else process.env.PAYMENTS_TEST_MODE = previous;
  });

  it("accepts a Paystack signature and rejects a bad one", () => {
    const secret = "sk_test_daycast";
    const body = "{\"event\":\"charge.success\"}";
    const signature = createHmac("sha512", secret).update(body).digest("hex");
    expect(verifyPaystackSignature(body, signature, secret)).toBe(true);
    expect(verifyPaystackSignature(body, "00", secret)).toBe(false);
  });

  it("writes a PDF report", async () => {
    const result = runSimulation(templateById("shop")!, { trials: 30, seed: 2, playback: false });
    const pdf = await buildPdfReport("Neighborhood shop", result, "KES");
    expect(pdf.byteLength).toBeGreaterThan(400);
    expect(String.fromCharCode(pdf[0], pdf[1], pdf[2], pdf[3])).toBe("%PDF");
  });
});
