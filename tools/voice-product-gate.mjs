#!/usr/bin/env node
/**
 * 14 Voice Product Gate — structural + independence checks.
 * FAIL if catalog has TBD, missing manifests, or multi-speaker reuse.
 *
 * Usage: node tools/voice-product-gate.mjs
 * Optional: node tools/voice-product-gate.mjs --strict-synth (requires browser; skipped by default)
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "extension-2.0.0");
const lockedPath = join(root, "tools", "voice-discovery", "hashes.json");

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function loadCatalog() {
  const context = { console, Object, Array, Boolean, String, Number, Math, JSON, Date };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(readFileSync(join(extension, "voice-catalog.js"), "utf8"), context);
  return context.AI_NTTS_VOICE_CATALOG;
}

function fail(message) {
  throw new Error(message);
}

const catalog = loadCatalog();
assert.equal(catalog.ENTRIES.length, 14, "catalog must have exactly 14 voices");

const locked = JSON.parse(readFileSync(lockedPath, "utf8"));
const lockedByModel = Object.fromEntries(locked.map((row) => [row.modelId, row]));

const modelKeys = new Map();
const packageIds = new Set();

for (const entry of catalog.ENTRIES) {
  const piper = entry.piper;
  if (!piper) fail(`${entry.voiceId}: missing piper block`);
  if (piper.status === "tbd" || piper.modelId == null || piper.modelId === "") {
    fail(`${entry.voiceId}: piperTarget/piper must not be TBD`);
  }
  if (piper.status !== "locked") {
    fail(`${entry.voiceId}: piper.status must be locked for product gate (got ${piper.status})`);
  }
  if (!piper.sha256 || !piper.jsonSha256) {
    fail(`${entry.voiceId}: missing sha256 / jsonSha256`);
  }
  if (Number(piper.numSpeakers) !== 1) {
    fail(`${entry.voiceId}: locked voice must be single-speaker (numSpeakers=1)`);
  }
  if (entry.bootstrap?.speakerId != null) {
    fail(`${entry.voiceId}: bootstrap must not use speakerId (multi-speaker ban)`);
  }

  const manifestRel = catalog.manifestUrl(entry.packageId);
  const manifestPath = join(extension, manifestRel);
  if (!existsSync(manifestPath)) {
    fail(`${entry.voiceId}: missing packaged manifest at ${manifestRel}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.packageId !== entry.packageId) fail(`${entry.packageId}: manifest packageId mismatch`);
  if (manifest.voiceId !== entry.voiceId) fail(`${entry.packageId}: manifest voiceId mismatch`);
  if (manifest.piperModelId !== piper.modelId) fail(`${entry.packageId}: manifest model mismatch`);
  if (Number(manifest.numSpeakers) !== 1) fail(`${entry.packageId}: manifest must declare numSpeakers=1`);
  if (!Array.isArray(manifest.files) || manifest.files.length < 2) {
    fail(`${entry.packageId}: manifest must list onnx + json files`);
  }
  for (const file of manifest.files) {
    if (!file.url || !file.sha256) fail(`${entry.packageId}: file entry missing url/sha256`);
  }

  const expected = lockedByModel[piper.modelId];
  if (!expected) fail(`${entry.voiceId}: model ${piper.modelId} missing from MODELS-LOCKED hashes.json`);
  if (piper.sha256 !== expected.onnxSha) {
    fail(`${entry.voiceId}: onnx sha mismatch vs MODELS-LOCKED`);
  }
  if (piper.jsonSha256 !== expected.jsonSha) {
    fail(`${entry.voiceId}: json sha mismatch vs MODELS-LOCKED`);
  }

  const key = `${piper.modelId}::null`;
  if (modelKeys.has(key)) {
    fail(`multi-speaker / shared model violation: ${modelKeys.get(key)} and ${entry.voiceId} share ${piper.modelId}`);
  }
  modelKeys.set(key, entry.voiceId);

  if (packageIds.has(entry.packageId)) {
    fail(`duplicate packageId ${entry.packageId}`);
  }
  packageIds.add(entry.packageId);
}

// SSOT: no hardcoded model paths in piper-engine / local-neural / options beyond catalog bootstrap
const scanFiles = [
  "neural/piper-engine.js",
  "tts/local-neural.js",
  "tts/backend-manager.js",
  "options.js",
  "shared.js"
];
for (const rel of scanFiles) {
  const text = readFileSync(join(extension, rel), "utf8");
  if (/uk_UA-ukrainian_tts-medium/.test(text)) {
    fail(`${rel}: must not hardcode removed multi-speaker UA medium model`);
  }
  if (/piperTarget:\s*\{\s*modelId:\s*null/.test(text)) {
    fail(`${rel}: TBD piperTarget remnant`);
  }
}

// Every package directory exists
const pkgRoot = join(extension, "voice-packages");
const dirs = readdirSync(pkgRoot);
assert.equal(dirs.length, 14, "voice-packages/ must contain 14 package directories");
for (const packageId of packageIds) {
  assert(dirs.includes(packageId), `missing voice-packages/${packageId}`);
}

// Bundled RU bootstrap must match locked irina hashes when present
const ruOnnx = join(extension, "neural/models/ru/ru_RU-irina-medium.onnx");
if (existsSync(ruOnnx)) {
  assert.equal(
    sha256File(ruOnnx),
    lockedByModel["ru_RU-irina-medium"].onnxSha,
    "bundled RU female onnx must match locked hash"
  );
}

console.log("14 Voice Product Gate PASS");
console.log("- 14 locked independent single-speaker packages");
console.log("- manifests present with SHA-256");
console.log("- no TBD / no multi-speaker reuse");
console.log("- MODELS-LOCKED hashes match catalog");

if (process.argv.includes("--strict-synth")) {
  console.log("(strict-synth) run neural-smoke separately for bundled RU synthesis");
}
