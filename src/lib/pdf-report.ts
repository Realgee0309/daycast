import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { SimulationResult } from "@/engine/simulate";

export async function buildPdfReport(title: string, result: SimulationResult, currency: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.12, 0.16);
  let y = 800;
  const line = (text: string, size = 11, useBold = false) => {
    const words = text.split(/\s+/);
    let row = "";
    const write = (value: string) => {
      page.drawText(value, { x: 48, y, size, font: useBold ? bold : font, color: ink });
      y -= size + 6;
    };
    for (const word of words) {
      const next = row ? `${row} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > 500) {
        write(row);
        row = word;
      } else row = next;
    }
    if (row) write(row);
  };

  line("Daycast report", 18, true);
  line(title, 14, true);
  line(`Seed ${result.seed}. ${result.trials} simulated runs. Same seed repeats the same result.`);
  y -= 6;
  line(result.recommendation.headline, 13, true);
  line(result.recommendation.detail);
  line(result.recommendation.action);
  y -= 4;
  line(`Cautious ${currency} ${result.primary.p10.toFixed(0)}`);
  line(`Middle ${currency} ${result.primary.p50.toFixed(0)}`);
  line(`Strong ${currency} ${result.primary.p90.toFixed(0)}`);
  if (result.primary.probGoal != null) line(`Chance of the goal: ${Math.round(result.primary.probGoal * 100)}%`);
  y -= 6;
  line("What moves the result", 13, true);
  for (const row of result.sensitivity.slice(0, 8)) {
    line(`${row.label}: ${row.correlation.toFixed(2)}`);
  }
  y -= 6;
  line("Plain-language notes", 13, true);
  for (const note of result.plain) line(note);
  y -= 8;
  line("These are model odds from the inputs in this report, not a guarantee.");
  return doc.save();
}
