import { build } from "esbuild";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { patchNabraSource, downloadRawiAssets } from "./patch-nabra-rawi.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const outputDir = join(root, "voice", "vendor");
const ortOutput = join(outputDir, "ort");
const sourceDir = await mkdtemp(join(tmpdir(), "nabra-source-"));
const nabraCommit = "16b5281ce61993df3526740990cf845a3f3036f4";

try {
  // Clone the exact upstream source revision. npm's Git dependency installation
  // applies the package "files" allowlist, which omits src/ and tsup.config.ts.
  execFileSync("git", [
    "clone", "--quiet", "--no-checkout",
    "https://github.com/Oddadmix/nabra-tts.git", sourceDir
  ], { stdio: "inherit" });
  execFileSync("git", ["-C", sourceDir, "checkout", "--quiet", nabraCommit], { stdio: "inherit" });
  await patchNabraSource(sourceDir);

  // Reproduce the upstream lockfile exactly, including the tsup build tool.
  execFileSync("npm", [
    "ci", "--include=dev", "--no-audit", "--no-fund"
  ], { cwd: sourceDir, stdio: "inherit" });
  execFileSync("npm", ["run", "build"], { cwd: sourceDir, stdio: "inherit" });

  const entry = join(sourceDir, "dist", "index.js");
  const lameEntry = require.resolve("lamejs");
  const ortDist = join(root, "node_modules", "onnxruntime-web", "dist");

  await mkdir(ortOutput, { recursive: true });
  await downloadRawiAssets(outputDir);
  await build({
    entryPoints: [entry],
    outfile: join(outputDir, "nabra-tts.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    external: ["module"],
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
} finally {
  await rm(sourceDir, { recursive: true, force: true });
}
