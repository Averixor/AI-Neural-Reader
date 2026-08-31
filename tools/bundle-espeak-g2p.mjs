#!/usr/bin/env node

import { buildSync } from "esbuild";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeDir = join(root, "extension-2.0.0/neural/runtime");
const pkgRoot = join(root, "node_modules/@piper-plus/g2p/src");

mkdirSync(runtimeDir, { recursive: true });

const languages = [
  { file: "en/index.js", exportName: "EnglishG2P", global: "AI_NTTS_EN_G2P" },
  { file: "es/index.js", exportName: "SpanishG2P", global: "AI_NTTS_ES_G2P" },
  { file: "fr/index.js", exportName: "FrenchG2P", global: "AI_NTTS_FR_G2P" }
];

for (const language of languages) {
  const entry = join(pkgRoot, language.file);
  const result = buildSync({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    platform: "browser",
    globalName: `${language.global}_MODULE`,
    write: false,
    legalComments: "none"
  });

  const wrapped = `(() => {
"use strict";
${result.outputFiles[0].text}
const instance = new ${language.global}_MODULE.${language.exportName}();
globalThis.${language.global} = Object.freeze({
  phonemize(text) {
    const result = instance.phonemize(String(text || ""));
    return (result.tokens || []).join("");
  }
});
})();\n`;

  const outName = language.global.replace("AI_NTTS_", "").toLowerCase().replace("_g2p", "-g2p") + ".js";
  writeFileSync(join(runtimeDir, outName), wrapped, "utf8");
  console.log(`Wrote ${outName}`);
}

console.log("Bundled MIT espeak-aligned G2P modules from @piper-plus/g2p");
