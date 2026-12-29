import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";

await mkdir("mobile/dist", { recursive: true });
await build({
  entryPoints: ["mobile/mobile.ts"],
  bundle: true,
  outfile: "mobile/dist/mobile.js",
  format: "iife",
  platform: "browser",
  target: ["es2019"],
});
await cp("mobile/index.html", "mobile/dist/index.html");
await cp("mobile/mobile.css", "mobile/dist/mobile.css");
console.log("mobile bundle ready");
