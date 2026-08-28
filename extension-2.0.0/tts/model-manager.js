(() => {
  "use strict";

  const PREP_KEY = "localNeuralPrep";
  const prepPromises = new Map();
  let prepWriteQueue = Promise.resolve();

  async function readPrepState() {
    await prepWriteQueue.catch(() => undefined);
    const stored = await chrome.storage.local.get({ [PREP_KEY]: {} });
    return stored[PREP_KEY] && typeof stored[PREP_KEY] === "object" ? stored[PREP_KEY] : {};
  }

  function writeLanguageState(language, patch) {
    const run = prepWriteQueue.catch(() => undefined).then(async () => {
      const stored = await chrome.storage.local.get({ [PREP_KEY]: {} });
      const prep = stored[PREP_KEY] && typeof stored[PREP_KEY] === "object"
        ? { ...stored[PREP_KEY] }
        : {};
      prep[language] = { ...(prep[language] || {}), ...patch, updatedAt: Date.now() };
      await chrome.storage.local.set({ [PREP_KEY]: prep });
      return prep[language];
    });
    prepWriteQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function status(language) {
    if (!AI_NTTS_LOCAL_NEURAL.isSupported(language)) {
      return { ok: true, supported: false, packaged: false, state: "unsupported", language };
    }
    try {
      const live = await AI_NTTS_LOCAL_NEURAL.status(language);
      await writeLanguageState(language, {
        state: live.state,
        voiceId: live.voiceId || "",
        error: ""
      });
      return live;
    } catch (error) {
      const message = String(error?.message || error);
      await writeLanguageState(language, { state: "error", error: message });
      return { ok: false, supported: true, packaged: true, state: "error", language, error: message };
    }
  }

  async function preferredReady(language) {
    return (await status(language))?.state === "ready";
  }

  function startBackgroundPrep(language) {
    const normalized = AI_NTTS_LOCAL_NEURAL.normalizeLanguage(language);
    if (!normalized) return Promise.resolve({ ok: false, state: "unsupported", language: normalized });
    if (prepPromises.has(normalized)) return prepPromises.get(normalized);
    const promise = (async () => {
      await writeLanguageState(normalized, { state: "preparing", error: "" });
      try {
        const result = await AI_NTTS_LOCAL_NEURAL.prepareModel(normalized);
        await writeLanguageState(normalized, {
          state: result?.ok ? "ready" : (result?.state || "error"),
          voiceId: result?.voiceId || "",
          error: result?.ok ? "" : String(result?.error || "model preparation failed")
        });
        return result;
      } catch (error) {
        const message = String(error?.message || error);
        await writeLanguageState(normalized, { state: "error", error: message });
        return { ok: false, state: "error", language: normalized, error: message };
      } finally {
        prepPromises.delete(normalized);
      }
    })();
    prepPromises.set(normalized, promise);
    return promise;
  }

  async function summary() {
    const byLanguage = {};
    for (const language of AI_NTTS_LOCAL_NEURAL.SUPPORTED_LANGUAGES) {
      byLanguage[language] = await status(language);
    }
    return { ok: true, byLanguage };
  }

  globalThis.AI_NTTS_MODEL_MANAGER = Object.freeze({
    readPrepState,
    status,
    preferredReady,
    startBackgroundPrep,
    summary
  });
})();
