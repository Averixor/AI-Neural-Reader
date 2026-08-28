#!/usr/bin/env node

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = join(root, "extension-1.1.2");
const storeZip = join(root, "AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip");
const helperArchive = join(root, "AI-Neural-Reader-Helper-1.1.0.tar.gz");
const languages = ["uk", "ru", "en", "es", "de", "fr", "pl"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function json(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function filesBelow(directory) {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...filesBelow(path));
    else if (entry.isFile()) result.push(relative(directory, path));
  }
  return result;
}

function recursiveFiles(directory, prefix = "") {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const childPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...recursiveFiles(path, childPrefix));
    else if (entry.isFile()) result.push(childPrefix);
  }
  return result;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function pngInfo(path) {
  const buffer = readFileSync(path);
  assert(buffer.subarray(1, 4).toString("ascii") === "PNG", `${relative(root, path)} is not PNG`);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    colorType: buffer[25]
  };
}

function checkCommand(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
  }
}

const manifest = json(join(extensionDir, "manifest.json"));
assert(manifest.manifest_version === 3, "manifest_version must be 3");
assert(manifest.version === "1.1.4", "extension version must be 1.1.4");
assert(manifest.minimum_chrome_version === "116", "minimum Chrome version must be 116");
assert(manifest.default_locale === "en", "default locale must be en");
assert(JSON.stringify([...manifest.permissions].sort()) === JSON.stringify(["contextMenus", "offscreen", "storage"]), "permission set changed");
assert(JSON.stringify(manifest.host_permissions) === JSON.stringify(["http://127.0.0.1:8765/*"]), "host permissions are not loopback-only");

const requiredRuntimeFiles = [
  "background.js", "config.js", "content.css", "content.js", "manifest.json",
  "offscreen.html", "offscreen.js", "options.css", "options.html", "options.js", "platform.js", "shared.js"
];
for (const file of requiredRuntimeFiles) assert(statSync(join(extensionDir, file)).isFile(), `${file} is missing`);

for (const language of languages) {
  const extensionLocale = join(extensionDir, "_locales", language, "messages.json");
  const mirrorLocale = join(root, "manifest-locales", language, "messages.json");
  const messages = json(extensionLocale);
  assert(messages.extName?.message, `${language} extension name is empty`);
  assert(messages.extDescription?.message, `${language} extension description is empty`);
  assert([...messages.extName.message].length <= 75, `${language} extension name exceeds 75 characters`);
  assert([...messages.extDescription.message].length <= 132, `${language} extension description exceeds 132 characters`);
  assert(readFileSync(extensionLocale).equals(readFileSync(mirrorLocale)), `${language} manifest locale mirror differs`);
  const listing = readFileSync(join(root, "listings", `${language}.md`), "utf8");
  const summaryMatch = listing.match(/## Package summary\n\n([^\n]+)/);
  assert(summaryMatch && summaryMatch[1] === messages.extDescription.message, `${language} listing summary differs from package description`);
  const nameMatch = listing.match(/## Package name\n\n([^\n]+)/);
  assert(nameMatch && nameMatch[1] === messages.extName.message, `${language} listing name differs from package name`);
}

for (const script of recursiveFiles(extensionDir).filter((file) => file.endsWith(".js"))) {
  checkCommand("node", ["--check", join(extensionDir, script)]);
  const code = readFileSync(join(extensionDir, script), "utf8");
  assert(!/\beval\s*\(/.test(code), `${script} uses eval()`);
  assert(!/\bnew\s+Function\s*\(/.test(code), `${script} uses new Function()`);
}
for (const html of recursiveFiles(extensionDir).filter((file) => file.endsWith(".html"))) {
  const source = readFileSync(join(extensionDir, html), "utf8");
  assert(!/<script[^>]+src=["']https?:/i.test(source), `${html} loads remote code`);
}

const sharedContext = {};
vm.createContext(sharedContext);
vm.runInContext(readFileSync(join(extensionDir, "shared.js"), "utf8"), sharedContext);
const shared = sharedContext.AI_NTTS_SHARED;
assert(shared, "shared.js did not expose AI_NTTS_SHARED");
assert(JSON.stringify([...shared.LANGUAGES]) === JSON.stringify(languages), "shared language catalog differs");
assert(JSON.stringify([...shared.FREE_LANGUAGES]) === JSON.stringify(["uk", "ru"]), "free language catalog differs");
assert(Object.values(shared.VOICES).flat().length === 14, "expected 14 neural voices");

// cspell:disable
const languageVectors = {
  uk: "Вітаю! Дякую, що допомагаєте з відповіддю.",
  ru: "Здравствуйте! Спасибо, что помогаете с ответом.",
  en: "Hello, this is a good answer and it will help you.",
  es: "Hola, buenos días. Gracias por ayudar.",
  de: "Hallo und guten Morgen. Danke für die Hilfe.",
  fr: "Bonjour et merci. Voici une réponse pour vous.",
  pl: "Cześć, dzień dobry. Dziękuję za pomoc."
};
// cspell:enable
for (const [expected, text] of Object.entries(languageVectors)) {
  assert(shared.detectLanguage(text, "uk") === expected, `language detection failed for ${expected}`);
}
const normalized = shared.normalizeSettings({ voiceEn: "invalid", volume: "invalid", stripMarkdown: 0 });
assert(normalized.voiceEn === "en-US-AvaNeural", "invalid English voice was not normalized");
assert(normalized.volume === 1, "invalid volume was not normalized");
assert(normalized.stripMarkdown === false, "stripMarkdown normalization failed");
const chunks = shared.splitIntoChunks("x".repeat(2501), 1000);
assert(JSON.stringify(chunks.map((part) => part.length)) === JSON.stringify([1000, 1000, 501]), "long-token chunking regressed");

checkCommand("unzip", ["-t", storeZip]);
checkCommand("tar", ["-tzf", helperArchive]);
checkCommand("sha256sum", ["-c", join(root, "CHECKSUMS.txt")]);
checkCommand("sha256sum", ["-c", "MANIFEST.sha256"], join(root, "helper-service-1.1.0"));
for (const script of [
  join(root, "helper-service-1.1.0", "install-helper.sh"),
  join(root, "helper-service-1.1.0", "install-helper-macos.sh"),
  join(root, "helper-service-1.1.0", "install.sh"),
  join(root, "helper-service-1.1.0", "install-macos.sh"),
  join(root, "helper-service-1.1.0", "uninstall.sh"),
  join(root, "helper-service-1.1.0", "uninstall-macos.sh"),
  join(root, "tools", "build-release.sh"),
  join(root, "tools", "sync-gist.sh")
]) checkCommand("sh", ["-n", script]);
checkCommand("node", ["--check", join(root, "tools", "sync-gist.mjs")]);
checkCommand("python3", ["-c", `import ast, pathlib; ast.parse(pathlib.Path(${JSON.stringify(join(root, "helper-service-1.1.0", "server.py"))}).read_text(encoding="utf-8"))`]);

const installScript = readFileSync(join(root, "helper-service-1.1.0", "install.sh"), "utf8");
assert(/systemctl --user enable ai-tts-helper\.service/.test(installScript), "install.sh must enable the user service");
assert(/systemctl --user restart ai-tts-helper\.service/.test(installScript), "install.sh must restart the user service on re-run");
assert(!/enable --now ai-tts-helper\.service/.test(installScript), "install.sh must not rely on enable --now alone");

const backgroundSource = readFileSync(join(extensionDir, "background.js"), "utf8");
const optionsSource = readFileSync(join(extensionDir, "options.js"), "utf8");
const manifestSource = readFileSync(join(extensionDir, "manifest.json"), "utf8");
assert(backgroundSource.includes('importScripts("config.js", "platform.js", "shared.js")'), "background must load platform.js");
assert(manifestSource.includes('"platform.js"'), "manifest must load platform.js in content scripts");
assert(readFileSync(join(extensionDir, "platform.js"), "utf8").includes("getPlatformInfo"), "platform.js must detect host OS");
assert(!backgroundSource.includes("AI_NTTS_VALIDATE_TOKEN"), "background must not accept raw-token VALIDATE_TOKEN messages");
assert(!optionsSource.includes("AI_NTTS_VALIDATE_TOKEN"), "options must not send raw token through VALIDATE_TOKEN messages");

const zipInfo = execFileSync("zipinfo", ["-v", storeZip], { encoding: "utf8" });
assert(/file last modified on \(DOS date\/time\):\s+1980 Jan\s+1 00:00:00/.test(zipInfo), "Store ZIP DOS timestamps must be UTC 1980-01-01 00:00:00");

const zipFiles = execFileSync("unzip", ["-Z1", storeZip], { encoding: "utf8" })
  .split(/\r?\n/).filter((file) => file && !file.endsWith("/")).sort();
const sourceFiles = recursiveFiles(extensionDir).sort();
assert(JSON.stringify(zipFiles) === JSON.stringify(sourceFiles), "Store ZIP file list differs from extension source");
assert(!zipFiles.some((file) => /(?:^|\/)(?:__pycache__|helper-service)|\.(?:py|pyc|sh)$/i.test(file)), "Store ZIP contains helper or Python files");

const extractDir = mkdtempSync(join(tmpdir(), "ai-neural-reader-check-"));
try {
  execFileSync("unzip", ["-qq", storeZip, "-d", extractDir]);
  for (const file of sourceFiles) {
    assert(sha256(join(extensionDir, file)) === sha256(join(extractDir, file)), `Store ZIP differs at ${file}`);
  }
} finally {
  rmSync(extractDir, { recursive: true, force: true });
}

// cspell:disable
const pricingClaims = /100% free|no subscription|no subscriptions|без обов.язкової платної|suscripci[oó]n de pago|aucun abonnement payant obligatoire|kostenpflichtiges abo|płatnej subskrypcji/i;
const spamKeywordClaims = /ChatGPT|Gemini|Claude|DeepSeek|Grok|Groq|Qwen|Perplexity|Poe|Mistral/i;
// cspell:enable
for (const language of languages) {
  const listing = readFileSync(join(root, "listings", `${language}.md`), "utf8");
  assert(listing.includes("## Package name") && listing.includes("## Package summary") && listing.includes("## Detailed description"), `${language} listing structure is incomplete`);
  assert(!pricingClaims.test(listing), `${language} listing contradicts the Premium gate`);
  assert(!spamKeywordClaims.test(listing), `${language} listing contains Store keyword spam`);
  assert(!/gist\.github(?:usercontent)?\.com/i.test(listing), `${language} listing contains a direct Gist link`);
  const localizedScreens = readdirSync(join(root, "screenshots", language)).filter((file) => file.endsWith("-1280x800.png"));
  assert(localizedScreens.length === 5, `${language} must have five screenshots`);
  for (const file of localizedScreens) {
    const info = pngInfo(join(root, "screenshots", language, file));
    assert(info.width === 1280 && info.height === 800, `${language}/${file} has wrong dimensions`);
    assert(info.colorType === 2, `${language}/${file} must be opaque RGB PNG`);
  }
}

const globalScreens = readdirSync(join(root, "screenshots", "global")).filter((file) => file.endsWith("-1280x800.png"));
assert(globalScreens.length === 5, "global fallback must have five screenshots");
for (const file of globalScreens) {
  const info = pngInfo(join(root, "screenshots", "global", file));
  assert(info.width === 1280 && info.height === 800, `global/${file} has wrong dimensions`);
  assert(info.colorType === 2, `global/${file} must be opaque RGB PNG`);
}

for (const [file, width, height] of [
  ["promo-small-440x280.png", 440, 280],
  ["promo-marquee-1400x560.png", 1400, 560]
]) {
  const info = pngInfo(join(root, file));
  assert(info.width === width && info.height === height, `${file} has wrong dimensions`);
  assert(info.colorType === 2, `${file} must be opaque RGB PNG`);
}

console.log("Release check PASS");
console.log(`Store ZIP SHA-256: ${sha256(storeZip)}`);
console.log(`Helper archive SHA-256: ${sha256(helperArchive)}`);
