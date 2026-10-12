#!/usr/bin/env node

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = join(root, "extension-1.1.4");
const extensionDir20 = join(root, "extension-2.0.0");
const storeZip = join(root, "AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip");
const storeZip20 = join(root, "AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip");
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
assert(/-m pip --version/.test(installScript), "install.sh must validate pip before reusing a virtual environment");
assert(/Repairing incomplete/.test(installScript), "install.sh must repair an incomplete virtual environment");
assert(/python_command=\$\{PYTHON:-python3\}/.test(installScript), "install.sh must support a Python interpreter override");
assert(/python_has_pip_venv/.test(installScript), "install.sh must pick a Python interpreter with working ensurepip");
assert(/--connect-timeout 15/.test(installScript), "install.sh must bound model connection attempts");
assert(/--retry-all-errors/.test(installScript), "install.sh must retry transient Hugging Face failures");
assert(/HF_ENDPOINT/.test(installScript), "install.sh must allow a Hugging Face endpoint override");
assert(!/ProtectKernelModules=yes/.test(installScript), "user service must not request unsupported kernel-module capability changes");
assert(!/ProtectKernelTunables=yes/.test(installScript), "user service must not request kernel-tunable capability changes");
assert(!/ProtectControlGroups=yes/.test(installScript), "user service must not request cgroup capability changes");
assert(!/LockPersonality=yes/.test(installScript), "user service must not lock personality");
assert(!/SystemCallArchitectures=/.test(installScript), "user service must not restrict syscall architectures");
assert(!/ProtectSystem=strict/.test(installScript), "user service must not require a user namespace for ProtectSystem");
assert(/status 218\/CAPABILITIES/.test(installScript), "install.sh must document why user-unit capability sandboxing is omitted");
assert(!/WorkingDirectory=/.test(installScript), "user unit must not set WorkingDirectory; quoted paths fail systemd absolute-path checks");
assert(/127\.0\.0\.1:\$helper_port\/health/.test(installScript), "install.sh must probe the configured helper port");

for (const file of ["CWS-PRIVACY-FORM.md", "CHROME-WEB-STORE-PRIVACY.txt", "CWS-PRIVACY-UKRAINIAN-GUIDE.md"]) {
  const disclosure = readFileSync(join(root, file), "utf8");
  assert(disclosure.includes("Supported AI chat pages"), `${file} must justify supported-site access`);
  assert(disclosure.includes("All code executed by the Chrome extension ships inside"), `${file} must scope the remote-code declaration to Chrome`);
  assert(!disclosure.includes("All executable code ships inside"), `${file} must not describe the separately installed helper as packaged extension code`);
}

const mandatoryHelperListingClaim = /Connect the local AI Neural Reader service|\u041fодключите локальную службу AI Neural Reader|\u041fід’єднайте локальну службу AI Neural Reader|Conecta el servicio local de AI Neural Reader|Verbinden Sie den lokalen AI-Neural-Reader-Dienst|Connectez le service local AI Neural Reader|Połącz lokalną usługę AI Neural Reader/i;
for (const language of languages) {
  const listing = readFileSync(join(root, "listings", `${language}.md`), "utf8");
  assert(!mandatoryHelperListingClaim.test(listing), `${language} listing must not claim that 2.0.0 requires Legacy Helper`);
}

const serverSource = readFileSync(join(root, "helper-service-1.1.0", "server.py"), "utf8");
assert(serverSource.includes("/home/USER"), "server.py must expand /home/USER placeholders");
assert(serverSource.includes("ensure_pairing_token"), "server.py must create a 6-character Helper token when the file is missing");
assert(serverSource.includes(".expanduser()"), "server.py must expand ~ in helper paths");

const helperReadme = readFileSync(join(root, "helper-service-1.1.0", "README.md"), "utf8");
assert(helperReadme.includes("2.0.0 does not require this Helper"), "helper README must identify Helper as optional in Zero Setup 2.0");
assert(helperReadme.includes("The models are not bundled in this Gist or in the Helper archive"), "helper README must not claim downloaded Piper models are bundled");
assert(
  /English, Spanish, German, French and Polish require a \*\*6-character Premium code\*\*/.test(helperReadme),
  "helper README must disclose the Helper Premium language gate"
);
assert(helperReadme.includes("6-character pairing code") || helperReadme.includes("6 letters/digits"), "helper README must document 6-character Helper token");
assert(serverSource.includes("SHORT_CODE_LENGTH = 6"), "server.py must use 6-character Helper tokens");
assert(!helperReadme.includes("Piper (UK/RU у комплекті)"), "helper README still contains the obsolete bundled-model claim");

const exampleConfig = readFileSync(join(root, "helper-service-1.1.0", "config.example.json"), "utf8");
assert(exampleConfig.includes("~/.config/ai-tts-helper/token"), "config.example.json must use a tilde token path");
assert(!exampleConfig.includes("/home/USER"), "config.example.json must not use a /home/USER placeholder");

const backgroundSource = readFileSync(join(extensionDir, "background.js"), "utf8");
const optionsSource = readFileSync(join(extensionDir, "options.js"), "utf8");
const manifestSource = readFileSync(join(extensionDir, "manifest.json"), "utf8");
assert(
  backgroundSource.includes("config.js")
    && backgroundSource.includes("platform.js")
    && backgroundSource.includes("shared.js")
    && backgroundSource.includes("tts/premium.js"),
  "background must load platform.js, shared.js and premium.js"
);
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

function checkExtensionZip({ label, extensionDirectory, zipPath, version, permissions, extraRuntimeFiles = [], backgroundImportSnippets = [] }) {
  const manifest = json(join(extensionDirectory, "manifest.json"));
  assert(manifest.manifest_version === 3, `${label} manifest_version must be 3`);
  assert(manifest.version === version, `${label} extension version must be ${version}`);
  assert(manifest.minimum_chrome_version === "116", `${label} minimum Chrome version must be 116`);
  assert(manifest.default_locale === "en", `${label} default locale must be en`);
  assert(JSON.stringify([...manifest.permissions].sort()) === JSON.stringify([...permissions].sort()), `${label} permission set changed`);
  if (label === "2.0.0") {
    assert(
      JSON.stringify([...manifest.host_permissions].sort()) === JSON.stringify([
        "http://127.0.0.1:8765/*",
        "https://cdn-lfs-us-1.huggingface.co/*",
        "https://cdn-lfs.huggingface.co/*",
        "https://huggingface.co/*"
      ].sort()),
      `${label} host permissions must allow loopback helper + Hugging Face model downloads`
    );
  } else {
    assert(JSON.stringify(manifest.host_permissions) === JSON.stringify(["http://127.0.0.1:8765/*"]), `${label} host permissions are not loopback-only`);
  }

  const requiredRuntimeFiles = [
    "background.js", "config.js", "content.css", "content.js", "manifest.json",
    "offscreen.html", "offscreen.js", "options.css", "options.html", "options.js", "platform.js", "shared.js",
    ...extraRuntimeFiles
  ];
  for (const file of requiredRuntimeFiles) {
    assert(statSync(join(extensionDirectory, file)).isFile(), `${label} missing ${file}`);
  }

  for (const script of recursiveFiles(extensionDirectory).filter((file) => file.endsWith(".js"))) {
    checkCommand("node", ["--check", join(extensionDirectory, script)]);
    const code = readFileSync(join(extensionDirectory, script), "utf8");
    assert(!/\beval\s*\(/.test(code), `${label} ${script} uses eval()`);
    assert(!/\bnew\s+Function\s*\(/.test(code), `${label} ${script} uses new Function()`);
  }
  for (const html of recursiveFiles(extensionDirectory).filter((file) => file.endsWith(".html"))) {
    const code = readFileSync(join(extensionDirectory, html), "utf8");
    assert(!/<script[^>]+src=["']https?:/i.test(code), `${label} ${html} loads remote code`);
  }

  const backgroundSource = readFileSync(join(extensionDirectory, "background.js"), "utf8");
  for (const snippet of backgroundImportSnippets) {
    assert(backgroundSource.includes(snippet), `${label} background must include ${snippet}`);
  }

  checkCommand("unzip", ["-t", zipPath]);
  assert(statSync(zipPath).size < 2 * 1024 * 1024 * 1024, `${label} Store ZIP exceeds 2 GB`);
  const zipInfo = execFileSync("zipinfo", ["-v", zipPath], { encoding: "utf8" });
  assert(/file last modified on \(DOS date\/time\):\s+1980 Jan\s+1 00:00:00/.test(zipInfo), `${label} Store ZIP timestamps are not deterministic`);
  const zipFiles = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .split(/\r?\n/).filter((file) => file && !file.endsWith("/")).sort();
  const sourceFiles = recursiveFiles(extensionDirectory).sort();
  assert(JSON.stringify(zipFiles) === JSON.stringify(sourceFiles), `${label} Store ZIP file list differs from extension source`);
  if (label === "2.0.0") {
    const manifestJsonCount = zipFiles.filter((file) => file === "manifest.json" || file.endsWith("/manifest.json")).length;
    assert(manifestJsonCount === 1, `${label} Store ZIP must contain exactly one manifest.json for CWS upload`);
  }

  const extractDir = mkdtempSync(join(tmpdir(), `${label}-check-`));
  try {
    execFileSync("unzip", ["-qq", zipPath, "-d", extractDir]);
    for (const file of sourceFiles) {
      assert(sha256(join(extensionDirectory, file)) === sha256(join(extractDir, file)), `${label} Store ZIP differs at ${file}`);
    }
  } finally {
    rmSync(extractDir, { recursive: true, force: true });
  }
}

checkExtensionZip({
  label: "2.0.0",
  extensionDirectory: extensionDir20,
  zipPath: storeZip20,
  version: "2.0.0",
  permissions: ["activeTab", "contextMenus", "offscreen", "scripting", "storage", "tts", "unlimitedStorage"],
  extraRuntimeFiles: [
    "selection-reader.css",
    "selection-reader.js",
    "tts/system-tts.js",
    "tts/playback-session.js",
    "tts/local-neural.js",
    "tts/model-manager.js",
    "tts/voice-package-manager.js",
    "tts/legacy-helper.js",
    "tts/backend-manager.js",
    "voice-catalog.js",
    "voice-packages/uk-female-hq/voice-package.json",
    "voice-packages/uk-male-hq/voice-package.json",
    "voice-packages/ru-female-hq/voice-package.json",
    "voice-packages/ru-male-hq/voice-package.json",
    "voice-packages/en-female-hq/voice-package.json",
    "voice-packages/en-male-hq/voice-package.json",
    "voice-packages/es-female-hq/voice-package.json",
    "voice-packages/es-male-hq/voice-package.json",
    "voice-packages/de-female-hq/voice-package.json",
    "voice-packages/de-male-hq/voice-package.json",
    "voice-packages/fr-female-hq/voice-package.json",
    "voice-packages/fr-male-hq/voice-package.json",
    "voice-packages/pl-female-hq/voice-package.json",
    "voice-packages/pl-male-hq/voice-package.json",
    "neural/piper-engine.js",
    "neural/runtime/ort.wasm.min.js",
    "neural/runtime/ort-wasm-simd.wasm",
    "neural/runtime/ru-g2p.js",
    "neural/runtime/uk-g2p.js",
    "neural/runtime/en-g2p.js",
    "neural/runtime/es-g2p.js",
    "neural/runtime/fr-g2p.js",
    "neural/runtime/de-g2p.js",
    "neural/runtime/pl-g2p.js",
    "neural/runtime/espeak-g2p.js",
    "neural/models/ru/ru_RU-irina-medium.onnx",
    "neural/models/ru/ru_RU-irina-medium.onnx.json",
    "neural/ASSETS.sha256",
    "neural/THIRD-PARTY-NOTICES.md",
    "neural/licenses/onnxruntime-1.18.0-MIT.txt",
    "neural/licenses/phonemize-2.0.0-MIT.txt",
    "neural/licenses/piper-plus-g2p-0.4.2-MIT.txt",
    "neural/licenses/piper-voices-MIT.txt",
    "neural/licenses/ru_RU-irina-medium.MODEL_CARD"
  ],
  backgroundImportSnippets: [
    'importScripts(\n  "config.js",',
    "AI_NTTS_BACKEND_MANAGER",
    "AI_NTTS_SPEAK"
  ]
});

const content20 = readFileSync(join(extensionDir20, "content.js"), "utf8");
const background20 = readFileSync(join(extensionDir20, "background.js"), "utf8");
const offscreen20 = readFileSync(join(extensionDir20, "offscreen.js"), "utf8");
const offscreenHtml20 = readFileSync(join(extensionDir20, "offscreen.html"), "utf8");
const options20 = readFileSync(join(extensionDir20, "options.js"), "utf8");
const playback20 = readFileSync(join(extensionDir20, "tts", "playback-session.js"), "utf8");
const piper20 = readFileSync(join(extensionDir20, "neural", "piper-engine.js"), "utf8");
const manifest20 = json(join(extensionDir20, "manifest.json"));
const selectionReader20 = readFileSync(join(extensionDir20, "selection-reader.js"), "utf8");
const selectionReaderCss20 = readFileSync(join(extensionDir20, "selection-reader.css"), "utf8");
const supportedPagePatterns20 = manifest20.content_scripts.flatMap((entry) => entry.matches || []);
assert(background20.includes('contexts: ["selection"]'), "2.0 must expose selected-text playback from the context menu");
assert(!background20.includes("documentUrlPatterns:"), "2.0 selected-text menu must work on any injectible active tab");
assert(background20.includes('files: ["selection-reader.js"]'), "2.0 must inject the active-tab reader overlay");
assert(background20.includes("AI_NTTS_PAGE_MONITOR_CONFIG"), "2.0 page update monitor is missing");
assert(selectionReader20.includes("MutationObserver") && selectionReader20.includes("AI_NTTS_PLAYBACK_EVENT"), "2.0 reader overlay lacks monitoring or playback progress");
assert(selectionReader20.includes('CSS.highlights.set("ai-ntts-current-word"') && selectionReaderCss20.includes("::highlight(ai-ntts-current-word)"), "2.0 source-page word highlighting is missing");
assert(playback20.includes("event.charIndex") && playback20.includes('boundary: String(event?.type || "")'), "2.0 System TTS word boundaries are not forwarded");
assert(offscreen20.includes('notify(entry, "progress"'), "2.0 Local Neural playback progress is not forwarded");
for (const pattern of supportedPagePatterns20) {
  assert(background20.includes(JSON.stringify(pattern)), `2.0 update notice scope is missing ${pattern}`);
}
assert(!content20.includes("ensureHelperReady"), "2.0 content must not gate playback on helper setup");
assert(content20.includes("function runtimeMessageEvent()"), "2.0 content must guard playback listeners after extension reload");
assert(content20.includes('Promise.reject(new Error("Extension context invalidated"))'), "2.0 content must normalize missing runtime errors after extension reload");
assert(!content20.includes("chrome.runtime.onMessage.removeListener(this.eventListener)"), "2.0 content must not dereference an invalidated runtime while removing listeners");
assert(!`${content20}\n${background20}\n${offscreen20}`.includes("dataUrl"), "2.0 must not pass audio dataUrl through runtime messaging");
assert(!`${content20}\n${background20}\n${offscreen20}`.includes("AI_NTTS_PLAY_AUDIO"), "2.0 legacy audio message path must be absent");
assert(!`${content20}\n${background20}\n${offscreen20}`.includes("AI_NTTS_SYNTHESIZE"), "2.0 synthesis must remain inside offscreen");
assert(!playback20.includes("chrome.tts.onEvent"), "2.0 must use per-utterance chrome.tts onEvent callbacks");
assert(piper20.includes("ort.InferenceSession.create") && piper20.includes("session.run"), "2.0 Local Neural inference is missing");
assert(offscreen20.includes("AI_NTTS_PIPER.synthesize") && offscreen20.includes("new Audio"), "2.0 offscreen synthesis/playback path is incomplete");
assert(/\["ready", "packaged"\]\.includes\(normalizedState\)/.test(options20), "2.0 options must treat a bundled Local Neural model as ready");
assert(options20.includes('selectedPkg?.source === "bootstrap"'), "2.0 options must distinguish bundled bootstrap voices from downloaded HQ packages");
assert(options20.includes("voice-download-cancel"), "2.0 options must expose download cancel UI");
assert(options20.includes("AI_NTTS_VOICE_PACKAGE_CANCEL"), "2.0 options must request download cancellation");
assert(options20.includes("Базове озвучування готово"), "2.0 options must clarify base playback readiness");
  assert(offscreenHtml20.includes("voice-catalog.js") && offscreenHtml20.includes("neural/runtime/ort.wasm.min.js") && offscreenHtml20.includes("neural/runtime/ru-g2p.js") && offscreenHtml20.includes("neural/runtime/espeak-g2p.js"), "2.0 offscreen runtime order is incomplete");
assert(!offscreenHtml20.includes("piper_phonemize"), "2.0 still bundles the removed GPL-risk phonemizer path");
assert(manifest20.content_security_policy?.extension_pages === "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';", "2.0 WASM CSP is incorrect");

const neuralDir = join(extensionDir20, "neural");
checkCommand("sha256sum", ["-c", "ASSETS.sha256"], neuralDir);
assert(statSync(join(neuralDir, "models", "ru", "ru_RU-irina-medium.onnx")).size === 63201294, "2.0 Russian model size differs");
assert(sha256(join(neuralDir, "models", "ru", "ru_RU-irina-medium.onnx")) === "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa", "2.0 Russian model hash differs");
assert(sha256(join(neuralDir, "runtime", "ort.wasm.min.js")) === "90533a3fd7006df7f897c0d63c468996da5c8e430e39964d92ebe586c4996614", "2.0 ONNX Runtime JS hash differs");
assert(sha256(join(neuralDir, "runtime", "ort-wasm-simd.wasm")) === "f533b5f21790563d7556c611c3835ac65848ee326da2689aac54ed7d9cc8c6a4", "2.0 ONNX Runtime WASM hash differs");
assert(!recursiveFiles(neuralDir).some((file) => /piper_phonemize|ort-wasm-simd-threaded|ukrainian_tts-medium/.test(file)), "2.0 contains forbidden neural asset");

checkCommand("node", ["--check", join(root, "tools", "tts-contract-check.mjs")]);
checkCommand("node", ["--check", join(root, "tools", "neural-smoke.mjs")]);
checkCommand("node", ["--check", join(root, "tools", "voice-product-gate.mjs")]);
checkCommand("node", [join(root, "tools", "tts-contract-check.mjs")]);
checkCommand("node", [join(root, "tools", "voice-product-gate.mjs")]);

console.log("Release check PASS");
console.log(`Store ZIP SHA-256: ${sha256(storeZip)}`);
console.log(`Store 2.0 ZIP SHA-256: ${sha256(storeZip20)}`);
console.log(`Helper archive SHA-256: ${sha256(helperArchive)}`);
