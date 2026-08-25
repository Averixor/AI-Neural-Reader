(() => {
  "use strict";

  let current = null;

  function dataUrlToObjectUrl(dataUrl) {
    const separator = dataUrl.indexOf(",");
    if (separator < 0) throw new Error("invalid audio payload");
    const metadata = dataUrl.slice(0, separator);
    const match = metadata.match(/^data:([^;]+);base64$/i);
    if (!match) throw new Error("invalid audio format");
    const binary = atob(dataUrl.slice(separator + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return URL.createObjectURL(new Blob([bytes], { type: match[1] }));
  }

  function notify(entry, status, error = "") {
    chrome.runtime.sendMessage({
      target: "ai-ntts-background",
      type: "AI_NTTS_AUDIO_EVENT",
      playbackId: entry.playbackId,
      status,
      error
    }).catch(() => undefined);
  }

  function release(entry) {
    entry.audio.pause();
    entry.audio.removeAttribute("src");
    entry.audio.load();
    URL.revokeObjectURL(entry.objectUrl);
  }

  function finish(entry, status, error = "") {
    if (current !== entry) return;
    current = null;
    release(entry);
    notify(entry, status, error);
  }

  function stopCurrent(shouldNotify = true) {
    if (!current) return false;
    const entry = current;
    current = null;
    release(entry);
    if (shouldNotify) notify(entry, "cancelled", "cancelled");
    return true;
  }

  function waitForMetadata(audio) {
    if (audio.readyState >= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      audio.addEventListener("loadedmetadata", resolve, { once: true });
      audio.addEventListener("error", () => reject(new Error("audio decode failed")), { once: true });
    });
  }

  async function play(dataUrl, playbackId, startTime = 0) {
    stopCurrent(false);
    let entry = null;
    try {
      const normalizedPlaybackId = String(playbackId || crypto.randomUUID());
      const objectUrl = dataUrlToObjectUrl(String(dataUrl || ""));
      const audio = new Audio(objectUrl);
      entry = { audio, objectUrl, playbackId: normalizedPlaybackId };
      current = entry;
      audio.addEventListener("ended", () => finish(entry, "ended"), { once: true });
      audio.addEventListener("error", () => finish(entry, "error", "audio decode failed"), { once: true });
      const requestedTime = Number(startTime);
      if (Number.isFinite(requestedTime) && requestedTime > 0) {
        await waitForMetadata(audio);
        if (current !== entry) return { ok: false, error: "cancelled" };
        const maximum = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.05) : requestedTime;
        audio.currentTime = Math.min(requestedTime, maximum);
      }
      await audio.play();
      return { ok: true, playbackId: entry.playbackId };
    } catch (error) {
      const message = String(error?.message || error);
      if (entry && current === entry) finish(entry, "error", message);
      return { ok: false, error: message };
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.target !== "ai-ntts-offscreen") return false;
    if (message.command === "play") {
      play(message.dataUrl, message.playbackId, message.startTime).then(sendResponse);
      return true;
    }
    if (message.command === "pause") {
      if (!current || current.playbackId !== String(message.playbackId || "")) {
        sendResponse({ ok: false, error: "no active audio" });
        return false;
      }
      current.audio.pause();
      sendResponse({ ok: true, currentTime: current.audio.currentTime });
      return false;
    }
    if (message.command === "resume") {
      if (!current || current.playbackId !== String(message.playbackId || "")) {
        sendResponse({ ok: false, error: "no active audio" });
        return false;
      }
      current.audio.play().then(() => sendResponse({ ok: true })).catch((error) => {
        sendResponse({ ok: false, error: String(error?.message || error) });
      });
      return true;
    }
    if (message.command === "stop") {
      const matches = !message.playbackId || current?.playbackId === String(message.playbackId);
      const wasActive = matches ? stopCurrent(message.notify !== false) : false;
      sendResponse({ ok: true, wasActive });
      return false;
    }
    return false;
  });
})();
