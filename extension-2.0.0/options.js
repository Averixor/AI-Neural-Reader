(() => {
  "use strict";

  const shared = AI_NTTS_SHARED;
  const fieldIds = [
    "autoRead", "onlineConsent", "legacyHelperEnabled", "languageMode", "defaultLanguage",
    "speed", "pitch", "readCode", "readLinks", "stripMarkdown"
  ];
  const voiceFieldIds = [
    "voiceUk", "voiceRu", "voiceEn", "voiceEs", "voiceDe", "voiceFr", "voicePl"
  ];
  const elements = Object.fromEntries(fieldIds.map((id) => [id, document.getElementById(id)]));

  function readVoiceField(name) {
    return document.querySelector(`input[name="${name}"]:checked`)?.value || "";
  }

  function setVoiceField(name, value) {
    const input = document.querySelector(`input[name="${name}"][value="${CSS.escape(String(value))}"]`);
    if (input) input.checked = true;
  }
  const tokenStorageKey = AI_NTTS_CONFIG.tokenStorageKey || "helperToken";
  const premiumStorageKey = AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
  let saveTimer = null;
  let servicePollTimer = null;
  let readyPollTimer = null;
  let activePlatformGuide = AI_NTTS_PLATFORM_GUIDES?.linux || {};

  function selectedVoiceIds() {
    return Object.fromEntries(voiceFieldIds.map((name) => [name, readVoiceField(name)]));
  }

  function isVoiceSelected(voiceId) {
    return Object.values(selectedVoiceIds()).includes(voiceId);
  }

  function ensureVoicePackageMeters() {
    for (const stateEl of document.querySelectorAll(".pkg-state[data-voice]")) {
      if (stateEl.closest(".voice-pkg")) continue;
      const label = stateEl.closest(".gender-option");
      const voiceId = stateEl.getAttribute("data-voice");
      const radio = label?.querySelector('input[type="radio"]');
      if (!label || !voiceId || !radio) continue;

      if (!label.querySelector(".gender-option-top")) {
        const top = document.createElement("span");
        top.className = "gender-option-top";
        const genderName = [...label.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
          .map((node) => node.textContent.trim())
          .join(" ");
        label.textContent = "";
        top.append(radio);
        if (genderName) {
          const nameSpan = document.createElement("span");
          nameSpan.textContent = genderName;
          top.append(nameSpan);
        }
        label.append(top);
      }

      const wrapper = document.createElement("div");
      wrapper.className = "voice-pkg";
      wrapper.dataset.voice = voiceId;
      const meter = document.createElement("div");
      meter.className = "pkg-meter";
      meter.setAttribute("role", "progressbar");
      meter.setAttribute("aria-label", "Завантаження HQ-пакету голосу");
      meter.setAttribute("aria-valuemin", "0");
      meter.setAttribute("aria-valuemax", "100");
      meter.setAttribute("aria-valuenow", "0");
      meter.innerHTML = '<span class="pkg-meter-fill"></span>';
      label.append(wrapper);
      wrapper.append(meter, stateEl);
    }
  }

  function setVoicePackageMeter(wrapper, { state, progress = 0, selected = false, premiumLocked = false }) {
    if (!wrapper) return;
    const meter = wrapper.querySelector(".pkg-meter");
    const fill = wrapper.querySelector(".pkg-meter-fill");
    const normalizedState = premiumLocked ? "premium" : state;
    let pct = 0;
    if (premiumLocked) {
      pct = 0;
    } else if (state === "ready") {
      pct = 100;
    } else if (state === "downloading") {
      pct = Math.max(0, Math.min(100, Number(progress) || 0));
    }
    wrapper.dataset.state = normalizedState;
    wrapper.dataset.selected = selected ? "1" : "0";
    if (fill) fill.style.width = `${pct}%`;
    if (meter) {
      meter.setAttribute("aria-valuenow", String(pct));
      if (premiumLocked) {
        meter.setAttribute("aria-label", "Premium потрібен для HQ Local Neural");
      } else if (state === "ready") {
        meter.setAttribute("aria-label", "HQ-пакет завантажено");
      } else if (state === "downloading") {
        meter.setAttribute("aria-label", `Завантаження HQ-пакету: ${pct}%`);
      } else if (state === "error") {
        meter.setAttribute("aria-label", "Помилка завантаження HQ-пакету");
      } else {
        meter.setAttribute("aria-label", "HQ-пакет не завантажено");
      }
    }
  }

  function setReadyPolling(enabled) {
    if (enabled) {
      if (readyPollTimer) return;
      readyPollTimer = setInterval(() => {
        refreshReadyStatus({ quiet: true });
      }, 1500);
      return;
    }
    clearInterval(readyPollTimer);
    readyPollTimer = null;
  }

  async function loadPlatformGuide() {
    if (AI_NTTS_PLATFORM?.currentGuide) {
      const result = await AI_NTTS_PLATFORM.currentGuide();
      activePlatformGuide = result?.guide || activePlatformGuide;
      return activePlatformGuide;
    }
    return activePlatformGuide;
  }

  function setServicePolling(enabled) {
    if (enabled) {
      if (servicePollTimer) return;
      servicePollTimer = setInterval(() => {
        checkService({ quiet: true });
      }, 4000);
      return;
    }
    clearInterval(servicePollTimer);
    servicePollTimer = null;
  }

  let lastPremiumActive = false;

  function applyReadyStatus(summary) {
    const dot = document.getElementById("ready-dot");
    const title = document.getElementById("ready-title");
    const detail = document.getElementById("ready-detail");
    if (!dot || !title || !detail) return;
    const system = summary?.system || summary || {};
    const localNeural = summary?.localNeural || { byLanguage: {} };
    const voicePackages = summary?.voicePackages || { byVoiceId: {} };
    lastPremiumActive = Boolean(summary?.premium?.active);
    const systemLanguages = Object.entries(system.byLanguage || {})
      .filter(([, ok]) => ok)
      .map(([lang]) => lang.toUpperCase());
    const selectedUk = readVoiceField("voiceUk");
    const selectedRu = readVoiceField("voiceRu");
    const selectedReady = [
      ["uk", selectedUk],
      ["ru", selectedRu]
    ].some(([language, voiceId]) => {
      if (!voiceId) return false;
      const pkg = voicePackages.byVoiceId?.[voiceId];
      if (pkg?.state === "ready" || pkg?.source === "bootstrap") return true;
      const neural = localNeural.byLanguage?.[language];
      return Boolean(
        neural
        && neural.voiceId === voiceId
        && (neural.state === "ready" || neural.state === "packaged")
      );
    });
    const ukSystem = Boolean(system.byLanguage?.uk);
    const ruSystem = Boolean(system.byLanguage?.ru);
    renderModelStatus(localNeural, voicePackages);
    renderVoicePackageStates(voicePackages, lastPremiumActive);
    const anyDownloading = Object.values(voicePackages.byVoiceId || {}).some((s) => s.state === "downloading");
    setReadyPolling(anyDownloading);
    if (system.anyVoice || selectedReady || ukSystem || ruSystem) {
      dot.className = "dot ok";
      title.textContent = "Базове озвучування готово";
      detail.textContent = lastPremiumActive
        ? "UA/RU безкоштовно · EN/ES/DE/FR/PL: Local Neural HQ (Premium активний)."
        : "UA/RU: Local Neural безкоштовно. EN/ES/DE/FR/PL: System TTS Chrome (Premium для HQ Local Neural).";
      return;
    }
    dot.className = "dot error";
    title.textContent = "Потрібна перевірка Local Neural / System TTS";
    detail.textContent = localNeural.error || "Немає System TTS і готового обраного голосу. Завантажте HQ-пакет або перевірте Chrome voices.";
  }

  function renderVoicePackageStates(voicePackages = {}, premiumActive = lastPremiumActive) {
    const byVoiceId = voicePackages.byVoiceId || {};
    let activeDownload = null;
    for (const wrapper of document.querySelectorAll(".voice-pkg[data-voice]")) {
      const voiceId = wrapper.getAttribute("data-voice");
      const stateEl = wrapper.querySelector(".pkg-state");
      if (!voiceId || !stateEl) continue;
      const entry = shared.VOICE_CATALOG?.entryForVoice?.(voiceId);
      const language = entry?.language || "";
      const needsPremium = language && shared.requiresPremiumForNeural(language);
      const state = byVoiceId[voiceId] || { state: "download", approxMb: null, progress: 0 };
      const selected = isVoiceSelected(voiceId);
      const mb = state.approxMb || "?";
      const premiumLocked = needsPremium && !premiumActive;

      setVoicePackageMeter(wrapper, {
        state: state.state,
        progress: state.progress || 0,
        selected,
        premiumLocked
      });

      stateEl.dataset.state = premiumLocked ? "premium" : state.state;
      stateEl.dataset.selected = selected ? "1" : "0";
      stateEl.title = state.error || "";

      if (premiumLocked) {
        stateEl.textContent = selected ? "Premium — System TTS без ключа" : "Premium для HQ Local Neural";
        stateEl.title = shared.premiumRequiredMessage(language);
        continue;
      }
      if (state.state === "ready") {
        stateEl.textContent = state.source === "bootstrap"
          ? (selected ? "Готово · у комплекті" : "У комплекті")
          : (selected ? `Готово · ${mb} МБ` : `Завантажено · ${mb} МБ`);
      } else if (state.state === "downloading") {
        stateEl.textContent = `Завантаження ${state.progress || 0}% · ~${mb} МБ`;
        activeDownload = { voiceId, progress: state.progress || 0, mb };
      } else if (state.state === "error") {
        stateEl.textContent = "Помилка завантаження";
        stateEl.title = state.error || "";
      } else if (selected) {
        stateEl.textContent = `Не завантажено · ~${mb} МБ (очікує вибору)`;
      } else {
        stateEl.textContent = `Не завантажено · ~${mb} МБ`;
      }
    }
    renderDownloadBanner(activeDownload);
  }

  function renderDownloadBanner(activeDownload) {
    const banner = document.getElementById("voice-download-banner");
    const label = document.getElementById("voice-download-label");
    const cancel = document.getElementById("voice-download-cancel");
    if (!banner || !label || !cancel) return;
    if (!activeDownload?.voiceId) {
      banner.hidden = true;
      cancel.dataset.voice = "";
      cancel.disabled = true;
      return;
    }
    banner.hidden = false;
    cancel.disabled = false;
    label.textContent = `Завантажую обраний голос… ${activeDownload.progress}% (~${activeDownload.mb} МБ)`;
    cancel.dataset.voice = activeDownload.voiceId;
  }

  async function cancelVoiceDownload(voiceId) {
    if (!voiceId) return;
    const cancel = document.getElementById("voice-download-cancel");
    if (cancel) cancel.disabled = true;
    try {
      await chrome.runtime.sendMessage({ type: "AI_NTTS_VOICE_PACKAGE_CANCEL", voiceId });
    } finally {
      setReadyPolling(false);
      await refreshReadyStatus({ quiet: true });
    }
  }

  async function waitForVoicePackageReady(voiceId, { timeoutMs = 45 * 60 * 1000 } = {}) {
    if (!voiceId) return { ok: false, error: "missing voiceId" };
    const deadline = Date.now() + timeoutMs;
    setReadyPolling(true);
    try {
      try {
        await chrome.runtime.sendMessage({ type: "AI_NTTS_VOICE_PACKAGE_ENSURE", voiceId });
      } catch (_) {
        // Background may restart while download continues; polling still works.
      }
      while (Date.now() < deadline) {
        let summary = null;
        try {
          summary = await chrome.runtime.sendMessage({ type: "AI_NTTS_VOICE_PACKAGE_SUMMARY" });
        } catch (_) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        const state = summary?.byVoiceId?.[voiceId];
        if (summary?.byVoiceId) {
          renderVoicePackageStates({ byVoiceId: summary.byVoiceId }, lastPremiumActive);
        }
        if (state?.state === "ready") return { ok: true, ...state };
        if (state?.state === "error") return { ok: false, ...state };
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      return { ok: false, state: "error", error: "Час очікування завантаження вичерпано" };
    } finally {
      setReadyPolling(false);
      await refreshReadyStatus({ quiet: true });
    }
  }

  async function ensureSelectedVoicePackage(voiceId) {
    if (!voiceId) return;
    const wrapper = document.querySelector(`.voice-pkg[data-voice="${CSS.escape(voiceId)}"]`);
    const stateEl = wrapper?.querySelector(".pkg-state");
    if (wrapper && stateEl) {
      setVoicePackageMeter(wrapper, { state: "downloading", progress: 0, selected: true });
      stateEl.textContent = "Запускаю завантаження…";
    }
    return waitForVoicePackageReady(voiceId);
  }

  function renderModelStatus(localNeural = {}, voicePackages = { byVoiceId: {} }) {
    const states = localNeural.byLanguage || {};
    const byVoiceId = voicePackages.byVoiceId || {};
    for (const language of ["uk", "ru"]) {
      const state = states[language] || {
        supported: true,
        packaged: true,
        state: localNeural.error ? "error" : "packaged",
        error: localNeural.error || ""
      };
      const element = document.getElementById(`model-${language}-state`);
      const button = document.getElementById(`prepare-${language}`);
      if (!element || !button) continue;
      const voiceField = language === "uk" ? "voiceUk" : "voiceRu";
      const selectedVoiceId = readVoiceField(voiceField);
      const selectedPkg = selectedVoiceId ? byVoiceId[selectedVoiceId] : null;
      const selectedIsBootstrap = selectedPkg?.source === "bootstrap";
      const labels = {
        ready: selectedIsBootstrap
          ? "Обраний голос готовий (у комплекті розширення)"
          : "Обраний голос готовий · Local Neural пріоритетний",
        preparing: "Готую обраний голос…",
        packaged: selectedIsBootstrap
          ? "Обраний голос готовий (у комплекті розширення)"
          : "Обраний голос у пакеті — можна готувати в пам’яті",
        download: "Обраний голос не завантажено — оберіть у «Голоси»",
        error: `Помилка: ${state.error || "модель недоступна"}`
      };
      let normalizedState = ["ready", "preparing", "packaged", "download", "error"].includes(state.state)
        ? state.state
        : "packaged";
      if (selectedPkg?.state === "downloading") {
        normalizedState = "preparing";
        element.textContent = `Завантажую обраний голос… ${selectedPkg.progress || 0}%`;
      } else if (selectedPkg?.state === "ready" || selectedIsBootstrap) {
        // Bootstrap / cached package = ready for UI (green), not grey "packaged".
        normalizedState = "ready";
        element.textContent = labels.ready;
      } else if (selectedPkg?.state === "download") {
        normalizedState = "download";
        element.textContent = labels.download;
      } else if (normalizedState === "packaged" && !selectedPkg) {
        normalizedState = "download";
        element.textContent = labels.download;
      } else {
        element.textContent = labels[normalizedState] || labels.download;
      }
      const isReady = normalizedState === "ready";
      const isBusy = normalizedState === "preparing" || selectedPkg?.state === "downloading";
      element.dataset.state = normalizedState;
      button.disabled = isReady || isBusy;
      button.classList.toggle("is-busy", isBusy);
      button.textContent = isReady
        ? "Уже готово"
        : (isBusy ? "Готую…" : "Підготувати зараз");
    }
  }

  async function refreshReadyStatus(options = {}) {
    const { quiet = false } = options;
    const button = document.getElementById("refresh-ready");
    if (button && !quiet) button.disabled = true;
    try {
      const summary = await chrome.runtime.sendMessage({ type: "AI_NTTS_SYSTEM_TTS_AVAILABILITY" });
      applyReadyStatus(summary || { system: { anyVoice: false, byLanguage: {} }, localNeural: {} });
    } catch (error) {
      applyReadyStatus({
        system: { anyVoice: false, byLanguage: {} },
        localNeural: { error: String(error?.message || error), byLanguage: {} }
      });
    } finally {
      if (button && !quiet) button.disabled = false;
    }
  }

  function applyConnectionStatus(status) {
    const dot = document.getElementById("status-dot");
    const title = document.getElementById("status-title");
    const detail = document.getElementById("status-detail");
    const version = status?.version || "1.1";
    const state = status?.state || "unreachable";
    const guide = activePlatformGuide;

    if (state === "disabled") {
      setServicePolling(false);
      dot.className = "dot checking";
      title.textContent = "Legacy Helper вимкнено";
      detail.textContent = "Це нормальний Zero Setup режим. Увімкніть Advanced-перемикач лише якщо helper вже встановлено.";
      return;
    }

    if (state === "connected") {
      setServicePolling(false);
      dot.className = "dot ok";
      title.textContent = "Підключено";
      detail.textContent = status.premium
        ? `Premium активний · 7 мов · версія ${version}`
        : `Безкоштовно UK/RU · Premium для EN/ES/DE/FR/PL · версія ${version}`;
      return;
    }

    setServicePolling(elements.legacyHelperEnabled.checked);
    if (state === "unpaired") {
      dot.className = "dot warning";
      title.textContent = "Служба працює · потрібен токен";
      detail.textContent = `Служба ${version} запущена на ${guide.osName || "вашому ПК"}. Вставте шестизначний Helper token з ${guide.tokenPath || "token-файлу"} і натисніть «Під’єднати».`;
      return;
    }
    if (state === "unauthorized") {
      dot.className = "dot warning";
      title.textContent = "Токен не підходить";
      detail.textContent = `Служба ${version} відповідає, але збережений код відхилено. Перечитайте шестизначний token з ${guide.tokenPath || "token-файлу"} і натисніть «Під’єднати».`;
      return;
    }
    dot.className = "dot error";
    title.textContent = guide.supported === false ? `Helper недоступний (${guide.osName || "платформа"})` : "Службу не знайдено";
    const hintSteps = Array.isArray(guide.setupSteps) ? guide.setupSteps.slice(0, 2).join(" ") : "";
    detail.textContent = hintSteps ||
      "Немає відповіді на 127.0.0.1:8765. Виконайте команду встановлення нижче або перезапустіть службу.";
  }

  function focusSetupSection() {
    const section = document.getElementById("helper-setup");
    if (!section) return;
    const advanced = document.getElementById("advanced-helper");
    if (advanced) advanced.open = true;
    section.classList.add("setup-focus");
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => section.classList.remove("setup-focus"), 5000);
  }

  function renderPlatformSetup(guide) {
    const badge = document.getElementById("platform-badge");
    const disclosure = document.getElementById("setup-disclosure");
    const installLabel = document.getElementById("install-label");
    const installCommand = document.getElementById("install-command");
    const installRow = document.getElementById("install-row");
    const setupSteps = document.getElementById("setup-steps-list");
    const tokenPathLabel = document.getElementById("token-path-label");
    const tokenRead = document.getElementById("token-read-command");
    const restartCommand = document.getElementById("restart-command");
    const restartLabel = document.getElementById("restart-label");
    const healthCheck = document.getElementById("health-check-command");
    const logHint = document.getElementById("log-hint");
    const prerequisites = document.getElementById("setup-prerequisites");
    const unsupportedNote = document.getElementById("unsupported-note");

    if (badge) badge.textContent = guide.osName || "невідома ОС";
    const troubleshootBadge = document.getElementById("platform-badge-troubleshoot");
    if (troubleshootBadge) troubleshootBadge.textContent = guide.osName || "ваша ОС";
    if (disclosure) disclosure.textContent = guide.whyNoAutoInstall || "";
    if (tokenPathLabel) tokenPathLabel.textContent = guide.tokenPath || "~/.config/ai-tts-helper/token";
    if (tokenRead) tokenRead.textContent = guide.tokenReadCommand || "cat ~/.config/ai-tts-helper/token";
    if (restartCommand) restartCommand.textContent = guide.restartCommand || "";
    if (restartLabel) restartLabel.textContent = guide.restartLabel || "Перезапуск служби:";
    if (healthCheck) healthCheck.textContent = guide.healthCheck || "curl -s http://127.0.0.1:8765/health";
    if (logHint) logHint.textContent = guide.logHint || "";
    if (prerequisites) prerequisites.textContent = guide.prerequisites || "";

    const supported = guide.supported !== false;
    if (unsupportedNote) unsupportedNote.hidden = supported;
    if (installRow) installRow.hidden = !supported || !guide.installCommand;
    if (installLabel) installLabel.textContent = guide.installLabel || "Команда встановлення:";
    if (installCommand) installCommand.textContent = guide.installCommand || "";

    if (setupSteps) {
      const steps = Array.isArray(guide.setupSteps) ? guide.setupSteps : [];
      setupSteps.replaceChildren(...steps.map((step, index) => {
        const item = document.createElement("li");
        const strong = document.createElement("strong");
        strong.textContent = `Крок ${index + 1}. `;
        item.append(strong, document.createTextNode(String(step || "")));
        return item;
      }));
    }
  }

  async function copyText(button, text, okLabel = "Скопійовано", failLabel = "Не вдалося скопіювати") {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = okLabel;
    } catch (_error) {
      button.textContent = failLabel;
    }
    setTimeout(() => {
      if (button.id === "copy-install") button.textContent = "Копіювати команду";
      if (button.id === "copy-restart") button.textContent = "Копіювати restart";
    }, 1800);
  }

  async function checkService(options = {}) {
    const quiet = Boolean(options.quiet);
    const button = document.getElementById("check-service");
    if (!elements.legacyHelperEnabled.checked) {
      applyConnectionStatus({ state: "disabled" });
      if (button) button.disabled = false;
      return;
    }
    if (!quiet) {
      button.disabled = true;
      document.getElementById("status-dot").className = "dot checking";
      document.getElementById("status-title").textContent = "Перевіряю локальний сервіс…";
    }
    try {
      const status = await chrome.runtime.sendMessage({ type: "AI_NTTS_CONNECTION_STATUS" });
      applyConnectionStatus(status || { state: "unreachable" });
    } catch (_error) {
      applyConnectionStatus({ state: "unreachable" });
    } finally {
      button.disabled = false;
    }
  }

  function readForm() {
    return shared.normalizeSettings({
      autoRead: elements.autoRead.checked,
      onlineConsent: elements.onlineConsent.checked,
      legacyHelperEnabled: elements.legacyHelperEnabled.checked,
      languageMode: elements.languageMode.value,
      defaultLanguage: elements.defaultLanguage.value,
      voiceUk: readVoiceField("voiceUk"),
      voiceRu: readVoiceField("voiceRu"),
      voiceEn: readVoiceField("voiceEn"),
      voiceEs: readVoiceField("voiceEs"),
      voiceDe: readVoiceField("voiceDe"),
      voiceFr: readVoiceField("voiceFr"),
      voicePl: readVoiceField("voicePl"),
      speed: Number(elements.speed.value),
      pitch: Number(elements.pitch.value),
      volume: 1,
      readCode: elements.readCode.checked,
      readLinks: elements.readLinks.checked,
      stripMarkdown: elements.stripMarkdown.checked
    });
  }

  function render(settings) {
    for (const id of fieldIds) {
      const input = elements[id];
      if (input.type === "checkbox") input.checked = Boolean(settings[id]);
      else input.value = String(settings[id]);
    }
    for (const id of voiceFieldIds) setVoiceField(id, settings[id]);
    updateRangeLabels();
  }

  function updateRangeLabels() {
    document.getElementById("pitch-value").textContent = `${Number(elements.pitch.value)} Hz`;
  }

  function scheduleSave() {
    updateRangeLabels();
    clearTimeout(saveTimer);
    document.getElementById("save-state").textContent = "Зберігаю…";
    saveTimer = setTimeout(async () => {
      await chrome.storage.local.set(readForm());
      document.getElementById("save-state").textContent = "Збережено";
    }, 180);
  }

  function friendlyServiceError(error) {
    const message = String(error?.message || error);
    if (/Local Neural|local_neural|ONNX|WASM|phonem|model/i.test(message)) {
      return `Local Neural: ${message}`;
    }
    if (/Failed to fetch|NetworkError|ERR_CONNECTION_REFUSED|unreachable/i.test(message)) {
      return "Локальна служба ще не підключена. Відкрийте налаштування AI Neural Reader — там покрокова інструкція для вашої ОС.";
    }
    if (/premium|Premium/i.test(message)) {
      return "Ця мова входить у Premium. Вставте шестизначний Premium-код нижче.";
    }
    if (/message channel closed|asynchronous response/i.test(message)) {
      return "З’єднання з фоновою службою перервано. Оновіть розширення на chrome://extensions і спробуйте ще раз.";
    }
    if (/unauthorized/i.test(message)) {
      return "Helper token не підходить. Вставте актуальний шестизначний код у Settings.";
    }
    return message;
  }

  async function copyInstallCommand(event) {
    const button = event?.currentTarget || document.getElementById("copy-install");
    const command = activePlatformGuide.installCommand || "";
    if (!command) {
      button.textContent = "Недоступно на цій платформі";
      return;
    }
    try {
      await navigator.clipboard.writeText(command);
      button.textContent = "Скопійовано";
    } catch (_error) {
      const field = document.getElementById("install-command");
      const range = document.createRange();
      range.selectNodeContents(field);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = "Виділено — Ctrl+C";
    }
    setTimeout(() => { button.textContent = "Копіювати команду"; }, 1800);
  }

  async function copyRestartCommand(event) {
    const button = event.currentTarget;
    const command = activePlatformGuide.restartCommand || "";
    await copyText(button, command);
  }

  function wireSecretToggles() {
    for (const button of document.querySelectorAll(".secret-toggle")) {
      button.addEventListener("click", () => {
        const input = document.getElementById(String(button.dataset.target || ""));
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", show ? "true" : "false");
        button.textContent = show ? "Сховати" : "Показати";
        button.title = show ? "Сховати" : "Показати";
      });
    }
  }

  async function saveToken() {
    const input = document.getElementById("helperToken");
    const result = document.getElementById("pairing-result");
    const token = shared.normalizeShortCode(input.value);
    if (!shared.isShortCode(token)) {
      result.className = "hint error";
      result.textContent = "Helper token має містити шестизначну комбінацію з літер та цифр.";
      return;
    }
    input.value = token;
    const previous = await chrome.storage.local.get([tokenStorageKey]);
    const previousToken = previous[tokenStorageKey];
    await chrome.storage.local.set({
      [tokenStorageKey]: token,
      helperDisabled: false
    });
    const status = await chrome.runtime.sendMessage({ type: "AI_NTTS_CONNECTION_STATUS" });
    if (status?.state !== "connected") {
      if (typeof previousToken === "string" && shared.isShortCode(previousToken)) {
        await chrome.storage.local.set({ [tokenStorageKey]: previousToken });
      } else {
        await chrome.storage.local.remove(tokenStorageKey);
      }
      result.className = "hint error";
      const tokenHint = activePlatformGuide.tokenPath || "~/.config/ai-tts-helper/token";
      if (status?.errorCode === "unauthorized" || status?.state === "unauthorized") {
        result.textContent = `Код не підходить. Скопіюйте актуальний шестизначний код з ${tokenHint} або з виводу інсталятора.`;
      } else if (status?.errorCode === "unreachable" || status?.state === "unreachable") {
        result.textContent = "Службу не знайдено на 127.0.0.1:8765. Спочатку встановіть або запустіть helper (кроки вище).";
      } else {
        result.textContent = "Не вдалося підтвердити код. Перевірте, що служба запущена, і вставте правильний шестизначний Helper token.";
      }
      return;
    }
    elements.legacyHelperEnabled.checked = true;
    await chrome.storage.local.set({
      legacyHelperEnabled: true,
      helperDisabled: false
    });
    result.className = "hint ok";
    result.textContent = "Локальну службу під’єднано. Legacy Helper увімкнено. Токен зберігається лише у цьому профілі Chrome.";
    await chrome.runtime.sendMessage({
      type: "AI_NTTS_REGISTER_HELPER_ORIGIN"
    }).catch(() => undefined);
    await checkService();
  }

  function premiumCodeAllowed(code) {
    const normalized = shared.normalizeShortCode(code);
    if (!shared.isShortCode(normalized)) return false;
    const fromApi = typeof AI_NTTS_PREMIUM?.validateLicense === "function"
      && AI_NTTS_PREMIUM.validateLicense(normalized);
    if (fromApi) return true;
    const list = AI_NTTS_CONFIG.premiumAllowlistCodes || [];
    return list.map((entry) => shared.normalizeShortCode(entry)).includes(normalized);
  }

  async function savePremium() {
    const input = document.getElementById("premiumLicense");
    const result = document.getElementById("premium-result");
    const normalized = shared.normalizeShortCode(input.value);
    if (!shared.isShortCode(normalized)) {
      result.className = "hint error";
      result.textContent = "Premium-код має містити шестизначну комбінацію з літер та цифр.";
      return;
    }
    input.value = normalized;
    await chrome.storage.local.set({ [premiumStorageKey]: normalized });

    if (!premiumCodeAllowed(normalized)) {
      const known = (AI_NTTS_CONFIG.premiumAllowlistCodes || []).join(", ") || "(порожньо)";
      result.className = "hint error";
      result.textContent = `Код «${normalized}» не в allowlist цієї збірки (${known}). Додайте в config.js → Reload розширення.`;
      return;
    }

    const status = await chrome.runtime.sendMessage({ type: "AI_NTTS_PREMIUM_STATUS" }).catch(() => null);
    const swActive = Boolean(status?.premium?.active);
    if (swActive) {
      result.className = "hint ok";
      result.textContent = "Premium активовано: EN, ES, DE, FR і PL — Local Neural HQ.";
      await refreshReadyStatus({ quiet: true });
      return;
    }

    // Code is valid in this page's config.js, but the background SW is still on an old load.
    result.className = "hint ok";
    result.textContent = "Код прийнято. Перезавантажую розширення, щоб увімкнути Premium…";
    setTimeout(() => {
      try { chrome.runtime.reload(); } catch (_error) { /* ignore */ }
    }, 500);
  }

  async function clearPremium() {
    await chrome.storage.local.remove(premiumStorageKey);
    document.getElementById("premiumLicense").value = "";
    const result = document.getElementById("premium-result");
    result.className = "hint";
    result.textContent = "Premium вимкнено. UA/RU залишаються безкоштовними; EN/ES/DE/FR/PL — System TTS.";
    await refreshReadyStatus({ quiet: true });
  }

  async function clearToken() {
    await chrome.storage.local.remove(tokenStorageKey);
    elements.legacyHelperEnabled.checked = false;
    await chrome.storage.local.set({ helperDisabled: true, legacyHelperEnabled: false });
    document.getElementById("helperToken").value = "";
    const result = document.getElementById("pairing-result");
    result.className = "hint";
    result.textContent = "Локальну службу від’єднано.";
    applyConnectionStatus({ state: "disabled" });
  }

  async function renderLocalUsage() {
    const response = await chrome.runtime.sendMessage({ type: "AI_NTTS_GET_LOCAL_USAGE" });
    const counters = response?.counters || {};
    const labels = {
      requests: "Запити синтезу",
      successes: "Успішні запити",
      failures: "Помилки синтезу",
      cacheHits: "Влучання в кеш"
    };
    const grid = document.getElementById("usage-grid");
    grid.replaceChildren();
    for (const [key, label] of Object.entries(labels)) {
      const item = document.createElement("div");
      item.className = "usage-item";
      const value = document.createElement("strong");
      value.textContent = String(Number(counters[key] || 0));
      const caption = document.createElement("span");
      caption.textContent = label;
      item.append(value, caption);
      grid.appendChild(item);
    }

    const helper = await chrome.runtime.sendMessage({ type: "AI_NTTS_GET_HELPER_STATS" });
    const helperElement = document.getElementById("helper-stats");
    if (helper?.ok && helper?.stats) {
      const stats = helper.stats;
      helperElement.textContent = `Helper від поточного запуску: ${Number(stats.requests || 0)} запитів, ${Number(stats.successes || 0)} успішних, ${Number(stats.cache_hits || 0)} cache hits, ${Number(stats.failures || 0)} помилок.`;
    } else {
      helperElement.textContent = "Helper /stats недоступний або вимкнений.";
    }
  }

  async function waitForTestPlayback(sessionId, onStatus) {
    const preparingDeadline = Date.now() + 5 * 60 * 1000;
    let playDeadline = null;
    while (true) {
      const status = await chrome.runtime.sendMessage({
        type: "AI_NTTS_PLAYBACK_STATUS",
        sessionId
      });
      const state = status?.status || "";
      if (typeof onStatus === "function") onStatus(state);
      if (!["playing", "paused", "preparing"].includes(state)) {
        if (state === "error" || state === "cancelled") {
          throw new Error(status.error || state || "помилка відтворення");
        }
        return;
      }
      if (state === "preparing") {
        if (Date.now() >= preparingDeadline) {
          await chrome.runtime.sendMessage({
            type: "AI_NTTS_PLAYBACK_CONTROL",
            action: "stop",
            sessionId
          }).catch(() => undefined);
          throw new Error("Час очікування підготовки моделі вичерпано");
        }
      } else {
        if (playDeadline === null) playDeadline = Date.now() + 90000;
        if (Date.now() >= playDeadline) {
          await chrome.runtime.sendMessage({
            type: "AI_NTTS_PLAYBACK_CONTROL",
            action: "stop",
            sessionId
          }).catch(() => undefined);
          throw new Error("Час очікування відтворення вичерпано");
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }

  async function testVoice(language, button) {
    const result = document.getElementById("test-result");
    const settings = readForm();
    const requestId = `options-${Date.now()}-${crypto.randomUUID()}`;
    const samples = {
      uk: "Вітаю! Я — локальний нейронний голос AI Neural Reader. Радий вас почути.",
      ru: "Здравствуйте! Я локальный нейронный голос AI Neural Reader.",
      en: "Welcome! I am the local neural voice of AI Neural Reader.",
      es: "¡Bienvenido! Soy la voz neuronal local de AI Neural Reader.",
      de: "Willkommen! Ich bin die lokale neuronale Stimme von AI Neural Reader.",
      fr: "Bienvenue ! Je suis la voix neuronale locale d'AI Neural Reader.",
      pl: "Witaj! Jestem lokalnym głosem neuronowym AI Neural Reader."
    };
    const text = samples[language] || samples.en;
    button.disabled = true;
    result.hidden = false;
    result.className = "hint";
    result.textContent = "Перевірка голосу…";
    const wasReadyPolling = Boolean(readyPollTimer);
    const wasServicePolling = Boolean(servicePollTimer);
    setReadyPolling(false);
    setServicePolling(false);
    try {
      const voiceId = shared.voiceForLanguage(settings, language);
      if (voiceId) {
        let pkg = null;
        try {
          const summary = await chrome.runtime.sendMessage({ type: "AI_NTTS_VOICE_PACKAGE_SUMMARY" });
          pkg = summary?.byVoiceId?.[voiceId] || null;
        } catch (_) {
          pkg = null;
        }
        if (pkg?.state !== "ready") {
          result.textContent = "Завантажую обраний HQ-пакет…";
          pkg = await waitForVoicePackageReady(voiceId);
          if (!pkg?.ok && pkg?.state !== "ready") {
            throw new Error(pkg?.error || `Пакет голосу ${voiceId} ще не завантажено.`);
          }
        }
      }
      result.textContent = "Завантажую модель у пам’ять (перший раз може зайняти хвилину)…";
      const response = await chrome.runtime.sendMessage({
        type: "AI_NTTS_SPEAK",
        requestId,
        text,
        payload: {
          language,
          voice: shared.voiceForLanguage(settings, language),
          speed: settings.speed,
          pitch: settings.pitch,
          volume: 1
        }
      });
      if (!response?.ok) throw new Error(response?.error || "помилка TTS");
      result.className = "hint ok";
      if (response.backend === "system") {
        result.textContent = "Звучить системний голос Chrome (Zero Setup).";
      } else if (response.backend === "local-neural") {
        result.textContent = "Готую Local Neural…";
      } else {
        result.textContent = "Звучить Legacy Helper (Advanced).";
      }
      await waitForTestPlayback(response.sessionId, (state) => {
        if (state === "preparing") {
          result.textContent = "Завантажую модель у пам’ять (перший раз може зайняти хвилину)…";
        } else if (state === "playing" || state === "paused") {
          if (response.backend === "local-neural") {
            result.textContent = "Звучить Local Neural — синтез повністю на пристрої.";
          } else if (response.backend === "system") {
            result.textContent = "Звучить системний голос Chrome (Zero Setup).";
          } else {
            result.textContent = "Звучить Legacy Helper (Advanced).";
          }
        }
      });
    } catch (error) {
      result.className = "hint error";
      result.textContent = `Помилка: ${friendlyServiceError(error)}`;
    } finally {
      button.disabled = false;
      if (wasReadyPolling) setReadyPolling(true);
      if (wasServicePolling) setServicePolling(true);
    }
  }

  async function initialize() {
    ensureVoicePackageMeters();
    activePlatformGuide = await loadPlatformGuide();
    renderPlatformSetup(activePlatformGuide);
    const stored = await chrome.storage.local.get(shared.DEFAULT_SETTINGS);
    const normalizedSettings = shared.normalizeSettings(stored);
    render(normalizedSettings);
    const privateSettings = await chrome.storage.local.get({ [tokenStorageKey]: "", [premiumStorageKey]: "" });
    document.getElementById("helperToken").value = shared.normalizeShortCode(privateSettings[tokenStorageKey] || "");
    document.getElementById("premiumLicense").value = shared.normalizeShortCode(privateSettings[premiumStorageKey] || "");
    wireSecretToggles();
    const premiumLink = document.getElementById("premium-contact");
    if (premiumLink && AI_NTTS_CONFIG.premiumContactUrl) premiumLink.href = AI_NTTS_CONFIG.premiumContactUrl;
    const setupLink = document.getElementById("helper-setup-link");
    if (setupLink && AI_NTTS_CONFIG.helperSetupUrl) setupLink.href = AI_NTTS_CONFIG.helperSetupUrl;
    document.getElementById("copy-install").addEventListener("click", copyInstallCommand);
    const copyRestart = document.getElementById("copy-restart");
    if (copyRestart) copyRestart.addEventListener("click", copyRestartCommand);
    for (const input of Object.values(elements)) input.addEventListener("input", scheduleSave);
    for (const name of voiceFieldIds) {
      for (const input of document.querySelectorAll(`input[name="${name}"]`)) {
        input.addEventListener("change", async () => {
          scheduleSave();
          setReadyPolling(true);
          const result = document.getElementById("test-result");
          try {
            const pkg = await ensureSelectedVoicePackage(input.value);
            if (pkg && !pkg.ok && pkg.state !== "ready" && pkg.error) {
              result.className = "hint error";
              result.textContent = `Помилка: ${friendlyServiceError(pkg.error)}`;
            }
          } catch (error) {
            if (result) {
              result.className = "hint error";
              result.textContent = `Помилка: ${friendlyServiceError(error)}`;
            }
          }
        });
      }
    }
    document.getElementById("save-token").addEventListener("click", saveToken);
    document.getElementById("clear-token").addEventListener("click", clearToken);
    document.getElementById("save-premium").addEventListener("click", savePremium);
    document.getElementById("clear-premium").addEventListener("click", clearPremium);
    document.getElementById("check-service").addEventListener("click", checkService);
    const refreshReady = document.getElementById("refresh-ready");
    if (refreshReady) refreshReady.addEventListener("click", refreshReadyStatus);
    const cancelDownloadBtn = document.getElementById("voice-download-cancel");
    if (cancelDownloadBtn) {
      cancelDownloadBtn.addEventListener("click", async () => {
        let voiceId = cancelDownloadBtn.dataset.voice || "";
        if (!voiceId) {
          const summary = await chrome.runtime.sendMessage({ type: "AI_NTTS_VOICE_PACKAGE_SUMMARY" }).catch(() => null);
          const downloading = Object.entries(summary?.byVoiceId || {})
            .filter(([, state]) => state?.state === "downloading")
            .map(([id]) => id);
          voiceId = downloading.length === 1 ? downloading[0] : "";
        }
        if (!voiceId) {
          cancelDownloadBtn.disabled = true;
          return;
        }
        cancelVoiceDownload(voiceId);
      });
    }
    for (const language of ["uk", "ru"]) {
      document.getElementById(`prepare-${language}`).addEventListener("click", async (event) => {
        const button = event.currentTarget;
        const result = document.getElementById("model-result");
        button.disabled = true;
        result.className = "hint";
        const voiceField = language === "uk" ? "voiceUk" : "voiceRu";
        const voiceId = readVoiceField(voiceField);
        result.hidden = false;
        result.textContent = "Завантажую / готую обраний голос…";
        try {
          if (!voiceId) throw new Error("voice not selected");
          const pkg = await ensureSelectedVoicePackage(voiceId);
          if (!pkg?.ok && pkg?.state !== "ready") throw new Error(pkg?.error || "package download failed");
          const response = await chrome.runtime.sendMessage({
            type: "AI_NTTS_PREPARE_LOCAL_NEURAL",
            language,
            voiceId
          });
          if (!response?.ok) throw new Error(response?.error || "model preparation failed");
          result.className = "hint ok";
          result.textContent = language === "uk"
            ? "Обраний український голос готовий."
            : "Обраний російський голос готовий.";
        } catch (error) {
          result.className = "hint error";
          result.textContent = `Помилка: ${String(error?.message || error)}`;
        } finally {
          await refreshReadyStatus();
          button.disabled = false;
        }
      });
    }
    elements.legacyHelperEnabled.addEventListener("change", () => {
      if (elements.legacyHelperEnabled.checked) checkService();
      else applyConnectionStatus({ state: "disabled" });
    });
    for (const language of shared.LANGUAGES) {
      document.getElementById(`test-${language}`).addEventListener("click", (event) => {
        testVoice(language, event.currentTarget);
      });
    }
    document.getElementById("reset").addEventListener("click", async () => {
      const defaults = shared.normalizeSettings(shared.DEFAULT_SETTINGS);
      render(defaults);
      await chrome.storage.local.set(defaults);
      document.getElementById("save-state").textContent = "Налаштування скинуто";
    });
    document.getElementById("reset-usage").addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "AI_NTTS_RESET_LOCAL_USAGE" });
      await renderLocalUsage();
    });
    await refreshReadyStatus();
    if (normalizedSettings.legacyHelperEnabled) await checkService();
    else applyConnectionStatus({ state: "disabled" });
    await renderLocalUsage();
    const session = await chrome.storage.session.get({ aiNttsFocusSetup: false });
    if (session.aiNttsFocusSetup) {
      await chrome.storage.session.remove("aiNttsFocusSetup");
      focusSetupSection();
    }
  }

  initialize().catch((error) => {
    document.getElementById("save-state").textContent = `Помилка: ${String(error?.message || error)}`;
  });
})();
