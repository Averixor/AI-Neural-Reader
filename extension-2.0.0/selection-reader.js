(() => {
  "use strict";

  globalThis.__AI_NTTS_SELECTION_READER__?.destroy?.();

  const ROOT_ID = "ai-ntts-selection-reader";
  const uiLanguage = String(navigator.language || "en").toLowerCase();
  const strings = uiLanguage.startsWith("uk")
    ? {
        title: "AI Neural Reader", ready: "Готово", preparing: "Завантаження моделі…",
        downloading: "Завантаження голосу {n}%…",
        playing: "Читає…", paused: "Пауза",
        stopped: "Зупинено", error: "Помилка", pause: "Пауза", resume: "Відтворити",
        stop: "Стоп", speed: "Швидкість", refresh: "Оновити зараз", drag: "Перетягніть вікно",
        later: "Пізніше", monitor: "Монітор оновлень сторінки", prompt: "Запитувати",
        auto: "Автооновлення", interval: "Перевірка", disable: "Вимкнути",
        changed: "Доступне оновлення сторінки. Оновити зараз?", ignore: "Ігнорувати",
        unsaved: "Сторінка змінилася, але є введений текст. Автооновлення призупинено.",
        updated: "Розширення оновлено до версії {version}. Оновити сторінку?",
        prepareTimeout: "Завантаження зависло. Відкрийте Налаштування → Prepare, потім Listen знову."
      }
    : uiLanguage.startsWith("ru")
      ? {
          title: "AI Neural Reader", ready: "Готово", preparing: "Загрузка модели…",
          downloading: "Загрузка голоса {n}%…",
          playing: "Читает…", paused: "Пауза",
          stopped: "Остановлено", error: "Ошибка", pause: "Пауза", resume: "Воспроизвести",
          stop: "Стоп", speed: "Скорость", refresh: "Обновить сейчас", drag: "Перетащите окно",
          later: "Позже", monitor: "Монитор обновлений страницы", prompt: "Спрашивать",
          auto: "Автообновление", interval: "Проверка", disable: "Выключить",
          changed: "Доступно обновление страницы. Обновить сейчас?", ignore: "Игнорировать",
          unsaved: "Страница изменилась, но есть введённый текст. Автообновление приостановлено.",
          updated: "Расширение обновлено до версии {version}. Обновить страницу?",
          prepareTimeout: "Загрузка зависла. Откройте Настройки → Prepare, затем Listen снова."
        }
      : {
          title: "AI Neural Reader", ready: "Ready", preparing: "Loading model…",
          downloading: "Downloading voice {n}%…",
          playing: "Reading…", paused: "Paused",
          stopped: "Stopped", error: "Error", pause: "Pause", resume: "Play", stop: "Stop",
          speed: "Speed", refresh: "Refresh now", later: "Later", drag: "Drag to move",
          monitor: "Page update monitor", prompt: "Ask first", auto: "Auto-refresh",
          interval: "Check", disable: "Disable", changed: "Page update available. Refresh now?",
          ignore: "Ignore", unsaved: "The page changed, but typed text was found. Auto-refresh is paused.",
          updated: "Extension updated to version {version}. Refresh this page?",
          prepareTimeout: "Download stalled. Open Settings → Prepare, then Listen again."
        };

  const state = {
    text: "",
    position: 0,
    sessionId: "",
    chunkOffset: 0,
    chunkLength: 0,
    chunkIndex: 0,
    chunkCount: 0,
    status: "ready",
    speed: 1,
    lastExactAt: 0,
    estimatedAt: performance.now(),
    heardAudio: false,
    downloadProgress: null,
    preparingSince: 0,
    monitor: { enabled: false, mode: "prompt", intervalSeconds: 15 },
    monitorBaseline: "",
    monitorCandidate: "",
    monitorTimer: null,
    monitorDebounce: null,
    observer: null,
    reloadTimer: null,
    sourceWordRanges: [],
    updateNoticeVersion: "",
    drag: null,
    destroyed: false
  };

  function element(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const root = element("aside", "ai-ntts-reader");
  root.id = ROOT_ID;
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", strings.title);

  const header = element("div", "ai-ntts-reader__header");
  header.title = strings.drag || "Drag to move";
  const title = element("strong", "ai-ntts-reader__title", strings.title);
  const status = element("span", "ai-ntts-reader__status", strings.ready);
  const close = element("button", "ai-ntts-reader__close", "×");
  close.type = "button";
  close.title = strings.later;
  header.append(title, status, close);

  const updateBanner = element("section", "ai-ntts-reader__notice");
  updateBanner.hidden = true;
  const updateText = element("span", "ai-ntts-reader__notice-text");
  const updateActions = element("div", "ai-ntts-reader__notice-actions");
  const refreshButton = element("button", "ai-ntts-reader__primary", strings.refresh);
  const laterButton = element("button", "ai-ntts-reader__button", strings.later);
  refreshButton.type = laterButton.type = "button";
  updateActions.append(refreshButton, laterButton);
  updateBanner.append(updateText, updateActions);

  const readerSection = element("section", "ai-ntts-reader__speech");
  readerSection.hidden = true;
  const textTrack = element("div", "ai-ntts-reader__text");
  const readText = element("span", "ai-ntts-reader__read");
  const currentText = element("mark", "ai-ntts-reader__current");
  const unreadText = element("span", "ai-ntts-reader__unread");
  textTrack.append(readText, currentText, unreadText);
  const progressLine = element("div", "ai-ntts-reader__progress");
  const progressFill = element("div", "ai-ntts-reader__progress-fill");
  const progressPercent = element("span", "ai-ntts-reader__percent", "0%");
  progressLine.append(progressFill);
  const controls = element("div", "ai-ntts-reader__controls");
  const pauseButton = element("button", "ai-ntts-reader__primary", `⏸ ${strings.pause}`);
  const stopButton = element("button", "ai-ntts-reader__button", `■ ${strings.stop}`);
  pauseButton.type = stopButton.type = "button";
  const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  function snapSpeed(value) {
    const n = Number(value);
    const seed = Number.isFinite(n) ? n : 1;
    let best = SPEED_PRESETS[0];
    let bestDist = Math.abs(seed - best);
    for (let i = 1; i < SPEED_PRESETS.length; i += 1) {
      const preset = SPEED_PRESETS[i];
      const dist = Math.abs(seed - preset);
      if (dist < bestDist) {
        best = preset;
        bestDist = dist;
      }
    }
    return best;
  }
  function formatSpeed(value) {
    return `${Number(value).toFixed(2)}×`;
  }
  const speedLabel = element("label", "ai-ntts-reader__select-label", `${strings.speed} `);
  const speed = element("select", "ai-ntts-reader__select ai-ntts-reader__speed");
  for (const preset of SPEED_PRESETS) {
    const option = element("option", "", formatSpeed(preset));
    option.value = String(preset);
    if (preset === 1) option.selected = true;
    speed.append(option);
  }
  speedLabel.append(speed);
  controls.append(pauseButton, stopButton, speedLabel, progressPercent);
  readerSection.append(textTrack, progressLine, controls);

  const monitorSection = element("section", "ai-ntts-reader__monitor");
  monitorSection.hidden = true;
  const monitorHeader = element("div", "ai-ntts-reader__monitor-header");
  monitorHeader.append(element("strong", "", strings.monitor));
  const mode = element("select", "ai-ntts-reader__select");
  const promptOption = element("option", "", strings.prompt);
  promptOption.value = "prompt";
  const autoOption = element("option", "", strings.auto);
  autoOption.value = "auto";
  mode.append(promptOption, autoOption);
  const intervalLabel = element("label", "ai-ntts-reader__select-label", `${strings.interval} `);
  const interval = element("select", "ai-ntts-reader__select");
  for (const seconds of [5, 15, 30, 60, 300]) {
    const option = element("option", "", seconds < 60 ? `${seconds} s` : `${seconds / 60} min`);
    option.value = String(seconds);
    interval.append(option);
  }
  intervalLabel.append(interval);
  const disableMonitor = element("button", "ai-ntts-reader__button", strings.disable);
  disableMonitor.type = "button";
  monitorHeader.append(mode, intervalLabel, disableMonitor);
  const changeNotice = element("div", "ai-ntts-reader__change");
  changeNotice.hidden = true;
  const changeText = element("span", "");
  const changeActions = element("div", "ai-ntts-reader__notice-actions");
  const changeRefresh = element("button", "ai-ntts-reader__primary", strings.refresh);
  const changeIgnore = element("button", "ai-ntts-reader__button", strings.ignore);
  changeRefresh.type = changeIgnore.type = "button";
  changeActions.append(changeRefresh, changeIgnore);
  changeNotice.append(changeText, changeActions);
  monitorSection.append(monitorHeader, changeNotice);

  root.append(header, updateBanner, readerSection, monitorSection);
  (document.documentElement || document.body).append(root);

  function runtimeEvent() {
    try {
      return globalThis.chrome?.runtime?.onMessage || null;
    } catch (_) {
      return null;
    }
  }

  function send(message) {
    try {
      if (!globalThis.chrome?.runtime?.id) return Promise.resolve({ ok: false });
      return chrome.runtime.sendMessage(message).catch(() => ({ ok: false }));
    } catch (_) {
      return Promise.resolve({ ok: false });
    }
  }

  function reveal() {
    root.hidden = false;
    restorePanelPosition();
  }

  function clampPanelPosition(left, top) {
    const margin = 8;
    const width = root.offsetWidth || 520;
    const height = root.offsetHeight || 240;
    const maxLeft = Math.max(margin, window.innerWidth - width - margin);
    const maxTop = Math.max(margin, window.innerHeight - height - margin);
    return {
      left: Math.min(maxLeft, Math.max(margin, left)),
      top: Math.min(maxTop, Math.max(margin, top))
    };
  }

  function applyPanelPosition(left, top) {
    const pos = clampPanelPosition(left, top);
    root.style.left = `${pos.left}px`;
    root.style.top = `${pos.top}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
    root.dataset.dragged = "1";
    try {
      sessionStorage.setItem("ai-ntts-reader-pos", JSON.stringify(pos));
    } catch (_) {
      // private mode / blocked storage
    }
    return pos;
  }

  function restorePanelPosition() {
    try {
      const raw = sessionStorage.getItem("ai-ntts-reader-pos");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Number.isFinite(Number(parsed?.left)) || !Number.isFinite(Number(parsed?.top))) return;
      applyPanelPosition(Number(parsed.left), Number(parsed.top));
    } catch (_) {
      // ignore bad cache
    }
  }

  function updatePauseButton() {
    const paused = state.status === "paused";
    pauseButton.textContent = paused ? `▶ ${strings.resume}` : `⏸ ${strings.pause}`;
    pauseButton.setAttribute("aria-pressed", paused ? "true" : "false");
    pauseButton.disabled = !state.sessionId
      || !["playing", "paused", "preparing"].includes(state.status);
  }

  function statusText(value) {
    if (value === "preparing") {
      if (Number.isFinite(state.downloadProgress)) {
        return strings.downloading.replace("{n}", String(Math.max(0, Math.min(100, Math.round(state.downloadProgress)))));
      }
      return strings.preparing;
    }
    if (value === "playing") return strings.playing;
    if (value === "paused") return strings.paused;
    if (value === "error") return strings.error;
    if (["cancelled", "ended", "stopped"].includes(value)) return strings.stopped;
    return strings.ready;
  }

  function renderText() {
    const length = state.text.length;
    const position = Math.max(0, Math.min(length, Math.round(state.position)));
    let wordStart = position;
    if (wordStart < length && !/\s/.test(state.text[wordStart]) && wordStart > 0 && !/\s/.test(state.text[wordStart - 1])) {
      while (wordStart > 0 && !/\s/.test(state.text[wordStart - 1])) wordStart -= 1;
    } else {
      while (wordStart < length && /\s/.test(state.text[wordStart])) wordStart += 1;
    }
    let wordEnd = wordStart;
    while (wordEnd < length && !/\s/.test(state.text[wordEnd])) wordEnd += 1;
    readText.textContent = state.text.slice(0, wordStart);
    currentText.textContent = state.text.slice(wordStart, wordEnd);
    currentText.hidden = wordStart >= length;
    unreadText.textContent = state.text.slice(wordEnd);
    const progress = length > 0 ? Math.max(0, Math.min(1, position / length)) : 0;
    progressFill.style.width = `${(progress * 100).toFixed(1)}%`;
    progressPercent.textContent = `${Math.round(progress * 100)}%`;
    status.textContent = statusText(state.status);
    status.dataset.state = state.status;
    const wordIndex = (state.text.slice(0, wordStart).match(/\S+/gu) || []).length;
    highlightSourceWord(currentText.hidden ? -1 : wordIndex);
    updatePauseButton();
    if (state.status === "playing" && !currentText.hidden) {
      currentText.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function showUpdateNotice(notice) {
    if (!notice?.version) return;
    state.updateNoticeVersion = String(notice.version);
    updateText.textContent = strings.updated.replace("{version}", String(notice.version));
    updateBanner.hidden = false;
    reveal();
  }

  function dismissUpdateNotice() {
    send({ type: "AI_NTTS_DISMISS_UPDATE_NOTICE", version: String(state.updateNoticeVersion || "") });
    updateBanner.hidden = true;
  }

  function normalizedWord(value) {
    return String(value || "").toLocaleLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  }

  function captureSourceWordRanges(cleanText) {
    state.sourceWordRanges = [];
    if (!globalThis.CSS?.highlights || typeof globalThis.Highlight !== "function") return;
    const selection = globalThis.getSelection?.();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const selectedRange = selection.getRangeAt(0).cloneRange();
    const common = selectedRange.commonAncestorContainer;
    const walkRoot = common.nodeType === Node.TEXT_NODE ? common.parentNode : common;
    if (!walkRoot) return;
    const walker = document.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT);
    const segments = [];
    let rawText = "";
    while (walker.nextNode()) {
      const node = walker.currentNode;
      let intersects = false;
      try { intersects = selectedRange.intersectsNode(node); } catch (_) { intersects = false; }
      if (!intersects) continue;
      let startOffset = node === selectedRange.startContainer ? selectedRange.startOffset : 0;
      let endOffset = node === selectedRange.endContainer ? selectedRange.endOffset : node.nodeValue.length;
      startOffset = Math.max(0, Math.min(node.nodeValue.length, startOffset));
      endOffset = Math.max(startOffset, Math.min(node.nodeValue.length, endOffset));
      const value = node.nodeValue.slice(startOffset, endOffset);
      if (!value) continue;
      segments.push({ node, startOffset, rawStart: rawText.length, rawEnd: rawText.length + value.length });
      rawText += value;
    }
    if (!rawText) return;

    const rawWords = [];
    for (const match of rawText.matchAll(/\S+/gu)) {
      const ranges = [];
      const tokenStart = match.index;
      const tokenEnd = tokenStart + match[0].length;
      for (const segment of segments) {
        const overlapStart = Math.max(tokenStart, segment.rawStart);
        const overlapEnd = Math.min(tokenEnd, segment.rawEnd);
        if (overlapStart >= overlapEnd) continue;
        const range = document.createRange();
        range.setStart(segment.node, segment.startOffset + overlapStart - segment.rawStart);
        range.setEnd(segment.node, segment.startOffset + overlapEnd - segment.rawStart);
        ranges.push(range);
      }
      rawWords.push({ normalized: normalizedWord(match[0]), ranges });
    }

    let rawCursor = 0;
    for (const match of String(cleanText || "").matchAll(/\S+/gu)) {
      const wanted = normalizedWord(match[0]);
      let found = rawCursor;
      for (let index = rawCursor; index < Math.min(rawWords.length, rawCursor + 16); index += 1) {
        if (rawWords[index].normalized === wanted) {
          found = index;
          break;
        }
      }
      state.sourceWordRanges.push(rawWords[found]?.ranges || []);
      rawCursor = Math.min(rawWords.length, found + 1);
    }
    selection.removeAllRanges();
  }

  function highlightSourceWord(wordIndex) {
    if (!globalThis.CSS?.highlights || typeof globalThis.Highlight !== "function") return;
    const ranges = state.sourceWordRanges[wordIndex] || [];
    if (ranges.length) CSS.highlights.set("ai-ntts-current-word", new Highlight(...ranges));
    else CSS.highlights.delete("ai-ntts-current-word");
  }

  function startReader(message) {
    state.text = String(message.text || "");
    state.position = 0;
    state.sessionId = "";
    state.chunkOffset = 0;
    state.chunkLength = 0;
    // Preparing until the engine reports real audio — do not fake "playing".
    state.status = "preparing";
    state.heardAudio = false;
    state.downloadProgress = null;
    state.preparingSince = Date.now();
    state.speed = snapSpeed(message.speed || 1);
    state.estimatedAt = performance.now();
    speed.value = String(state.speed);
    readerSection.hidden = false;
    reveal();
    captureSourceWordRanges(state.text);
    renderText();
    if (message.updateNotice) showUpdateNotice(message.updateNotice);
  }

  function setChunk(message) {
    state.sessionId = String(message.sessionId || "");
    state.chunkOffset = Math.max(0, Number(message.chunkOffset || 0));
    state.chunkLength = Math.max(0, Number(message.chunkLength || 0));
    state.chunkIndex = Math.max(0, Number(message.chunkIndex || 0));
    state.chunkCount = Math.max(0, Number(message.chunkCount || 0));
    state.position = state.chunkOffset;
    // Chunk message arrives before synthesis finishes; keep highlight parked.
    state.status = "preparing";
    state.heardAudio = false;
    state.downloadProgress = null;
    state.preparingSince = Date.now();
    state.lastExactAt = Date.now();
    state.estimatedAt = performance.now();
    renderText();
  }

  function applyPlaybackEvent(message) {
    if (!state.sessionId || String(message.sessionId || "") !== state.sessionId) return;
    const incoming = String(message.status || "playing");
    const terminal = ["ended", "cancelled", "error", "stopped"].includes(incoming);
    const hasProgress = Number.isFinite(Number(message.charIndex))
      || (Number.isFinite(Number(message.progress)) && Number(message.progress) > 0)
      || (Number.isFinite(Number(message.currentTime)) && Number(message.currentTime) > 0);
    if (Number.isFinite(Number(message.downloadProgress))) {
      state.downloadProgress = Number(message.downloadProgress);
      state.preparingSince = Date.now();
    }
    // Terminal statuses always win — never promote error/cancel to "playing"
    // just because the payload still carries a progress snapshot.
    if (terminal) {
      state.status = incoming === "stopped" ? "cancelled" : incoming;
      if (incoming === "error" && message.error) status.title = String(message.error);
      state.sessionId = "";
      state.downloadProgress = null;
    } else if (incoming === "paused" || incoming === "preparing") {
      state.status = incoming;
    } else if (incoming === "playing" || incoming === "progress" || hasProgress) {
      state.heardAudio = true;
      state.status = "playing";
      state.downloadProgress = null;
    } else {
      state.status = incoming;
    }
    if (Number.isFinite(Number(message.charIndex))) {
      state.position = state.chunkOffset + Math.max(0, Math.min(state.chunkLength, Number(message.charIndex)));
      state.lastExactAt = Date.now();
    } else if (Number.isFinite(Number(message.progress))) {
      state.position = state.chunkOffset + Math.round(state.chunkLength * Math.max(0, Math.min(1, Number(message.progress))));
      state.lastExactAt = Date.now();
    }
    if (state.status === "ended") state.position = state.chunkOffset + state.chunkLength;
    state.estimatedAt = performance.now();
    renderText();
    if (terminal && state.status !== "ended") highlightSourceWord(-1);
  }

  function completeReader(message) {
    state.status = String(message.status || "ended");
    if (state.status === "ended") state.position = state.text.length;
    if (state.status === "error" && message.error) status.title = String(message.error);
    if (["cancelled", "ended", "error", "stopped"].includes(state.status)) state.sessionId = "";
    renderText();
    if (state.status !== "playing" && state.status !== "paused") highlightSourceWord(-1);
  }

  function fingerprint() {
    const rootNode = document.querySelector("main, article") || document.body;
    if (!rootNode) return "";
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest(`#${ROOT_ID}`)) return NodeFilter.FILTER_REJECT;
        if (parent.closest("script,style,noscript,template,input,textarea,select,[contenteditable]")) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    let text = `${document.title}\n`;
    while (walker.nextNode() && text.length < 200000) text += `${walker.currentNode.nodeValue.trim()} `;
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `${text.length}:${hash >>> 0}`;
  }

  function hasUnsavedInput() {
    return [...document.querySelectorAll("textarea,input:not([type]),input[type='text'],input[type='search'],input[type='email'],[contenteditable]")]
      .some((node) => !node.closest(`#${ROOT_ID}`) && String(node.value ?? node.textContent ?? "").trim());
  }

  function showPageChange(candidate, forcePrompt = false) {
    state.monitorCandidate = candidate;
    const blocked = state.monitor.mode === "auto" && hasUnsavedInput();
    changeText.textContent = blocked ? strings.unsaved : strings.changed;
    changeNotice.hidden = false;
    reveal();
    if (state.monitor.mode === "auto" && !blocked && !forcePrompt) {
      clearTimeout(state.reloadTimer);
      state.reloadTimer = setTimeout(() => location.reload(), 3000);
    }
  }

  function checkPage() {
    if (!state.monitor.enabled || state.destroyed) return;
    const next = fingerprint();
    if (!next) return;
    if (!state.monitorBaseline) {
      state.monitorBaseline = next;
      return;
    }
    if (next !== state.monitorBaseline && next !== state.monitorCandidate) showPageChange(next);
  }

  function schedulePageCheck() {
    if (!state.monitor.enabled) return;
    clearTimeout(state.monitorDebounce);
    state.monitorDebounce = setTimeout(checkPage, 1800);
  }

  function configureMonitor(config, persist = false) {
    state.monitor = {
      enabled: Boolean(config.enabled),
      mode: config.mode === "auto" ? "auto" : "prompt",
      intervalSeconds: Math.max(5, Math.min(300, Number(config.intervalSeconds || 15)))
    };
    monitorSection.hidden = !state.monitor.enabled;
    mode.value = state.monitor.mode;
    interval.value = String(state.monitor.intervalSeconds);
    clearInterval(state.monitorTimer);
    clearTimeout(state.monitorDebounce);
    state.observer?.disconnect();
    state.observer = null;
    if (state.monitor.enabled) {
      reveal();
      state.monitorBaseline = "";
      state.monitorCandidate = "";
      changeNotice.hidden = true;
      state.monitorTimer = setInterval(checkPage, state.monitor.intervalSeconds * 1000);
      state.observer = new MutationObserver((records) => {
        if (records.some((record) => !record.target?.parentElement?.closest?.(`#${ROOT_ID}`))) schedulePageCheck();
      });
      state.observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      setTimeout(checkPage, 1200);
    }
    if (persist) send({ type: "AI_NTTS_PAGE_MONITOR_SET", ...state.monitor });
  }

  pauseButton.addEventListener("click", () => {
    if (!state.sessionId || !["playing", "paused", "preparing"].includes(state.status)) return;
    const action = state.status === "paused" ? "resume" : "pause";
    const previous = state.status;
    // Optimistic toggle so the label switches immediately: Пауза ↔ Відтворити.
    state.status = action === "pause" ? "paused" : "playing";
    updatePauseButton();
    status.textContent = statusText(state.status);
    send({ type: "AI_NTTS_PLAYBACK_CONTROL", action, sessionId: state.sessionId }).then((result) => {
      if (!result?.ok) {
        state.status = previous;
        updatePauseButton();
        status.textContent = statusText(state.status);
        return;
      }
      renderText();
    });
  });
  stopButton.addEventListener("click", () => {
    const sessionId = state.sessionId;
    state.status = "cancelled";
    state.sessionId = "";
    highlightSourceWord(-1);
    renderText();
    if (sessionId) {
      send({ type: "AI_NTTS_PLAYBACK_CONTROL", action: "stop", sessionId }).catch(() => undefined);
    }
  });

  header.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (event.target === close || close.contains(event.target)) return;
    const rect = root.getBoundingClientRect();
    state.drag = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    header.classList.add("ai-ntts-reader__header--dragging");
    try { header.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
    event.preventDefault();
  });
  header.addEventListener("pointermove", (event) => {
    if (!state.drag || state.drag.pointerId !== event.pointerId) return;
    applyPanelPosition(event.clientX - state.drag.offsetX, event.clientY - state.drag.offsetY);
  });
  const endDrag = (event) => {
    if (!state.drag || state.drag.pointerId !== event.pointerId) return;
    state.drag = null;
    header.classList.remove("ai-ntts-reader__header--dragging");
    try { header.releasePointerCapture(event.pointerId); } catch (_) { /* ignore */ }
  };
  header.addEventListener("pointerup", endDrag);
  header.addEventListener("pointercancel", endDrag);
  window.addEventListener("resize", () => {
    if (root.dataset.dragged !== "1" || root.hidden) return;
    const left = Number.parseFloat(root.style.left);
    const top = Number.parseFloat(root.style.top);
    if (Number.isFinite(left) && Number.isFinite(top)) applyPanelPosition(left, top);
  });
  speed.addEventListener("change", () => {
    state.speed = snapSpeed(speed.value);
    speed.value = String(state.speed);
    send({ type: "AI_NTTS_SELECTION_SET_SPEED", sessionId: state.sessionId, value: state.speed });
  });
  refreshButton.addEventListener("click", () => {
    dismissUpdateNotice();
    location.reload();
  });
  laterButton.addEventListener("click", () => {
    dismissUpdateNotice();
  });
  close.addEventListener("click", () => {
    if (state.status === "playing" || state.status === "paused" || state.status === "preparing") {
      send({ type: "AI_NTTS_PLAYBACK_CONTROL", action: "stop", sessionId: state.sessionId });
    }
    root.hidden = true;
  });
  mode.addEventListener("change", () => configureMonitor({ ...state.monitor, mode: mode.value }, true));
  interval.addEventListener("change", () => configureMonitor({ ...state.monitor, intervalSeconds: Number(interval.value) }, true));
  disableMonitor.addEventListener("click", () => configureMonitor({ ...state.monitor, enabled: false }, true));
  changeRefresh.addEventListener("click", () => location.reload());
  changeIgnore.addEventListener("click", () => {
    clearTimeout(state.reloadTimer);
    state.monitorBaseline = state.monitorCandidate || fingerprint();
    state.monitorCandidate = "";
    changeNotice.hidden = true;
  });

  const messageListener = (message, _sender, sendResponse) => {
    if (message?.type === "AI_NTTS_SELECTION_READER_PING") {
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "AI_NTTS_SELECTION_READER_START") startReader(message);
    if (message?.type === "AI_NTTS_SELECTION_READER_CHUNK") setChunk(message);
    if (message?.type === "AI_NTTS_PLAYBACK_EVENT") applyPlaybackEvent(message);
    if (message?.type === "AI_NTTS_SELECTION_READER_COMPLETE") completeReader(message);
    if (message?.type === "AI_NTTS_EXTENSION_UPDATED") showUpdateNotice(message);
    if (message?.type === "AI_NTTS_PAGE_MONITOR_CONFIG") configureMonitor(message);
    return false;
  };
  runtimeEvent()?.addListener(messageListener);

  // If the service worker dies mid-download, COMPLETE never arrives — recover locally.
  const PREPARING_WATCHDOG_MS = 150000;
  const estimateTimer = setInterval(() => {
    if (
      state.status === "preparing"
      && state.preparingSince
      && Date.now() - state.preparingSince > PREPARING_WATCHDOG_MS
    ) {
      state.status = "error";
      state.sessionId = "";
      state.downloadProgress = null;
      status.title = strings.prepareTimeout;
      highlightSourceWord(-1);
      renderText();
      return;
    }
    // Soft fill-in only AFTER real audio progress events. Never advance during
    // Local Neural prepare — that looked like silent "reading" with late sound.
    if (
      state.status !== "playing"
      || !state.heardAudio
      || !state.text
      || !state.chunkLength
      || Date.now() - state.lastExactAt < 800
    ) {
      state.estimatedAt = performance.now();
      return;
    }
    // Only bridge tiny gaps between timeupdate events (max ~0.5s of estimate).
    if (Date.now() - state.lastExactAt > 2000) {
      state.estimatedAt = performance.now();
      return;
    }
    const now = performance.now();
    const elapsed = Math.max(0, Math.min(0.5, (now - state.estimatedAt) / 1000));
    state.estimatedAt = now;
    const chunkEnd = state.chunkOffset + state.chunkLength;
    state.position = Math.min(chunkEnd, state.position + elapsed * 14 * state.speed);
    renderText();
  }, 250);

  globalThis.__AI_NTTS_SELECTION_READER__ = {
    destroy() {
      state.destroyed = true;
      clearInterval(estimateTimer);
      clearInterval(state.monitorTimer);
      clearTimeout(state.monitorDebounce);
      clearTimeout(state.reloadTimer);
      state.observer?.disconnect();
      try { runtimeEvent()?.removeListener(messageListener); } catch (_) { /* Extension was reloaded. */ }
      try { CSS.highlights?.delete("ai-ntts-current-word"); } catch (_) { /* API unavailable. */ }
      root.remove();
    }
  };
})();
