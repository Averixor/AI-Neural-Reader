(() => {
  "use strict";

  const PREP_KEY = "localNeuralPrep";
  const prepPromises = new Map();
  let prepWriteQueue = Promise.resolve();

  function prepKey(language, voiceId = "") {
    return voiceId ? `${language}:${voiceId}` : language;
  }

  function resolveVoiceForLanguage(language, voiceId = null) {
    const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
    if (voiceId && catalog?.BY_VOICE_ID?.[voiceId]) return voiceId;
    if (catalog?.normalizeVoiceId) {
      return catalog.normalizeVoiceId(voiceId, language) || catalog.DEFAULT_VOICE_BY_LANGUAGE?.[language] || "";
    }
    return voiceId || catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[language] || "";
  }

  async function readPrepState() {
    await prepWriteQueue.catch(() => undefined);
    const stored = await chrome.storage.local.get({ [PREP_KEY]: {} });
    return stored[PREP_KEY] && typeof stored[PREP_KEY] === "object" ? stored[PREP_KEY] : {};
  }

  function readStoredEntry(prep, language, voiceId) {
    const keyed = prepKey(language, voiceId);
    if (prep[keyed]) return prep[keyed];
    // Legacy flat language key — only when it matches the same voiceId (or voice unknown).
    const legacy = prep[language];
    if (!legacy) return null;
    if (!voiceId || !legacy.voiceId || legacy.voiceId === voiceId) return legacy;
    return null;
  }

  function writeVoiceState(language, voiceId, patch) {
    const key = prepKey(language, voiceId);
    const run = prepWriteQueue.catch(() => undefined).then(async () => {
      const stored = await chrome.storage.local.get({ [PREP_KEY]: {} });
      const prep = stored[PREP_KEY] && typeof stored[PREP_KEY] === "object"
        ? { ...stored[PREP_KEY] }
        : {};
      prep[key] = {
        ...(prep[key] || {}),
        ...patch,
        language,
        voiceId: voiceId || patch.voiceId || "",
        updatedAt: Date.now()
      };
      await chrome.storage.local.set({ [PREP_KEY]: prep });
      return prep[key];
    });
    prepWriteQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function status(language, voiceId = null) {
    if (!AI_NTTS_LOCAL_NEURAL.isSupported(language)) {
      return { ok: true, supported: false, packaged: false, state: "unsupported", language };
    }
    const resolvedVoice = resolveVoiceForLanguage(language, voiceId);
    try {
      const live = await AI_NTTS_LOCAL_NEURAL.status(language, resolvedVoice);
      await writeVoiceState(language, live.voiceId || resolvedVoice, {
        state: live.state,
        voiceId: live.voiceId || resolvedVoice || "",
        error: ""
      });
      return { ...live, voiceId: live.voiceId || resolvedVoice };
    } catch (error) {
      const message = String(error?.message || error);
      await writeVoiceState(language, resolvedVoice, {
        state: "error",
        error: message,
        voiceId: resolvedVoice || ""
      });
      return {
        ok: false,
        supported: true,
        packaged: true,
        state: "error",
        language,
        voiceId: resolvedVoice,
        error: message
      };
    }
  }

  async function preferredReady(language, voiceId = null) {
    return (await status(language, voiceId))?.state === "ready";
  }

  function startBackgroundPrep(language, voiceId = null) {
    const normalized = AI_NTTS_LOCAL_NEURAL.normalizeLanguage(language);
    if (!normalized) return Promise.resolve({ ok: false, state: "unsupported", language: normalized });
    const resolvedVoice = resolveVoiceForLanguage(normalized, voiceId);
    const key = prepKey(normalized, resolvedVoice);
    if (prepPromises.has(key)) return prepPromises.get(key);
    const promise = (async () => {
      await writeVoiceState(normalized, resolvedVoice, { state: "preparing", error: "", voiceId: resolvedVoice });
      try {
        const result = await AI_NTTS_LOCAL_NEURAL.prepareModel(normalized, resolvedVoice);
        await writeVoiceState(normalized, result?.voiceId || resolvedVoice, {
          state: result?.ok ? "ready" : (result?.state || "error"),
          voiceId: result?.voiceId || resolvedVoice || "",
          error: result?.ok ? "" : String(result?.error || "model preparation failed")
        });
        return result;
      } catch (error) {
        const message = String(error?.message || error);
        await writeVoiceState(normalized, resolvedVoice, { state: "error", error: message, voiceId: resolvedVoice });
        return { ok: false, state: "error", language: normalized, voiceId: resolvedVoice, error: message };
      } finally {
        prepPromises.delete(key);
      }
    })();
    prepPromises.set(key, promise);
    return promise;
  }

  async function selectedVoicesFromSettings() {
    const defaults = globalThis.AI_NTTS_SHARED?.DEFAULT_SETTINGS || {};
    const stored = await chrome.storage.local.get(defaults);
    const settings = globalThis.AI_NTTS_SHARED?.normalizeSettings
      ? AI_NTTS_SHARED.normalizeSettings(stored)
      : { ...defaults, ...stored };
    return settings;
  }

  async function summary() {
    const settings = await selectedVoicesFromSettings();
    const byLanguage = {};
    const byVoiceId = {};
    for (const language of AI_NTTS_LOCAL_NEURAL.SUPPORTED_LANGUAGES) {
      const selectedVoice = globalThis.AI_NTTS_SHARED?.voiceForLanguage
        ? AI_NTTS_SHARED.voiceForLanguage(settings, language)
        : resolveVoiceForLanguage(language, null);
      const live = await status(language, selectedVoice);
      byLanguage[language] = live;
      if (live.voiceId) byVoiceId[live.voiceId] = live;
    }
    return { ok: true, byLanguage, byVoiceId };
  }

  globalThis.AI_NTTS_MODEL_MANAGER = Object.freeze({
    readPrepState,
    prepKey,
    readStoredEntry,
    status,
    preferredReady,
    startBackgroundPrep,
    summary
  });
})();
