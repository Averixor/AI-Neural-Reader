#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "extension-2.0.0");
const golden = JSON.parse(readFileSync(join(root, "tools/g2p-golden.json"), "utf8"));

const VOICE = {
  uk: "uk",
  ru: "ru",
  en: "en-us",
  es: "es",
  de: "de",
  fr: "fr",
  pl: "pl"
};

function makeContext() {
  const context = { console, Promise };
  context.globalThis = context;
  vm.createContext(context);
  return context;
}

function load(path, context) {
  vm.runInContext(readFileSync(join(extension, path), "utf8"), context, { filename: path });
}

const RUNTIME_FILES = [
  "neural/runtime/g2p-core.js",
  "neural/runtime/uk-g2p-data.js",
  "neural/runtime/ru-g2p-data.js",
  "neural/runtime/en-g2p-data.js",
  "neural/runtime/es-g2p-data.js",
  "neural/runtime/de-g2p-data.js",
  "neural/runtime/fr-g2p-data.js",
  "neural/runtime/pl-g2p-data.js",
  "neural/runtime/uk-g2p.js",
  "neural/runtime/ru-g2p.js",
  "neural/runtime/en-g2p.js",
  "neural/runtime/es-g2p.js",
  "neural/runtime/de-g2p.js",
  "neural/runtime/fr-g2p.js",
  "neural/runtime/pl-g2p.js",
  "neural/runtime/espeak-g2p.js"
];

function loadRuntime(context) {
  for (const file of RUNTIME_FILES) load(file, context);
}

const context = makeContext();
loadRuntime(context);

function phonemize(lang, text) {
  return context.AI_NTTS_ESPEAK_G2P.phonemize(text, VOICE[lang]).normalize("NFD");
}

let total = 0;
let matched = 0;
const failures = [];

for (const [lang, samples] of Object.entries(golden)) {
  let langOk = 0;
  console.log(`\n=== ${lang.toUpperCase()} ===`);
  for (const { text, phonemes: expected } of samples) {
    total += 1;
    const got = phonemize(lang, text);
    const ok = got === expected;
    if (ok) {
      matched += 1;
      langOk += 1;
    } else {
      failures.push({ lang, text, expected, got });
      console.log("MISS", JSON.stringify(text));
      console.log(" exp:", expected);
      console.log(" got:", got);
    }
  }
  console.log(`${lang}: ${langOk}/${samples.length}`);
}

console.log(`\nTOTAL: ${matched}/${total} (${((matched / total) * 100).toFixed(1)}%)`);
if (process.argv.includes("--strict")) {
  assert.equal(matched, total, `${total - matched} G2P mismatches remain`);
}
