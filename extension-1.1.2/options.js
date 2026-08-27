(() => {
  "use strict";

  const shared = AI_NTTS_SHARED;
  const fieldIds = [
    "autoRead", "onlineConsent", "languageMode", "defaultLanguage",
    "voiceUk", "voiceRu", "voiceEn", "voiceEs", "voiceDe", "voiceFr", "voicePl",
    "speed", "pitch", "volume", "readCode", "readLinks", "stripMarkdown"
  ];
  const elements = Object.fromEntries(fieldIds.map((id) => [id, document.getElementById(id)]));
  const tokenStorageKey = AI_NTTS_CONFIG.tokenStorageKey || "helperToken";
  const premiumStorageKey = AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
  let saveTimer = null;
  let servicePollTimer = null;

  function helperInstallCommand() {
    return AI_NTTS_CONFIG.helperInstallCommand
      || "curl -fL -o /tmp/ai-neural-reader-install-helper.sh https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/install-helper.sh && sh /tmp/ai-neural-reader-install-helper.sh";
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

  function applyConnectionStatus(status) {
    const dot = document.getElementById("status-dot");
    const title = document.getElementById("status-title");
    const detail = document.getElementById("status-detail");
    const version = status?.version || "1.1";
    const state = status?.state || "unreachable";

    if (state === "connected") {
      setServicePolling(false);
      dot.className = "dot ok";
      title.textContent = "Підключено";
      detail.textContent = status.premium
        ? `Premium активний · 7 мов · версія ${version}`
        : `Безкоштовно UK/RU · Premium для EN/ES/DE/FR/PL · версія ${version}`;
      return;
    }

    setServicePolling(true);
    if (state === "unpaired") {
      dot.className = "dot warning";
      title.textContent = "Служба працює · потрібен токен";
      detail.textContent = `Служба ${version} запущена. Вставте pairing token з виводу інсталятора або з ~/.config/ai-tts-helper/token і натисніть «Під’єднати».`;
      return;
    }
    if (state === "unauthorized") {
      dot.className = "dot warning";
      title.textContent = "Токен не підходить";
      detail.textContent = `Служба ${version} відповідає, але збережений токен відхилено. Перевставте актуальний token з ~/.config/ai-tts-helper/token або з повторного запуску інсталятора.`;
      return;
    }
    dot.className = "dot error";
    title.textContent = "Службу не знайдено";
    detail.textContent = "Немає відповіді на 127.0.0.1:8765. Якщо helper ще не ставили — виконайте три кроки вище. Якщо вже ставили: systemctl --user restart ai-tts-helper.service";
  }

  async function checkService(options = {}) {
    const quiet = Boolean(options.quiet);
    const button = document.getElementById("check-service");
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

  function populateVoices() {
    for (const language of shared.LANGUAGES) {
      const select = elements[shared.VOICE_SETTING_KEYS[language]];
      for (const voice of shared.VOICES[language]) {
        select.add(new Option(voice.label, voice.value));
      }
    }
  }

  function readForm() {
    return shared.normalizeSettings({
      autoRead: elements.autoRead.checked,
      onlineConsent: elements.onlineConsent.checked,
      languageMode: elements.languageMode.value,
      defaultLanguage: elements.defaultLanguage.value,
      voiceUk: elements.voiceUk.value,
      voiceRu: elements.voiceRu.value,
      voiceEn: elements.voiceEn.value,
      voiceEs: elements.voiceEs.value,
      voiceDe: elements.voiceDe.value,
      voiceFr: elements.voiceFr.value,
      voicePl: elements.voicePl.value,
      speed: Number(elements.speed.value),
      pitch: Number(elements.pitch.value),
      volume: Number(elements.volume.value),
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
    updateRangeLabels();
  }

  function updateRangeLabels() {
    document.getElementById("pitch-value").textContent = `${Number(elements.pitch.value)} Hz`;
    document.getElementById("volume-value").textContent = `${Math.round(Number(elements.volume.value) * 100)}%`;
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
    if (/Failed to fetch|NetworkError|ERR_CONNECTION_REFUSED|unreachable/i.test(message)) {
      return "Локальна служба ще не підключена. Відкрийте налаштування AI Neural Reader — там три кроки: команда встановлення, токен і кнопка «Під’єднати».";
    }
    if (/premium required/i.test(message)) {
      return "Ця мова входить у Premium. Вставте ліцензійний ключ нижче.";
    }
    if (/unauthorized/i.test(message)) {
      return "Pairing token не підходить. Перевставте токен у Settings.";
    }
    return message;
  }

  async function copyInstallCommand() {
    const command = helperInstallCommand();
    const button = document.getElementById("copy-install");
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

  async function saveToken() {
    const input = document.getElementById("helperToken");
    const result = document.getElementById("pairing-result");
    const token = input.value.trim();
    if (token.length < 32) {
      result.className = "hint error";
      result.textContent = "Токен має містити щонайменше 32 символи.";
      return;
    }
    const previous = await chrome.storage.local.get([tokenStorageKey]);
    const previousToken = previous[tokenStorageKey];
    await chrome.storage.local.set({ [tokenStorageKey]: token, helperDisabled: false });
    const status = await chrome.runtime.sendMessage({ type: "AI_NTTS_CONNECTION_STATUS" });
    if (status?.state !== "connected") {
      if (typeof previousToken === "string" && previousToken.length >= 32) {
        await chrome.storage.local.set({ [tokenStorageKey]: previousToken });
      } else {
        await chrome.storage.local.remove(tokenStorageKey);
      }
      result.className = "hint error";
      if (status?.errorCode === "unauthorized" || status?.state === "unauthorized") {
        result.textContent = "Токен не підходить. Скопіюйте актуальний рядок з ~/.config/ai-tts-helper/token або з виводу інсталятора і спробуйте знову.";
      } else if (status?.errorCode === "unreachable" || status?.state === "unreachable") {
        result.textContent = "Службу не знайдено на 127.0.0.1:8765. Спочатку встановіть або запустіть helper (кроки вище).";
      } else {
        result.textContent = "Не вдалося підтвердити токен. Перевірте, що служба запущена, і вставте правильний pairing token.";
      }
      return;
    }
    result.className = "hint ok";
    result.textContent = "Локальну службу під’єднано. Токен зберігається лише у цьому профілі Chrome.";
    await checkService();
  }

  async function savePremium() {
    const input = document.getElementById("premiumLicense");
    const result = document.getElementById("premium-result");
    const license = input.value.trim();
    if (license.length < 32) {
      result.className = "hint error";
      result.textContent = "Premium-ключ має містити щонайменше 32 символи.";
      return;
    }
    await chrome.storage.local.set({ [premiumStorageKey]: license });
    const status = await chrome.runtime.sendMessage({ type: "AI_NTTS_CONNECTION_STATUS" });
    if (status?.state !== "connected") {
      result.className = "hint error";
      result.textContent = status?.state === "unauthorized"
        ? "Спочатку виправте pairing token."
        : "Спочатку під’єднайте локальну службу.";
      return;
    }
    if (!status.premium) {
      result.className = "hint error";
      result.textContent = "Ключ не в allowlist helper. Додайте SHA-256 ключа в premium-allowlist.txt або premium-token.";
      return;
    }
    result.className = "hint ok";
    result.textContent = "Premium активовано: EN, ES, DE, FR і PL.";
    await checkService();
  }

  async function clearPremium() {
    await chrome.storage.local.remove(premiumStorageKey);
    document.getElementById("premiumLicense").value = "";
    const result = document.getElementById("premium-result");
    result.className = "hint";
    result.textContent = "Premium вимкнено. Залишаються українська та російська.";
    await checkService();
  }

  async function clearToken() {
    await chrome.storage.local.remove(tokenStorageKey);
    await chrome.storage.local.set({ helperDisabled: true });
    document.getElementById("helperToken").value = "";
    const result = document.getElementById("pairing-result");
    result.className = "hint";
    result.textContent = "Локальну службу від’єднано.";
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

  async function testVoice(language, button) {
    const result = document.getElementById("test-result");
    const settings = readForm();
    const requestId = `options-${Date.now()}-${crypto.randomUUID()}`;
    // cspell:disable
    const samples = {
      uk: "Вітаю! Це природний український голос для ваших AI-чатів.",
      ru: "Здравствуйте! Это естественный русский голос для ваших AI-чатов.",
      en: "Hello. This is a natural English voice for your AI chats.",
      es: "Hola. Esta es una voz natural en español para tus chats de IA.",
      de: "Hallo. Das ist eine natürliche deutsche Stimme für Ihre KI-Chats.",
      fr: "Bonjour. Voici une voix française naturelle pour vos chats IA.",
      pl: "Cześć. To naturalny polski głos do twoich czatów AI."
    };
    // cspell:enable
    const text = samples[language] || samples.en;
    button.disabled = true;
    result.className = "hint";
    result.textContent = "Створюю аудіо…";
    try {
      const response = await chrome.runtime.sendMessage({
        type: "AI_NTTS_SYNTHESIZE",
        requestId,
        payload: {
          text,
          language,
          voice: shared.voiceForLanguage(settings, language),
          speed: settings.speed,
          pitch: settings.pitch,
          volume: settings.volume,
          backend: "auto"
        }
      });
      if (!response?.ok) throw new Error(response?.error || "помилка TTS");
      result.className = "hint ok";
      result.textContent = response.backend === "piper"
        ? "Звучить локальний резервний голос Piper (офлайн)."
        : "Звучить Microsoft Neural TTS.";
      const playbackId = crypto.randomUUID();
      const playback = await chrome.runtime.sendMessage({
        type: "AI_NTTS_PLAY_AUDIO",
        dataUrl: response.dataUrl,
        playbackId
      });
      if (!playback?.ok) throw new Error(playback?.error || "помилка відтворення");
    } catch (error) {
      result.className = "hint error";
      result.textContent = `Помилка: ${friendlyServiceError(error)}`;
    } finally {
      button.disabled = false;
    }
  }

  async function initialize() {
    populateVoices();
    const stored = await chrome.storage.local.get(shared.DEFAULT_SETTINGS);
    render(shared.normalizeSettings(stored));
    const privateSettings = await chrome.storage.local.get({ [tokenStorageKey]: "", [premiumStorageKey]: "" });
    document.getElementById("helperToken").value = String(privateSettings[tokenStorageKey] || "");
    document.getElementById("premiumLicense").value = String(privateSettings[premiumStorageKey] || "");
    const premiumLink = document.getElementById("premium-contact");
    if (premiumLink && AI_NTTS_CONFIG.premiumContactUrl) premiumLink.href = AI_NTTS_CONFIG.premiumContactUrl;
    const setupLink = document.getElementById("helper-setup-link");
    if (setupLink && AI_NTTS_CONFIG.helperSetupUrl) setupLink.href = AI_NTTS_CONFIG.helperSetupUrl;
    const installCommand = document.getElementById("install-command");
    if (installCommand) installCommand.textContent = helperInstallCommand();
    document.getElementById("copy-install").addEventListener("click", copyInstallCommand);
    for (const input of Object.values(elements)) input.addEventListener("input", scheduleSave);
    document.getElementById("save-token").addEventListener("click", saveToken);
    document.getElementById("clear-token").addEventListener("click", clearToken);
    document.getElementById("save-premium").addEventListener("click", savePremium);
    document.getElementById("clear-premium").addEventListener("click", clearPremium);
    document.getElementById("check-service").addEventListener("click", checkService);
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
    await checkService();
    await renderLocalUsage();
  }

  initialize().catch((error) => {
    document.getElementById("save-state").textContent = `Помилка: ${String(error?.message || error)}`;
  });
})();
