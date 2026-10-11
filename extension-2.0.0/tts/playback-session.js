(() => {
  "use strict";

  const SESSION_KEY = "activeTtsSession";
  const TERMINALS_KEY = "ttsSessionTerminals";
  const MAX_TERMINALS = 12;
  const POLL_SAFETY_MS = 2000;
  const NEVER_STARTED_MS = 8000;

  let sessionWriteQueue = Promise.resolve();
  let pollTimer = null;

  function withSessionLock(task) {
    const run = sessionWriteQueue.catch(() => undefined).then(task);
    sessionWriteQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  function eventToStatus(eventType) {
    if (eventType === "end") return "ended";
    if (eventType === "pause") return "paused";
    if (["resume", "start", "word", "sentence"].includes(eventType)) return "playing";
    if (eventType === "error") return "error";
    if (eventType === "interrupted" || eventType === "cancelled") return "cancelled";
    return "playing";
  }

  function isTerminalStatus(status) {
    return ["ended", "cancelled", "error"].includes(status);
  }

  async function appendTerminal(sessionId, status, error = "") {
    const stored = await chrome.storage.session.get({ [TERMINALS_KEY]: [] });
    const terminals = Array.isArray(stored[TERMINALS_KEY])
      ? stored[TERMINALS_KEY].filter((entry) => entry?.sessionId !== sessionId)
      : [];
    terminals.push({ sessionId, status, backend: "system", ...(error ? { error } : {}) });
    await chrome.storage.session.set({ [TERMINALS_KEY]: terminals.slice(-MAX_TERMINALS) });
  }

  async function readActiveSession() {
    const stored = await chrome.storage.session.get({ [SESSION_KEY]: null });
    return stored[SESSION_KEY];
  }

  async function writeActiveSession(session) {
    if (session) await chrome.storage.session.set({ [SESSION_KEY]: session });
    else await chrome.storage.session.remove(SESSION_KEY);
  }

  function notifyTab(tabId, payload) {
    if (!Number.isInteger(tabId)) return;
    chrome.tabs.sendMessage(tabId, { type: "AI_NTTS_PLAYBACK_EVENT", ...payload }).catch(() => undefined);
  }

  function stopPollSafety() {
    if (!pollTimer) return;
    clearInterval(pollTimer);
    pollTimer = null;
  }

  async function finalizeSystemSession(session, status, error = "") {
    if (!session) return;
    const active = await readActiveSession();
    if (active?.sessionId !== session.sessionId) return;
    await appendTerminal(session.sessionId, status, error);
    await writeActiveSession(null);
    const textLength = Math.max(0, Number(session.textLength || 0));
    const charIndex = status === "ended"
      ? textLength
      : Math.max(0, Math.min(textLength, Number(session.charIndex || 0)));
    notifyTab(session.tabId, {
      sessionId: session.sessionId,
      status,
      error,
      backend: "system",
      charIndex,
      textLength,
      progress: textLength > 0 ? charIndex / textLength : 0
    });
    stopPollSafety();
  }

  async function handleSystemEvent(sessionId, event) {
    await withSessionLock(async () => {
      const active = await readActiveSession();
      if (!active || active.backend !== "system" || active.sessionId !== sessionId) return;
      const status = eventToStatus(event?.type);
      active.status = status;
      if (event?.type === "start" || ["word", "sentence", "resume"].includes(event?.type)) {
        active.startedAtEvent = true;
        active.heardSpeaking = true;
      }
      if (Number.isFinite(Number(event?.charIndex))) {
        active.charIndex = Math.max(0, Math.min(
          Number(active.textLength || 0),
          Number(event.charIndex)
        ));
      }
      if (event?.errorMessage) active.error = String(event.errorMessage);
      if (isTerminalStatus(status)) {
        await finalizeSystemSession(active, status, active.error || (status === "cancelled" ? "cancelled" : ""));
        return;
      }
      await writeActiveSession(active);
      notifyTab(active.tabId, {
        sessionId: active.sessionId,
        status,
        error: active.error || "",
        backend: "system",
        charIndex: Number(active.charIndex || 0),
        textLength: Number(active.textLength || 0),
        progress: active.textLength > 0 ? active.charIndex / active.textLength : 0,
        boundary: String(event?.type || "")
      });
    }).catch(() => undefined);
  }

  function startPollSafety() {
    stopPollSafety();
    pollTimer = setInterval(() => {
      withSessionLock(async () => {
        const active = await readActiveSession();
        if (!active || active.backend !== "system") {
          stopPollSafety();
          return;
        }
        if (active.status === "paused") return;
        const speaking = await AI_NTTS_SYSTEM_TTS.isSpeaking();
        if (speaking) {
          active.heardSpeaking = true;
          await writeActiveSession(active);
          return;
        }
        if (!active.heardSpeaking && !active.startedAtEvent) {
          const age = Date.now() - Number(active.startedAt || 0);
          if (age < NEVER_STARTED_MS) return;
          await finalizeSystemSession(active, "error", "never_started");
          return;
        }
        await finalizeSystemSession(active, "ended");
      }).catch(() => undefined);
    }, POLL_SAFETY_MS);
  }

  async function interruptActiveSystemSession(reason = "interrupted") {
    return withSessionLock(async () => {
      const active = await readActiveSession();
      if (!active || active.backend !== "system") return { ok: true, wasActive: false };
      await AI_NTTS_SYSTEM_TTS.stop();
      await finalizeSystemSession(active, "cancelled", reason);
      return { ok: true, wasActive: true };
    });
  }

  async function speakSystem(text, opts = {}, tabId = null) {
    await interruptActiveSystemSession("interrupted");
    const language = String(opts.language || "uk");
    const voiceName = await AI_NTTS_SYSTEM_TTS.resolveVoiceName(language, opts.voice);
    if (!voiceName) return { ok: false, error: "no_system_voice", errorCode: "no_system_voice" };

    const sessionId = String(opts.sessionId || crypto.randomUUID());
    const session = {
      sessionId,
      backend: "system",
      tabId: Number.isInteger(tabId) ? tabId : null,
      status: "playing",
      language,
      textLength: String(text || "").length,
      charIndex: 0,
      error: "",
      startedAt: Date.now(),
      startedAtEvent: false,
      heardSpeaking: false
    };
    await withSessionLock(() => writeActiveSession(session));
    try {
      await AI_NTTS_SYSTEM_TTS.speak(text, {
        voiceName,
        speed: opts.speed,
        pitch: opts.pitch,
        volume: opts.volume,
        onEvent(event) {
          handleSystemEvent(sessionId, event).catch(() => undefined);
        }
      });
    } catch (error) {
      const message = String(error?.message || error);
      await withSessionLock(() => finalizeSystemSession(session, "error", message));
      return { ok: false, error: message };
    }
    const accepted = await withSessionLock(async () => {
      const active = await readActiveSession();
      if (!active || active.sessionId !== sessionId || active.backend !== "system") return null;
      return { status: active.status, error: active.error || "" };
    });
    if (accepted) {
      notifyTab(session.tabId, {
        sessionId,
        status: accepted.status,
        error: accepted.error,
        backend: "system",
        charIndex: Number(session.charIndex || 0),
        textLength: Number(session.textLength || 0),
        progress: session.textLength > 0 ? session.charIndex / session.textLength : 0
      });
      startPollSafety();
    }
    return { ok: true, sessionId, backend: "system", completed: !accepted };
  }

  async function controlSystem(sessionId, action) {
    return withSessionLock(async () => {
      const active = await readActiveSession();
      if (!active || active.sessionId !== sessionId || active.backend !== "system") {
        return { ok: false, error: "no active session" };
      }
      if (action === "stop") {
        await AI_NTTS_SYSTEM_TTS.stop();
        await finalizeSystemSession(active, "cancelled", "cancelled");
        return { ok: true };
      }
      if (action === "pause") {
        await AI_NTTS_SYSTEM_TTS.pause();
        active.status = "paused";
        await writeActiveSession(active);
        notifyTab(active.tabId, {
          sessionId,
          status: "paused",
          backend: "system",
          charIndex: Number(active.charIndex || 0),
          textLength: Number(active.textLength || 0),
          progress: active.textLength > 0 ? active.charIndex / active.textLength : 0
        });
        return { ok: true };
      }
      if (action === "resume") {
        await AI_NTTS_SYSTEM_TTS.resume();
        active.status = "playing";
        await writeActiveSession(active);
        notifyTab(active.tabId, {
          sessionId,
          status: "playing",
          backend: "system",
          charIndex: Number(active.charIndex || 0),
          textLength: Number(active.textLength || 0),
          progress: active.textLength > 0 ? active.charIndex / active.textLength : 0
        });
        startPollSafety();
        return { ok: true };
      }
      return { ok: false, error: "unsupported audio control" };
    });
  }

  async function sessionStatus(sessionId) {
    await sessionWriteQueue.catch(() => undefined);
    const active = await readActiveSession();
    if (active?.sessionId === sessionId) {
      return {
        ok: true,
        known: true,
        status: active.status,
        backend: "system",
        error: active.error || "",
        charIndex: Number(active.charIndex || 0),
        textLength: Number(active.textLength || 0),
        progress: active.textLength > 0 ? active.charIndex / active.textLength : 0
      };
    }
    const stored = await chrome.storage.session.get({ [TERMINALS_KEY]: [] });
    const terminals = Array.isArray(stored[TERMINALS_KEY]) ? stored[TERMINALS_KEY] : [];
    const terminal = [...terminals].reverse().find((entry) => entry?.sessionId === sessionId);
    if (terminal) {
      return {
        ok: true,
        known: true,
        status: terminal.status,
        backend: "system",
        error: terminal.error || ""
      };
    }
    return { ok: true, known: false, status: "cancelled", backend: "system", error: "unknown session" };
  }

  globalThis.AI_NTTS_PLAYBACK = Object.freeze({
    speakSystem,
    controlSystem,
    sessionStatus,
    systemAvailable: (language) => AI_NTTS_SYSTEM_TTS.hasVoiceForLanguage(language),
    interruptActiveSystemSession
  });
})();
