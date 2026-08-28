#!/usr/bin/env node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const extensionDir = join(root, "extension-2.0.0");
const chromePath = process.env.CHROME_BIN || chromium.executablePath();
const profileDir = mkdtempSync(join(tmpdir(), "ai-ntts-neural-smoke-"));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function runtimeMessage(page, message) {
  return page.evaluate(async (payload) => {
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`Runtime message timed out: ${payload.type}`)), 120000);
    });
    return Promise.race([chrome.runtime.sendMessage(payload), timeout]);
  }, message);
}

async function waitForStatus(page, sessionId, expected, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let latest = null;
  while (Date.now() < deadline) {
    latest = await runtimeMessage(page, { type: "AI_NTTS_PLAYBACK_STATUS", sessionId });
    if (expected.includes(latest?.status)) return latest;
    await page.waitForTimeout(150);
  }
  throw new Error(`Session ${sessionId} did not reach ${expected.join("/")}; latest=${JSON.stringify(latest)}`);
}

let context;
try {
  context = await chromium.launchPersistentContext(profileDir, {
    headless: process.env.HEADLESS === "1",
    executablePath: chromePath,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      "--autoplay-policy=no-user-gesture-required",
      "--disable-gpu",
      "--no-sandbox"
    ]
  });

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 30000 });
  const extensionId = new URL(worker.url()).host;
  assert(extensionId, "Could not determine unpacked extension id");

  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => globalThis.AI_NTTS_SHARED && chrome?.runtime?.id, null, { timeout: 30000 });

  const cases = [
    {
      language: "uk",
      voice: "uk-UA-PolinaNeural",
      text: "Вітаю! Це перевірка локального нейронного синтезу українською мовою. ".repeat(4)
    },
    {
      language: "ru",
      voice: "ru-RU-DmitryNeural",
      text: "Здравствуйте! Это проверка локального нейронного синтеза на русском языке. ".repeat(4)
    }
  ];
  const results = [];

  for (const sample of cases) {
    const prepared = await runtimeMessage(page, {
      type: "AI_NTTS_PREPARE_LOCAL_NEURAL",
      language: sample.language
    });
    assert(prepared?.ok && prepared.state === "ready", `${sample.language} model preparation failed: ${JSON.stringify(prepared)}`);

    const requestId = `smoke-${sample.language}-${crypto.randomUUID()}`;
    const spoken = await runtimeMessage(page, {
      type: "AI_NTTS_SPEAK",
      requestId,
      text: sample.text,
      payload: {
        language: sample.language,
        voice: sample.voice,
        speed: 1.05,
        pitch: 0,
        volume: 0.12
      }
    });
    assert(spoken?.ok, `${sample.language} synthesis failed: ${JSON.stringify(spoken)}`);
    assert(spoken.backend === "local-neural", `${sample.language} used ${spoken.backend}, expected local-neural`);
    assert(spoken.sessionId === requestId, `${sample.language} session id contract regressed`);
    assert(!Object.hasOwn(spoken, "dataUrl"), `${sample.language} leaked audio through runtime messaging`);
    assert(Number(spoken.sampleRate) === 22050, `${sample.language} returned wrong sample rate`);

    const playing = await waitForStatus(page, requestId, ["playing"]);
    const paused = await runtimeMessage(page, {
      type: "AI_NTTS_PLAYBACK_CONTROL",
      action: "pause",
      sessionId: requestId
    });
    assert(paused?.ok, `${sample.language} pause failed: ${JSON.stringify(paused)}`);
    await waitForStatus(page, requestId, ["paused"]);

    const resumed = await runtimeMessage(page, {
      type: "AI_NTTS_PLAYBACK_CONTROL",
      action: "resume",
      sessionId: requestId
    });
    assert(resumed?.ok, `${sample.language} resume failed: ${JSON.stringify(resumed)}`);
    await waitForStatus(page, requestId, ["playing"]);

    const stopped = await runtimeMessage(page, {
      type: "AI_NTTS_PLAYBACK_CONTROL",
      action: "stop",
      sessionId: requestId
    });
    assert(stopped?.ok, `${sample.language} stop failed: ${JSON.stringify(stopped)}`);
    const terminal = await waitForStatus(page, requestId, ["cancelled"]);
    results.push({
      language: sample.language,
      backend: spoken.backend,
      voiceId: spoken.voiceId,
      sampleRate: spoken.sampleRate,
      chunks: spoken.chunks,
      controls: [playing.status, "paused", "playing", terminal.status]
    });
  }

  console.log("Local Neural browser smoke PASS");
  console.log(JSON.stringify({ chrome: await context.browser()?.version(), extensionId, results }, null, 2));
} finally {
  if (context) await context.close().catch(() => undefined);
  rmSync(profileDir, { recursive: true, force: true });
}
