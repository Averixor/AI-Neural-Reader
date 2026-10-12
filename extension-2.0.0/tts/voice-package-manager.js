(() => {
  "use strict";

  const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
  if (!catalog) throw new Error("AI_NTTS_VOICE_CATALOG must load before voice-package-manager.js");

  const META_KEY = "voicePackageMeta";
  const DB_NAME = "ai-ntts-voice-packages";
  const DB_STORE = "packages";
  const DB_VERSION = 1;

  const downloadPromises = new Map();
  const downloadControllers = new Map();
  let metaWriteQueue = Promise.resolve();
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: "packageId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
    });
    return dbPromise;
  }

  async function idbGet(packageId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(packageId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error("IndexedDB get failed"));
    });
  }

  async function idbPut(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB put failed"));
    });
  }

  async function idbDelete(packageId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(packageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
  }

  async function readMeta() {
    await metaWriteQueue.catch(() => undefined);
    const stored = await chrome.storage.local.get({ [META_KEY]: {} });
    return stored[META_KEY] && typeof stored[META_KEY] === "object" ? stored[META_KEY] : {};
  }

  function writeMeta(packageId, patch) {
    const run = metaWriteQueue.catch(() => undefined).then(async () => {
      const stored = await chrome.storage.local.get({ [META_KEY]: {} });
      const meta = stored[META_KEY] && typeof stored[META_KEY] === "object"
        ? { ...stored[META_KEY] }
        : {};
      meta[packageId] = { ...(meta[packageId] || {}), ...patch, updatedAt: Date.now() };
      await chrome.storage.local.set({ [META_KEY]: meta });
      return meta[packageId];
    });
    metaWriteQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function sha256Hex(buffer) {
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function loadManifest(packageId) {
    const url = chrome.runtime.getURL(catalog.manifestUrl(packageId));
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error(`Package manifest missing: ${packageId}`);
    return response.json();
  }

  async function fetchVerified(file, signal) {
    const response = await fetch(file.url, { cache: "no-store", signal });
    if (!response.ok) throw new Error(`Download failed HTTP ${response.status}: ${file.path}`);
    const buffer = await response.arrayBuffer();
    const hash = await sha256Hex(buffer);
    if (hash !== String(file.sha256).toLowerCase()) {
      throw new Error(`SHA-256 mismatch for ${file.path}`);
    }
    return buffer;
  }

  function bufferByteLength(buffer) {
    if (!buffer) return 0;
    if (typeof buffer.byteLength === "number") return buffer.byteLength;
    if (typeof buffer.size === "number") return buffer.size;
    if (typeof buffer.length === "number") return buffer.length;
    return 0;
  }

  function hasValidBuffers(record) {
    if (!record) return false;
    return bufferByteLength(record.modelBuffer) > 0 && bufferByteLength(record.configBuffer) > 0;
  }

  async function healStaleReadyMeta(entry, meta, cached) {
    if (cached || entry.bootstrap) return;
    if (meta[entry.packageId]?.state !== "ready") return;
    await writeMeta(entry.packageId, {
      state: "download",
      progress: 0,
      error: "",
      voiceId: entry.voiceId
    });
  }

  async function cancelDownload(voiceId) {
    const entry = catalog.entryForVoice(voiceId);
    if (!entry) return { ok: false, state: "error", error: "unknown voice" };
    const controller = downloadControllers.get(entry.packageId);
    if (controller) controller.abort();
    downloadPromises.delete(entry.packageId);
    downloadControllers.delete(entry.packageId);
    await writeMeta(entry.packageId, {
      state: "download",
      progress: 0,
      error: "",
      voiceId: entry.voiceId
    });
    return {
      ok: true,
      voiceId: entry.voiceId,
      packageId: entry.packageId,
      state: "download",
      cancelled: true,
      error: ""
    };
  }

  function entryState(entry, meta = {}, cached = false) {
    const packageMeta = meta[entry.packageId] || {};
    if (packageMeta.state === "downloading") {
      return {
        voiceId: entry.voiceId,
        packageId: entry.packageId,
        state: "downloading",
        approxMb: entry.piper.approxMb,
        progress: packageMeta.progress || 0,
        error: ""
      };
    }
    if (packageMeta.state === "error") {
      return {
        voiceId: entry.voiceId,
        packageId: entry.packageId,
        state: "error",
        approxMb: entry.piper.approxMb,
        error: packageMeta.error || "download failed"
      };
    }
    if (cached) {
      return {
        voiceId: entry.voiceId,
        packageId: entry.packageId,
        state: "ready",
        approxMb: entry.piper.approxMb,
        error: ""
      };
    }
    if (entry.bootstrap) {
      return {
        voiceId: entry.voiceId,
        packageId: entry.packageId,
        state: "ready",
        approxMb: entry.piper.approxMb,
        source: "bootstrap",
        error: ""
      };
    }
    return {
      voiceId: entry.voiceId,
      packageId: entry.packageId,
      state: "download",
      approxMb: entry.piper.approxMb,
      error: "",
      staleMeta: packageMeta.state === "ready"
    };
  }

  async function status(voiceId) {
    const entry = catalog.entryForVoice(voiceId);
    if (!entry) {
      return { voiceId, state: "error", error: "unknown voice", approxMb: null };
    }
    const meta = await readMeta();
    const cachedRecord = await idbGet(entry.packageId);
    const cached = hasValidBuffers(cachedRecord);
    if (cachedRecord && !cached) {
      idbDelete(entry.packageId).catch(() => undefined);
    }
    await healStaleReadyMeta(entry, meta, cached);
    const freshMeta = cached || entry.bootstrap ? meta : await readMeta();
    return entryState(entry, freshMeta, cached);
  }

  async function summary() {
    const meta = await readMeta();
    const byVoiceId = {};
    for (const entry of catalog.ENTRIES) {
      const cachedRecord = await idbGet(entry.packageId);
      const cached = hasValidBuffers(cachedRecord);
      if (cachedRecord && !cached) {
        idbDelete(entry.packageId).catch(() => undefined);
      }
      await healStaleReadyMeta(entry, meta, cached);
      byVoiceId[entry.voiceId] = entryState(entry, meta, cached);
      if (!cached && !entry.bootstrap && meta[entry.packageId]?.state === "ready") {
        byVoiceId[entry.voiceId] = entryState(
          entry,
          { ...meta, [entry.packageId]: { ...(meta[entry.packageId] || {}), state: "download" } },
          false
        );
      }
    }
    return { ok: true, byVoiceId };
  }

  async function ensureReady(voiceId, { force = false } = {}) {
    const entry = catalog.entryForVoice(voiceId);
    if (!entry) return { ok: false, state: "error", error: "unknown voice" };

    const language = entry.language;
    if (language && !AI_NTTS_SHARED.isFreeLanguage(language)) {
      const premiumActive = await AI_NTTS_PREMIUM.isActive();
      if (!premiumActive) {
        return {
          ok: false,
          state: "error",
          error: AI_NTTS_SHARED.premiumRequiredMessage(language),
          errorCode: "premium_required"
        };
      }
    }

    if (!force) {
      const current = await status(entry.voiceId);
      if (current.state === "ready") {
        if (current.source === "bootstrap" || entry.bootstrap) {
          return { ok: true, ...current };
        }
        const cachedRecord = await idbGet(entry.packageId);
        if (hasValidBuffers(cachedRecord)) {
          return { ok: true, ...current };
        }
        await healStaleReadyMeta(entry, await readMeta(), false);
      }
    }

    if (downloadPromises.has(entry.packageId)) {
      return downloadPromises.get(entry.packageId);
    }

    const promise = (async () => {
      const controller = new AbortController();
      downloadControllers.set(entry.packageId, controller);
      await writeMeta(entry.packageId, { state: "downloading", progress: 0, error: "", voiceId: entry.voiceId });
      try {
        const manifest = await loadManifest(entry.packageId);
        if (manifest.piperModelId !== entry.piper.modelId) {
          throw new Error(`Manifest model mismatch for ${entry.packageId}`);
        }
        if (Number(manifest.numSpeakers) !== 1) {
          throw new Error(`Package ${entry.packageId} is not single-speaker`);
        }
        const files = {};
        const fileList = manifest.files || [];
        let done = 0;
        for (const file of fileList) {
          files[file.path] = await fetchVerified(file, controller.signal);
          done += 1;
          await writeMeta(entry.packageId, {
            state: "downloading",
            progress: fileList.length ? Math.round((done / fileList.length) * 100) : 100,
            voiceId: entry.voiceId
          });
        }
        const modelName = `${entry.piper.modelId}.onnx`;
        const configName = `${entry.piper.modelId}.onnx.json`;
        if (!files[modelName] || !files[configName]) {
          throw new Error(`Package ${entry.packageId} missing model files`);
        }
        await idbPut({
          packageId: entry.packageId,
          voiceId: entry.voiceId,
          modelId: entry.piper.modelId,
          modelBuffer: files[modelName],
          configBuffer: files[configName],
          sha256: entry.piper.sha256,
          jsonSha256: entry.piper.jsonSha256,
          // Files were fetchVerified against manifest digests — do not re-hash ~100MB on Listen.
          integrityVerified: true,
          integrityModelId: entry.piper.modelId,
          integrityPackageId: entry.packageId,
          integrityVerifiedAt: Date.now(),
          cachedAt: Date.now()
        });
        await writeMeta(entry.packageId, {
          state: "ready",
          progress: 100,
          error: "",
          voiceId: entry.voiceId,
          modelId: entry.piper.modelId
        });
        return {
          ok: true,
          voiceId: entry.voiceId,
          packageId: entry.packageId,
          state: "ready",
          approxMb: entry.piper.approxMb,
          error: ""
        };
      } catch (error) {
        if (error?.name === "AbortError") {
          await writeMeta(entry.packageId, {
            state: "download",
            progress: 0,
            error: "",
            voiceId: entry.voiceId
          });
          return {
            ok: false,
            voiceId: entry.voiceId,
            packageId: entry.packageId,
            state: "download",
            cancelled: true,
            approxMb: entry.piper.approxMb,
            error: "cancelled"
          };
        }
        const message = String(error?.message || error);
        await writeMeta(entry.packageId, { state: "error", error: message, voiceId: entry.voiceId });
        return {
          ok: false,
          voiceId: entry.voiceId,
          packageId: entry.packageId,
          state: "error",
          approxMb: entry.piper.approxMb,
          error: message
        };
      } finally {
        downloadPromises.delete(entry.packageId);
        downloadControllers.delete(entry.packageId);
      }
    })();

    downloadPromises.set(entry.packageId, promise);
    return promise;
  }

  function cacheAttestedByDownload(entry, cached) {
    if (!hasValidBuffers(cached)) return false;
    if (cached.modelId !== entry.piper.modelId || cached.packageId !== entry.packageId) return false;
    if (cached.integrityVerified === true
      && cached.integrityModelId === entry.piper.modelId
      && cached.integrityPackageId === entry.packageId) {
      return true;
    }
    // Legacy rows written after fetchVerified store catalog digests without the flag.
    return String(cached.sha256 || "").toLowerCase() === String(entry.piper.sha256 || "").toLowerCase()
      && String(cached.jsonSha256 || "").toLowerCase() === String(entry.piper.jsonSha256 || "").toLowerCase()
      && Boolean(entry.piper.sha256 && entry.piper.jsonSha256);
  }

  async function buffersMatchCatalog(entry, cached) {
    if (!hasValidBuffers(cached)) return false;
    if (cached.modelId && cached.modelId !== entry.piper.modelId) return false;
    if (cached.packageId && cached.packageId !== entry.packageId) return false;
    if (cacheAttestedByDownload(entry, cached)) return true;
    try {
      const modelHash = await sha256Hex(cached.modelBuffer);
      const jsonHash = await sha256Hex(cached.configBuffer);
      return modelHash === String(entry.piper.sha256 || "").toLowerCase()
        && jsonHash === String(entry.piper.jsonSha256 || "").toLowerCase();
    } catch (_error) {
      return false;
    }
  }

  async function resolveModel(voiceId) {
    const entry = catalog.entryForVoice(voiceId);
    if (!entry) return null;

    const cached = await idbGet(entry.packageId);
    if (hasValidBuffers(cached)) {
      const intact = await buffersMatchCatalog(entry, cached);
      if (intact) {
        return Object.freeze({
          voiceId: entry.voiceId,
          language: entry.language,
          packageId: entry.packageId,
          modelId: entry.piper.modelId,
          modelBuffer: cached.modelBuffer,
          configBuffer: cached.configBuffer,
          speakerId: null,
          phonemeMode: entry.phonemeMode,
          directText: false,
          source: "cache"
        });
      }
      idbDelete(entry.packageId).catch(() => undefined);
      await writeMeta(entry.packageId, {
        state: "download",
        progress: 0,
        error: "",
        voiceId: entry.voiceId
      });
    } else if (cached) {
      idbDelete(entry.packageId).catch(() => undefined);
      await healStaleReadyMeta(entry, await readMeta(), false);
    }

    const bundled = catalog.bundledDescriptor(entry.voiceId);
    if (bundled) {
      return Object.freeze({
        ...bundled,
        modelId: bundled.voiceIdInternal,
        modelBuffer: null,
        configBuffer: null,
        phonemeMode: entry.phonemeMode
      });
    }
    return null;
  }

  async function clearPackage(packageId) {
    await idbDelete(packageId);
    await writeMeta(packageId, { state: "download", progress: 0, error: "" });
  }

  globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER = Object.freeze({
    META_KEY,
    status,
    summary,
    ensureReady,
    cancelDownload,
    resolveModel,
    loadManifest,
    clearPackage,
    readMeta
  });
})();
