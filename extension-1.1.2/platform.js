(() => {
  "use strict";

  const LABELS = Object.freeze({
    linux: "Linux",
    windows: "Windows",
    macos: "macOS",
    chromeos: "ChromeOS",
    android: "Android",
    other: "невідома ОС"
  });

  function normalizePlatform(os) {
    const value = String(os || "").toLowerCase();
    if (value === "win") return "windows";
    if (value === "mac") return "macos";
    if (value === "cros") return "chromeos";
    if (value === "linux" || value === "openbsd") return "linux";
    if (value === "android") return "android";
    return "other";
  }

  function detectFromUserAgent() {
    const ua = String(navigator.userAgent || "");
    if (/CrOS/i.test(ua)) return "chromeos";
    if (/Windows/i.test(ua)) return "windows";
    if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
    if (/Android/i.test(ua)) return "android";
    if (/Linux/i.test(ua)) return "linux";
    return "other";
  }

  function detectHostPlatform() {
    if (typeof chrome !== "undefined" && typeof chrome.runtime?.getPlatformInfo === "function") {
      return new Promise((resolve) => {
        try {
          chrome.runtime.getPlatformInfo((info) => resolve(normalizePlatform(info?.os)));
        } catch (_error) {
          resolve(detectFromUserAgent());
        }
      });
    }
    return Promise.resolve(detectFromUserAgent());
  }

  function platformGuide(platform) {
    const guides = globalThis.AI_NTTS_PLATFORM_GUIDES || {};
    if (guides[platform]) return guides[platform];
    return guides.other || guides.linux;
  }

  globalThis.AI_NTTS_PLATFORM = Object.freeze({
    normalize: normalizePlatform,
    detect: detectHostPlatform,
    label(platform) {
      return LABELS[platform] || LABELS.other;
    },
    guide(platform) {
      return platformGuide(platform);
    },
    async currentGuide() {
      const platform = await detectHostPlatform();
      return { platform, guide: platformGuide(platform) };
    }
  });
})();
