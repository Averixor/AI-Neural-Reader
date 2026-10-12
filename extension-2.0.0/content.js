(() => {
  "use strict";

  const shared = globalThis.AI_NTTS_SHARED;
  if (!shared || globalThis.__AI_NTTS_CONTENT_LOADED__) return;
  globalThis.__AI_NTTS_CONTENT_LOADED__ = true;

  const SITE_PROFILES = [
    {
      hosts: ["chatgpt.com", "chat.openai.com"],
      selectors: ['[data-message-author-role="assistant"]']
    },
    {
      hosts: ["gemini.google.com"],
      selectors: ["model-response", '[data-test-id="model-response"]']
    },
    {
      hosts: ["claude.ai"],
      selectors: [
        '[data-testid="assistant-message"]',
        '[data-is-streaming][class*="font-claude"]',
        '.font-claude-response'
      ]
    },
    {
      hosts: ["chat.deepseek.com"],
      selectors: ['[data-role="assistant"]', ".ds-markdown"]
    },
    {
      hosts: ["grok.com", "x.com"],
      selectors: [
        '[data-message-author-role="assistant"]',
        '[data-testid="assistant-message"]',
        '[data-role="assistant"]'
      ]
    },
    {
      hosts: ["chat.qwen.ai"],
      selectors: ['[data-role="assistant"]', '[data-testid="assistant-message"]', ".qwen-markdown"]
    },
    {
      hosts: ["www.perplexity.ai", "perplexity.ai"],
      selectors: ['[data-testid="answer"]', '[data-testid="copilot-answer"]', "main .prose"]
    },
    {
      hosts: ["poe.com"],
      selectors: [".Message_botMessageBubble", '[data-testid="bot-message"]']
    },
    {
      hosts: ["chat.mistral.ai", "chat.groq.com"],
      selectors: ['[data-role="assistant"]', '[data-testid="assistant-message"]', ".prose"]
    }
  ];

  const GENERIC_SELECTORS = [
    '[data-message-author-role="assistant"]',
    '[data-author="assistant"]',
    '[data-role="assistant"]',
    '[data-testid*="assistant-message"]'
  ];

  let settings = shared.normalizeSettings();
  let autoReadReady = false;
  let scanTimer = null;
  const autoStateByMessage = new WeakMap();

  function runtimeMessageEvent() {
    try {
      const event = globalThis.chrome?.runtime?.onMessage;
      return event && typeof event.addListener === "function" && typeof event.removeListener === "function"
        ? event
        : null;
    } catch (_) {
      return null;
    }
  }

  function sendRuntimeMessage(message) {
    try {
      const runtime = globalThis.chrome?.runtime;
      if (!runtime || typeof runtime.sendMessage !== "function") {
        return Promise.reject(new Error("Extension context invalidated"));
      }
      return Promise.resolve(runtime.sendMessage(message));
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function showToast(message, state = "info") {
    let toast = document.getElementById("ai-ntts-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ai-ntts-toast";
      toast.setAttribute("role", "status");
      document.documentElement.appendChild(toast);
    }
    toast.dataset.state = state;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => { toast.hidden = true; }, state === "error" ? 9000 : 5000);
  }

  function helperIssueState(errorOrStatus) {
    if (errorOrStatus && typeof errorOrStatus === "object" && errorOrStatus.state) {
      return errorOrStatus.state;
    }
    const message = String(errorOrStatus?.message || errorOrStatus || "");
    if (/Failed to fetch|NetworkError|ERR_CONNECTION_REFUSED|speech helper timed out|unreachable/i.test(message)) {
      return "unreachable";
    }
    if (/unauthorized|HTTP 401/i.test(message)) return "unauthorized";
    if (/not paired|pair the local helper|unpaired|token is too short/i.test(message)) return "unpaired";
    return "other";
  }

  function setupGuideForState(state, platformGuide) {
    const guide = platformGuide || {};
    if (state === "unpaired") {
      return {
        title: `Потрібен Helper token (${guide.osName || "ваша ОС"})`,
        steps: Array.isArray(guide.unpairedSteps) ? guide.unpairedSteps : []
      };
    }
    if (state === "unauthorized") {
      return {
        title: `Token не підходить (${guide.osName || "ваша ОС"})`,
        steps: Array.isArray(guide.unauthorizedSteps) ? guide.unauthorizedSteps : []
      };
    }
    if (guide.supported === false) {
      return {
        title: `Helper недоступний на ${guide.osName || "цій платформі"}`,
        steps: Array.isArray(guide.setupSteps) ? guide.setupSteps : []
      };
    }
    return {
      title: `Потрібна локальна служба (${guide.osName || "ваша ОС"})`,
      steps: Array.isArray(guide.setupSteps) ? guide.setupSteps : []
    };
  }

  async function currentPlatformGuide() {
    if (globalThis.AI_NTTS_PLATFORM?.currentGuide) {
      const result = await globalThis.AI_NTTS_PLATFORM.currentGuide();
      return result?.guide || {};
    }
    return globalThis.AI_NTTS_PLATFORM_GUIDES?.linux || {};
  }

  function openSetupOptions() {
    return sendRuntimeMessage({ type: "AI_NTTS_OPEN_OPTIONS", focusSetup: true }).catch(() => undefined);
  }

  async function showSetupPanel(state = "unreachable") {
    const platformGuide = await currentPlatformGuide();
    const guide = setupGuideForState(state, platformGuide);
    const steps = Array.isArray(guide.steps) ? guide.steps : [];
    const installCommand = platformGuide.installCommand || "";
    const showInstall = state === "unreachable" && platformGuide.supported !== false && installCommand;
    let panel = document.getElementById("ai-ntts-setup");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "ai-ntts-setup";
      panel.hidden = true;
      panel.innerHTML = `
        <div class="ai-ntts-setup-card" role="dialog" aria-labelledby="ai-ntts-setup-title">
          <button type="button" class="ai-ntts-setup-close" aria-label="Закрити">×</button>
          <p class="ai-ntts-setup-platform"></p>
          <h3 id="ai-ntts-setup-title"></h3>
          <p class="ai-ntts-setup-why"></p>
          <ol class="ai-ntts-setup-steps"></ol>
          <div class="ai-ntts-setup-command-wrap">
            <p class="ai-ntts-setup-command-label"><strong></strong></p>
            <pre class="ai-ntts-setup-command"></pre>
            <button type="button" class="ai-ntts-setup-copy-install">Копіювати команду</button>
          </div>
          <div class="ai-ntts-setup-actions">
            <button type="button" class="ai-ntts-setup-open">Відкрити налаштування</button>
            <button type="button" class="ai-ntts-setup-dismiss">Закрити</button>
          </div>
        </div>`;
      document.documentElement.appendChild(panel);
      panel.querySelector(".ai-ntts-setup-close").addEventListener("click", () => { panel.hidden = true; });
      panel.querySelector(".ai-ntts-setup-dismiss").addEventListener("click", () => { panel.hidden = true; });
      panel.querySelector(".ai-ntts-setup-open").addEventListener("click", () => {
        openSetupOptions();
        panel.hidden = true;
      });
      panel.querySelector(".ai-ntts-setup-copy-install").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const command = panel.dataset.installCommand || "";
        if (!command) {
          button.textContent = "Відкрийте Settings";
          return;
        }
        try {
          await navigator.clipboard.writeText(command);
          button.textContent = "Скопійовано";
        } catch (_error) {
          button.textContent = "Не вдалося — скопіюйте з Settings";
        }
        setTimeout(() => { button.textContent = "Копіювати команду"; }, 1800);
      });
      panel.addEventListener("click", (event) => {
        if (event.target === panel) panel.hidden = true;
      });
    }

    panel.dataset.installCommand = installCommand;
    panel.querySelector(".ai-ntts-setup-platform").textContent = platformGuide.osName
      ? `Визначено: ${platformGuide.osName}${platformGuide.terminalName ? ` · ${platformGuide.terminalName}` : ""}`
      : "";
    panel.querySelector("#ai-ntts-setup-title").textContent = guide.title || "Потрібна локальна служба";
    panel.querySelector(".ai-ntts-setup-why").textContent = platformGuide.whyNoAutoInstall || "";
    const list = panel.querySelector(".ai-ntts-setup-steps");
    list.replaceChildren(...steps.map((step) => {
      const item = document.createElement("li");
      item.textContent = step;
      return item;
    }));
    const commandWrap = panel.querySelector(".ai-ntts-setup-command-wrap");
    commandWrap.hidden = !showInstall;
    if (showInstall) {
      panel.querySelector(".ai-ntts-setup-command-label strong").textContent =
        platformGuide.installLabel || "Команда встановлення:";
      panel.querySelector(".ai-ntts-setup-command").textContent = installCommand;
    }
    panel.hidden = false;
  }

  function handleInvalidatedContext(error, controls = null) {
    const message = String(error?.message || error);
    if (!/Extension context invalidated/i.test(message)) return false;
    const hint = "AI Neural Reader оновлено. Оновіть сторінку (Ctrl+R).";
    showToast(hint, "error");
    setControlsState(controls, "error", "Оновіть сторінку");
    return true;
  }

  function friendlyPlaybackError(error, platformGuide = null) {
    const message = String(error?.message || error || "");
    if (/no_system_voice|System voice unavailable/i.test(message)) {
      return "Системний голос для цієї мови недоступний. Відкрийте Settings і завантажте Local Neural пакет.";
    }
    if (/Local Neural|local_neural|model|WASM|ONNX|phonem|package_missing|playback_timeout/i.test(message)) {
      return `Не вдалося підготувати Local Neural: ${message}. Перевірте статус голосу в Settings.`;
    }
    if (/No TTS backend|no_tts_backend/i.test(message)) {
      return "Немає доступного бекенда TTS. Перевірте System TTS або завантажте Local Neural у Settings.";
    }
    if (!settings.legacyHelperEnabled) {
      if (/Failed to fetch|NetworkError|ERR_CONNECTION|unreachable/i.test(message)) {
        return "Не вдалося завантажити голос або підготувати озвучення. Відкрийте Settings і перевірте статус пакетів.";
      }
      if (/premium required/i.test(message)) {
        return "Ця мова входить у Premium. Відкрийте Settings і активуйте ліцензію.";
      }
      return message;
    }
    const guide = platformGuide || {};
    const osName = guide.osName || "вашій ОС";
    const tokenPath = guide.tokenPath || "~/.config/ai-tts-helper/token";
    const terminalName = guide.terminalName || "терміналі";
    const state = helperIssueState(error);
    if (state === "unreachable") {
      return `Локальна служба не встановлена або не запущена (${osName}). Відкрийте інструкцію в панелі — виконайте команду в ${terminalName}, потім під’єднайте token у Settings.`;
    }
    if (state === "unpaired") {
      return "Служба працює, але Helper token ще не під’єднано. Вставте шестизначний код у Settings і натисніть «Під’єднати».";
    }
    if (state === "unauthorized") {
      return `Збережений token відхилено. Скопіюйте актуальний token з ${tokenPath} і під’єднайте знову.`;
    }
    if (/premium required/i.test(message)) {
      return "Ця мова входить у Premium. Відкрийте Settings і активуйте ліцензію.";
    }
    if (/Enable online Neural Voices/i.test(message)) {
      return "Увімкніть «Використовувати онлайн Neural Voices» у Settings або встановіть локальну Piper-модель для цієї мови.";
    }
    return message;
  }

  function setControlsState(controls, state, detail = "") {
    if (!controls) return;
    controls.dataset.state = state;
    const play = controls.querySelector('[data-ai-ntts-action="play"]');
    const pause = controls.querySelector('[data-ai-ntts-action="pause"]');
    const stop = controls.querySelector('[data-ai-ntts-action="stop"]');
    if (play) {
      play.textContent = state === "loading" ? "⌛" : state === "error" ? "⚠" : "🔊";
      play.title = detail || "Озвучити повідомлення";
    }
    if (pause) {
      pause.textContent = state === "paused" ? "▶" : "⏸";
      pause.title = state === "paused" ? "Продовжити" : "Пауза";
      pause.disabled = !["playing", "paused"].includes(state);
    }
    if (stop) stop.disabled = !["loading", "playing", "paused"].includes(state);
  }

  function cleanElementText(element) {
    const clone = element.cloneNode(true);
    clone.querySelectorAll(
      ".ai-ntts-controls, script, style, noscript, button, textarea, input, select, svg, canvas, audio, video, [aria-hidden=\"true\"]"
    ).forEach((node) => node.remove());
    clone.querySelectorAll(
      "sup, [data-testid*=citation], [class*=citation], [class*=source-link], [data-footnote-ref]"
    ).forEach((node) => node.remove());
    if (!settings.readCode) {
      clone.querySelectorAll("pre, code, kbd, samp").forEach((node) => node.remove());
    }
    if (!settings.readLinks) {
      clone.querySelectorAll("a").forEach((link) => {
        link.replaceWith(document.createTextNode(link.textContent || ""));
      });
    }
    return shared.cleanPlainText(clone.innerText || clone.textContent || "", settings);
  }

  class PlaybackManager {
    constructor() {
      this.job = 0;
      this.queue = [];
      this.liveOpen = false;
      this.controls = null;
      this.audioActive = false;
      this.audioPaused = false;
      this.playbackId = null;
      this.playbackBackend = null;
      this.requestIds = new Set();
      this.eventListener = null;
    }

    bindPlaybackEvents(job, sessionId) {
      this.unbindPlaybackEvents();
      const messageEvent = runtimeMessageEvent();
      if (!messageEvent) return;
      this.eventListener = (message) => {
        if (job !== this.job || message?.type !== "AI_NTTS_PLAYBACK_EVENT") return;
        if (message.sessionId !== sessionId) return;
        if (message.status === "paused") {
          this.audioPaused = true;
          setControlsState(this.controls, "paused");
        }
        if (message.status === "playing") {
          this.audioPaused = false;
          setControlsState(this.controls, "playing", this.backendLabel(this.playbackBackend));
        }
      };
      try {
        messageEvent.addListener(this.eventListener);
      } catch (_) {
        this.eventListener = null;
      }
    }

    unbindPlaybackEvents() {
      if (!this.eventListener) return;
      const listener = this.eventListener;
      this.eventListener = null;
      const messageEvent = runtimeMessageEvent();
      if (!messageEvent) return;
      try {
        messageEvent.removeListener(listener);
      } catch (_) {
        // A reloaded extension invalidates old content-script event objects.
      }
    }

    backendLabel(backend) {
      if (backend === "system") return "Системний голос Chrome";
      if (backend === "local-neural") return "Local Neural — працює на пристрої";
      if (backend === "legacy") return "Legacy Helper (Advanced)";
      return "Локальне озвучування";
    }

    cancelSynthesisRequests() {
      for (const requestId of this.requestIds) {
        sendRuntimeMessage({ type: "AI_NTTS_CANCEL", requestId }).catch(() => undefined);
      }
      this.requestIds.clear();
    }

    resetLocalState(controls = this.controls, state = "idle", detail = "") {
      this.job += 1;
      this.liveOpen = false;
      this.queue = [];
      this.cancelSynthesisRequests();
      this.unbindPlaybackEvents();
      this.audioActive = false;
      this.audioPaused = false;
      this.playbackId = null;
      this.playbackBackend = null;
      setControlsState(controls, state, detail);
      this.controls = null;
    }

    stop(silent = false) {
      const playbackId = this.playbackId;
      if (this.audioActive && playbackId) {
        sendRuntimeMessage({
          type: "AI_NTTS_PLAYBACK_CONTROL",
          action: "stop",
          sessionId: playbackId
        }).catch(() => undefined);
      }
      this.resetLocalState();
      if (!silent) {
        showToast("Озвучування зупинено");
      }
    }

    togglePause(controls) {
      if (!this.audioActive || controls !== this.controls) return;
      const action = this.audioPaused ? "resume" : "pause";
      sendRuntimeMessage({
        type: "AI_NTTS_PLAYBACK_CONTROL",
        action,
        sessionId: this.playbackId
      }).then((response) => {
        if (!response?.ok) throw new Error(response?.error || "audio control failed");
        this.audioPaused = action === "pause";
        setControlsState(controls, this.audioPaused ? "paused" : "playing");
      }).catch((error) => {
        if (!handleInvalidatedContext(error, controls)) {
          setControlsState(controls, "error", String(error?.message || error));
        }
      });
    }

    playText(text, controls = null) {
      const chunks = shared.splitIntoChunks(text);
      if (!chunks.length) {
        showToast("Немає тексту для озвучування", "error");
        return;
      }
      this.stop(true);
      const job = this.job;
      this.controls = controls;
      this.queue.push(...chunks);
      this.liveOpen = false;
      setControlsState(controls, "loading");
      this.run(job).catch((error) => this.fail(job, error));
    }

    beginLive(controls) {
      if (controls === this.controls && this.liveOpen) return;
      this.stop(true);
      const job = this.job;
      this.controls = controls;
      this.liveOpen = true;
      setControlsState(controls, "loading", "Автоматичне озвучування нової відповіді");
      this.run(job).catch((error) => this.fail(job, error));
    }

    appendLive(text, controls) {
      const chunks = shared.splitIntoChunks(text);
      if (!chunks.length) return;
      if (controls !== this.controls) this.beginLive(controls);
      else if (!this.liveOpen) this.liveOpen = true;
      this.queue.push(...chunks);
    }

    finishLive(controls) {
      if (controls === this.controls) this.liveOpen = false;
    }

    async requestSpeak(text, job) {
      const language = settings.languageMode === "auto"
        ? shared.detectLanguage(text, settings.defaultLanguage)
        : settings.languageMode;
      const requestId = `${Date.now()}-${crypto.randomUUID()}`;
      this.requestIds.add(requestId);
      const payload = {
        language,
        voice: shared.voiceForLanguage(settings, language),
        speed: settings.speed,
        pitch: settings.pitch,
        volume: 1
      };
      try {
        const response = await sendRuntimeMessage({
          type: "AI_NTTS_SPEAK",
          requestId,
          text,
          payload
        });
        if (job !== this.job) throw new Error("cancelled");
        if (!response?.ok) throw new Error(response?.error || "TTS error");
        return response;
      } finally {
        this.requestIds.delete(requestId);
      }
    }

    async waitForPlaybackSession(sessionId, job) {
      this.bindPlaybackEvents(job, sessionId);
      while (job === this.job && this.playbackId === sessionId) {
        const status = await sendRuntimeMessage({
          type: "AI_NTTS_PLAYBACK_STATUS",
          sessionId
        });
        if (job !== this.job || this.playbackId !== sessionId) return;
        if (!status?.ok) throw new Error(status?.error || "Не вдалося отримати стан відтворення");
        if (status.status === "playing" || status.status === "paused" || status.status === "preparing") {
          await new Promise((resolve) => setTimeout(resolve, 400));
          continue;
        }
        this.audioActive = false;
        this.audioPaused = false;
        this.playbackId = null;
        this.playbackBackend = null;
        this.unbindPlaybackEvents();
        if (status.status === "ended") return;
        throw new Error(status.error || status.status || "Помилка відтворення");
      }
    }

    async playResponse(response, job) {
      if (job !== this.job) return;
      this.audioActive = true;
      this.audioPaused = false;
      const sessionId = String(response.sessionId || crypto.randomUUID());
      this.playbackId = sessionId;
      this.playbackBackend = response.backend || "buffer";
      setControlsState(
        this.controls,
        "playing",
        this.backendLabel(this.playbackBackend)
      );
      await this.waitForPlaybackSession(sessionId, job);
    }

    async run(job) {
      while (job === this.job) {
        if (!this.queue.length) {
          if (!this.liveOpen) break;
          await new Promise((resolve) => setTimeout(resolve, 120));
          continue;
        }
        const response = await this.requestSpeak(this.queue.shift(), job);
        if (job !== this.job) return;
        // No mid-playback prefetch: concurrent WASM synth causes stutter/dropout.
        await this.playResponse(response, job);
      }
      if (job === this.job) {
        setControlsState(this.controls, "idle");
        this.controls = null;
      }
    }

    fail(job, error) {
      if (job !== this.job) return;
      const rawMessage = String(error?.message || error);
      const failedControls = this.controls;
      if (rawMessage === "cancelled") {
        this.resetLocalState(failedControls, "idle");
        return;
      }
      if (handleInvalidatedContext(error, failedControls)) {
        this.resetLocalState(failedControls, "error", "Оновіть сторінку");
        return;
      }
      const state = helperIssueState(error);
      const applyFailure = (message, platformGuide = null) => {
        if (
          settings.legacyHelperEnabled &&
          state !== "other" &&
          !/no_system_voice|System voice unavailable|Local Neural|local_neural|package_missing/i.test(rawMessage)
        ) {
          showSetupPanel(state);
        }
        const text = friendlyPlaybackError(error, platformGuide) || message;
        showToast(`Помилка озвучування: ${text}`, "error");
        this.resetLocalState(failedControls, "error", text);
      };
      if (settings.legacyHelperEnabled) {
        currentPlatformGuide().then((guide) => applyFailure(rawMessage, guide)).catch(() => applyFailure(rawMessage));
        return;
      }
      applyFailure(rawMessage);
    }
  }

  const playback = new PlaybackManager();

  function buildControls(message) {
    const controls = document.createElement("span");
    controls.className = "ai-ntts-controls";
    controls.dataset.state = "idle";
    controls.setAttribute("aria-label", "Керування Neural TTS");
    const definitions = [
      ["play", "🔊", "Озвучити повідомлення"],
      ["pause", "⏸", "Пауза"],
      ["stop", "⏹", "Зупинити"],
      ["settings", "⚙", "Налаштування голосів"]
    ];
    for (const [action, label, title] of definitions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ai-ntts-button";
      button.dataset.aiNttsAction = action;
      button.textContent = label;
      button.title = title;
      button.setAttribute("aria-label", title);
      if (["pause", "stop"].includes(action)) button.disabled = true;
      controls.appendChild(button);
    }
    controls.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-ai-ntts-action]");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      const action = button.dataset.aiNttsAction;
      if (action === "play") playback.playText(cleanElementText(message), controls);
      if (action === "pause") playback.togglePause(controls);
      if (action === "stop") playback.stop();
      if (action === "settings") {
        openSetupOptions().catch((error) => {
          if (!handleInvalidatedContext(error, controls)) {
            showToast(`Не вдалося відкрити налаштування: ${String(error?.message || error)}`, "error");
          }
        });
      }
    });
    return controls;
  }

  function activeSelectors() {
    const host = location.hostname.toLowerCase();
    const profile = SITE_PROFILES.find((item) => item.hosts.some((value) => host === value || host.endsWith(`.${value}`)));
    return profile ? [...new Set([...profile.selectors, ...GENERIC_SELECTORS])] : GENERIC_SELECTORS;
  }

  function candidateMessages() {
    const found = new Set();
    for (const selector of activeSelectors()) {
      try {
        document.querySelectorAll(selector).forEach((node) => found.add(node));
      } catch (_) {
        // Ignore a selector unsupported by an older Chromium build.
      }
    }
    const candidates = [...found].filter((node) => {
      if (!(node instanceof HTMLElement) || !node.isConnected) return false;
      if (node.closest("textarea, input, [contenteditable=true], .ai-ntts-controls")) return false;
      const explicitRole = node.closest("[data-message-author-role]")?.getAttribute("data-message-author-role");
      if (explicitRole && explicitRole !== "assistant") return false;
      return cleanElementText(node).length > 1;
    });
    return candidates.filter((node) => !candidates.some((other) => other !== node && other.contains(node)));
  }

  function watchForAutoRead(message, controls) {
    if (!settings.autoRead || autoStateByMessage.has(message)) return;
    const state = { consumed: 0, idleTimer: null, cleanupTimer: null };
    autoStateByMessage.set(message, state);

    const disconnect = () => {
      clearTimeout(state.idleTimer);
      clearTimeout(state.cleanupTimer);
      observer.disconnect();
    };

    const processText = () => {
      if (!settings.autoRead || !message.isConnected) {
        disconnect();
        return;
      }
      const text = cleanElementText(message);
      if (!text) return;
      if (text.length < state.consumed) state.consumed = text.length;
      const remainder = text.slice(state.consumed);
      const boundary = shared.lastSentenceBoundary(remainder);
      if (boundary > 0) {
        const complete = remainder.slice(0, boundary).trim();
        state.consumed += boundary;
        if (complete) playback.appendLive(complete, message.querySelector(".ai-ntts-controls") || controls);
      }
      clearTimeout(state.idleTimer);
      state.idleTimer = setTimeout(() => {
        if (!settings.autoRead || !message.isConnected) {
          disconnect();
          return;
        }
        const stableText = cleanElementText(message);
        if (stableText.length < state.consumed) state.consumed = stableText.length;
        const tail = stableText.slice(state.consumed).trim();
        const liveControls = message.querySelector(".ai-ntts-controls") || controls;
        if (tail) {
          playback.appendLive(tail, liveControls);
          state.consumed = stableText.length;
        }
        playback.finishLive(liveControls);
      }, 1700);
      clearTimeout(state.cleanupTimer);
      state.cleanupTimer = setTimeout(disconnect, 10 * 60 * 1000);
    };

    const observer = new MutationObserver((records) => {
      const onlyControls = records.every((record) => record.target instanceof Element && record.target.closest(".ai-ntts-controls"));
      if (!onlyControls) processText();
    });
    observer.observe(message, { subtree: true, childList: true, characterData: true });
    processText();
  }

  function decorate(message, allowAutoRead) {
    if (message.closest('[data-ai-ntts-bound="true"]') && message.dataset.aiNttsBound !== "true") return;
    let controls = message.querySelector(".ai-ntts-controls");
    if (!controls) {
      message.dataset.aiNttsBound = "true";
      controls = buildControls(message);
      message.appendChild(controls);
    }
    if (allowAutoRead) watchForAutoRead(message, controls);
  }

  function scanMessages(allowAutoRead = autoReadReady) {
    candidateMessages().forEach((message) => decorate(message, allowAutoRead));
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => scanMessages(), 180);
  }

  chrome.storage.local.get(shared.DEFAULT_SETTINGS).then((stored) => {
    settings = shared.normalizeSettings(stored);
    scanMessages(false);
    setTimeout(() => {
      autoReadReady = true;
      scanMessages(true);
    }, 2500);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const patch = {};
    for (const [key, change] of Object.entries(changes)) patch[key] = change.newValue;
    settings = shared.normalizeSettings({ ...settings, ...patch });
    if (Object.prototype.hasOwnProperty.call(changes, "autoRead")) {
      scheduleScan();
      if (settings.autoRead && autoReadReady) scanMessages(true);
    }
  });

  const pageObserver = new MutationObserver(scheduleScan);
  pageObserver.observe(document.documentElement, { subtree: true, childList: true });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && playback.audioActive) playback.stop();
  }, true);
})();
