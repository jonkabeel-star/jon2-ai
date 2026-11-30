import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, readdir, copyFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const entry = require.resolve("nabra-tts");
const lameEntry = require.resolve("lamejs");
const ortDist = join(root, "node_modules", "onnxruntime-web", "dist");
const outputDir = join(root, "voice", "vendor");
const ortOutput = join(outputDir, "ort");

await mkdir(ortOutput, { recursive: true });
await build({
  entryPoints: [entry],
  outfile: join(outputDir, "nabra-tts.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  sourcemap: false,
  legalComments: "none",
});

await build({
  entryPoints: [lameEntry],
  outfile: join(outputDir, "lamejs.js"),
  bundle: true,
  format: "iife",
  globalName: "lamejs",
  platform: "browser",
  target: "es2020",
  minify: true,
  sourcemap: false,
  legalComments: "none",
});

const runtimeFiles = (await readdir(ortDist)).filter(name => name.startsWith("ort-wasm"));
if (!runtimeFiles.some(name => name.endsWith(".wasm"))) {
  throw new Error("ONNX Runtime Web WASM binaries were not found in " + ortDist);
}
for (const name of runtimeFiles) {
  await copyFile(join(ortDist, name), join(ortOutput, name));
}
console.log("Built local Nabra bundle and copied " + runtimeFiles.length + " ONNX runtime assets.");
