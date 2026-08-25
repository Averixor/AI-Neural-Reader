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
  let saveTimer = null;

  function friendlyServiceError(error) {
    const message = String(error?.message || error);
    if (/Failed to fetch|NetworkError|ERR_CONNECTION_REFUSED/i.test(message)) {
      return "Локальна служба недоступна. Запустіть ai-tts-helper.service і повторіть перевірку.";
    }
    return message;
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

  async function checkService() {
    const button = document.getElementById("check-service");
    const dot = document.getElementById("status-dot");
    const title = document.getElementById("status-title");
    const detail = document.getElementById("status-detail");
    button.disabled = true;
    dot.className = "dot checking";
    title.textContent = "Перевіряю локальний сервіс…";
    try {
      const response = await chrome.runtime.sendMessage({ type: "AI_NTTS_HEALTH" });
      if (!response?.ok) throw new Error(response?.error || "сервіс не відповідає");
      const pairing = await chrome.runtime.sendMessage({ type: "AI_NTTS_PAIR_STATUS" });
      if (!pairing?.ok) {
        dot.className = "dot warning";
        title.textContent = "Сервіс знайдено · потрібне підключення";
        detail.textContent = `Helper ${response.version || "1.0"} працює, але pairing token не підтверджено. Вставте актуальний токен і натисніть «Під’єднати».`;
        return;
      }
      dot.className = "dot ok";
      title.textContent = "Сервіс готовий · pairing підтверджено";
      detail.textContent = `Edge Neural: 7 мов · Piper: встановлені локальні моделі · версія ${response.version || "1.0"}`;
    } catch (error) {
      dot.className = "dot error";
      title.textContent = "Сервіс недоступний";
      detail.textContent = friendlyServiceError(error);
    } finally {
      button.disabled = false;
    }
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
    const validation = await chrome.runtime.sendMessage({ type: "AI_NTTS_VALIDATE_TOKEN", token });
    if (!validation?.ok) {
      result.className = "hint error";
      result.textContent = `Не вдалося підтвердити токен: ${validation?.error || "локальна служба відхилила запит"}`;
      return;
    }
    await chrome.storage.local.set({ [tokenStorageKey]: token, helperDisabled: false });
    result.className = "hint ok";
    result.textContent = "Локальну службу під’єднано. Токен зберігається лише у цьому профілі Chrome.";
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
    const samples = {
      uk: "Вітаю! Це природний український голос для ваших AI-чатів.",
      ru: "Здравствуйте! Это естественный русский голос для ваших AI-чатов.",
      en: "Hello. This is a natural English voice for your AI chats.",
      es: "Hola. Esta es una voz natural en español para tus chats de IA.",
      de: "Hallo. Das ist eine natürliche deutsche Stimme für Ihre KI-Chats.",
      fr: "Bonjour. Voici une voix française naturelle pour vos chats IA.",
      pl: "Cześć. To naturalny polski głos do twoich czatów AI."
    };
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
    const privateSettings = await chrome.storage.local.get({ [tokenStorageKey]: "" });
    document.getElementById("helperToken").value = String(privateSettings[tokenStorageKey] || "");
    for (const input of Object.values(elements)) input.addEventListener("input", scheduleSave);
    document.getElementById("save-token").addEventListener("click", saveToken);
    document.getElementById("clear-token").addEventListener("click", clearToken);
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
