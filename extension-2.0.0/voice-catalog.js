(() => {
  "use strict";

  /**
   * Canonical 14-voice registry (SSOT): 7 languages × Female/Male.
   * Each voiceId maps to its own packageId and single-speaker Piper model.
   * Never use multi-speaker model + speakerId as a final locked target.
   */
  const GENDER_LABELS = Object.freeze({
    uk: Object.freeze({ female: "Жіночий", male: "Чоловічий" }),
    ru: Object.freeze({ female: "Женский", male: "Мужской" }),
    en: Object.freeze({ female: "Female", male: "Male" }),
    es: Object.freeze({ female: "Femenino", male: "Masculino" }),
    de: Object.freeze({ female: "Weiblich", male: "Männlich" }),
    fr: Object.freeze({ female: "Féminin", male: "Masculin" }),
    pl: Object.freeze({ female: "Żeński", male: "Męski" })
  });

  const LEGACY_VOICE_IDS = Object.freeze({
    "ru-RU-SvetlanaNeural": "ru-RU-DariyaNeural",
    "en-US-AvaNeural": "en-US-JennyNeural",
    "en-US-AndrewNeural": "en-US-GuyNeural"
  });

  const PACKAGE_MANIFEST_VERSION = 1;
  const PACKAGE_DESCRIPTOR_FILENAME = "voice-package.json";
  const DOWNLOAD_BASE_URL = "voice-packages";

  function piper(modelId, approxMb, sha256, jsonSha256, license = "CC0/MIT") {
    return Object.freeze({
      modelId,
      status: "locked",
      approxMb,
      sha256,
      jsonSha256,
      license,
      numSpeakers: 1
    });
  }

  const ENTRIES = Object.freeze([
    Object.freeze({
      voiceId: "uk-UA-PolinaNeural",
      language: "uk",
      gender: "female",
      msNeuralRef: "uk-UA-PolinaNeural",
      packageId: "uk-female-hq",
      piper: piper(
        "uk_UA-tetiana-high",
        109,
        "1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c",
        "c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b"
      ),
      bootstrap: Object.freeze({
        modelId: "uk_UA-tetiana-high",
        modelPath: "neural/models/uk/uk_UA-tetiana-high.onnx",
        configPath: "neural/models/uk/uk_UA-tetiana-high.onnx.json",
        directText: false,
        interim: false
      }),
      phonemeMode: "espeak",
      espeakVoice: "uk"
    }),
    Object.freeze({
      voiceId: "uk-UA-OstapNeural",
      language: "uk",
      gender: "male",
      msNeuralRef: "uk-UA-OstapNeural",
      packageId: "uk-male-hq",
      piper: piper(
        "uk_UA-mykyta-high",
        109,
        "081d253cd246d7d4d698c6dd147b74cad498dafd213527887a3a490519138243",
        "b5db6b4efb02d4a0e8f128253fd64e82dfa72d1105e9060b0c6fd9610eec6a4f"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "uk"
    }),
    Object.freeze({
      voiceId: "ru-RU-DariyaNeural",
      language: "ru",
      gender: "female",
      msNeuralRef: "ru-RU-DariyaNeural",
      packageId: "ru-female-hq",
      piper: piper(
        "ru_RU-irina-medium",
        60,
        "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa",
        "c2ec28bb38e2b59e93b959b3e40348c1afebbd272f30fed5d41205d08e98a9d7"
      ),
      bootstrap: Object.freeze({
        modelId: "ru_RU-irina-medium",
        modelPath: "neural/models/ru/ru_RU-irina-medium.onnx",
        configPath: "neural/models/ru/ru_RU-irina-medium.onnx.json",
        directText: false,
        interim: false
      }),
      phonemeMode: "ru-g2p",
      espeakVoice: "ru"
    }),
    Object.freeze({
      voiceId: "ru-RU-DmitryNeural",
      language: "ru",
      gender: "male",
      msNeuralRef: "ru-RU-DmitryNeural",
      packageId: "ru-male-hq",
      piper: piper(
        "ru_RU-dmitri-medium",
        63,
        "f073356ebc4bd0f80c5af58df2953a5988bd5bdab1eb38635ce960b071fbefcb",
        "667ef3117bc642c2892dff7690d8bdc8ca4228aeaa783b2dc1416df632855e0d"
      ),
      bootstrap: null,
      phonemeMode: "ru-g2p",
      espeakVoice: "ru"
    }),
    Object.freeze({
      voiceId: "en-US-JennyNeural",
      language: "en",
      gender: "female",
      msNeuralRef: "en-US-JennyNeural",
      packageId: "en-female-hq",
      piper: piper(
        "en_US-lessac-high",
        109,
        "4cabf7c3a638017137f34a1516522032d4fe3f38228a843cc9b764ddcbcd9e09",
        "db42b97d9859f257bc1561b8ed980e7fb2398402050a74ddd6cbec931a92412f"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "en-us"
    }),
    Object.freeze({
      voiceId: "en-US-GuyNeural",
      language: "en",
      gender: "male",
      msNeuralRef: "en-US-GuyNeural",
      packageId: "en-male-hq",
      piper: piper(
        "en_US-ryan-high",
        109,
        "b3990d7606e183ec8dbfba70a4607074f162de1a0c412e0180d1ff60bb154eca",
        "c6d3b98f08315cb4bebf0d49d50fc4ff491b503c64b940cd3d5ca28543b48011"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "en-us"
    }),
    Object.freeze({
      voiceId: "es-ES-ElviraNeural",
      language: "es",
      gender: "female",
      msNeuralRef: "es-ES-ElviraNeural",
      packageId: "es-female-hq",
      piper: piper(
        "es_ES-mls_10246-low",
        28,
        "3f9d76d2778778942297aab052aa7b2e67248d3f43614c889ee82901a230e197",
        "a865944d7f6972af347263b0b8152466dabba3b78b8fe5a6985f7d3b19fd06a1"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "es"
    }),
    Object.freeze({
      voiceId: "es-ES-AlvaroNeural",
      language: "es",
      gender: "male",
      msNeuralRef: "es-ES-AlvaroNeural",
      packageId: "es-male-hq",
      piper: piper(
        "es_ES-davefx-medium",
        63,
        "6658b03b1a6c316ee4c265a9896abc1393353c2d9e1bca7d66c2c442e222a917",
        "0e0dda87c732f6f38771ff274a6380d9252f327dca77aa2963d5fbdf9ec54842"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "es"
    }),
    Object.freeze({
      voiceId: "de-DE-KatjaNeural",
      language: "de",
      gender: "female",
      msNeuralRef: "de-DE-KatjaNeural",
      packageId: "de-female-hq",
      piper: piper(
        "de_DE-kerstin-low",
        28,
        "d352a7641892cebf2903859af94e9ba81a141110215fe3943bcda7f7da401b7a",
        "56e708556b7b9b7a53c4f8957e021421e69f11a600962bba554cffbe72cf2d47"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "de"
    }),
    Object.freeze({
      voiceId: "de-DE-ConradNeural",
      language: "de",
      gender: "male",
      msNeuralRef: "de-DE-ConradNeural",
      packageId: "de-male-hq",
      piper: piper(
        "de_DE-thorsten-high",
        109,
        "9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1",
        "6de734444e4c3f9e33b7ebe2746dbc19b71e85f613e79c65acf623200b99a76a"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "de"
    }),
    Object.freeze({
      voiceId: "fr-FR-DeniseNeural",
      language: "fr",
      gender: "female",
      msNeuralRef: "fr-FR-DeniseNeural",
      packageId: "fr-female-hq",
      piper: piper(
        "fr_FR-siwis-medium",
        63,
        "641d1ab097da2b81128c076810edb052b385decc8be3381814802a64a73baf99",
        "39479916c2db192b5ac9764daddd0c744d83e023ad890c6976c0633ae4df8959"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "fr"
    }),
    Object.freeze({
      voiceId: "fr-FR-HenriNeural",
      language: "fr",
      gender: "male",
      msNeuralRef: "fr-FR-HenriNeural",
      packageId: "fr-male-hq",
      piper: piper(
        "fr_FR-tom-medium",
        63,
        "bf65074ccdeeeeaa832e75edb1c0a513c01c9a972bdf085ff8a6e71ea234fd41",
        "2f7f885ad5a0aad802e3cc24e4f57239febdcb142b4876de5d238094674361cc"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "fr"
    }),
    Object.freeze({
      voiceId: "pl-PL-ZofiaNeural",
      language: "pl",
      gender: "female",
      msNeuralRef: "pl-PL-ZofiaNeural",
      packageId: "pl-female-hq",
      piper: piper(
        "pl_PL-gosia-medium",
        63,
        "38f66464240ed74f186e6b7dc13c6e3b22e023426299f25c2b3cc9dfa9373fbc",
        "1aefb31a9d53ffe44a8163ff73ec833acb7a6253848f6bb0403d8a66f9c7510d"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "pl"
    }),
    Object.freeze({
      voiceId: "pl-PL-MarekNeural",
      language: "pl",
      gender: "male",
      msNeuralRef: "pl-PL-MarekNeural",
      packageId: "pl-male-hq",
      piper: piper(
        "pl_PL-darkman-medium",
        63,
        "db505438a5364e8e2e0242c4324130a873ed660dfbe8d9689cef428ffb1b645f",
        "70f999f11fa8ad13d3ef779041ee93c9f38be5abdbacdfad42449712fe91c81b"
      ),
      bootstrap: null,
      phonemeMode: "espeak",
      espeakVoice: "pl"
    })
  ]);

  const BY_VOICE_ID = Object.freeze(Object.fromEntries(ENTRIES.map((entry) => [entry.voiceId, entry])));
  const BY_PACKAGE_ID = Object.freeze(Object.fromEntries(ENTRIES.map((entry) => [entry.packageId, entry])));
  const BY_LANGUAGE = Object.freeze(
    ENTRIES.reduce((groups, entry) => {
      if (!groups[entry.language]) groups[entry.language] = [];
      groups[entry.language].push(entry);
      return groups;
    }, {})
  );

  const DEFAULT_VOICE_BY_LANGUAGE = Object.freeze(
    Object.fromEntries(Object.entries(BY_LANGUAGE).map(([language, voices]) => [
      language,
      voices.find((voice) => voice.gender === "female")?.voiceId || voices[0].voiceId
    ]))
  );

  function uiLabel(entry) {
    return GENDER_LABELS[entry.language]?.[entry.gender] || entry.gender;
  }

  function voicesForLanguage(language) {
    return (BY_LANGUAGE[language] || []).map((entry) => Object.freeze({
      value: entry.voiceId,
      label: uiLabel(entry),
      gender: entry.gender,
      packageId: entry.packageId,
      approxMb: entry.piper.approxMb
    }));
  }

  function normalizeVoiceId(voiceId, language = "uk") {
    const migrated = LEGACY_VOICE_IDS[voiceId] || voiceId;
    if (BY_VOICE_ID[migrated]) return migrated;
    return DEFAULT_VOICE_BY_LANGUAGE[language] || DEFAULT_VOICE_BY_LANGUAGE.uk;
  }

  function entryForVoice(voiceId) {
    return BY_VOICE_ID[normalizeVoiceId(voiceId)] || null;
  }

  function manifestUrl(packageId) {
    return `${DOWNLOAD_BASE_URL}/${packageId}/${PACKAGE_DESCRIPTOR_FILENAME}`;
  }

  function packageManifestEntry(entry) {
    return Object.freeze({
      packageId: entry.packageId,
      voiceId: entry.voiceId,
      language: entry.language,
      gender: entry.gender,
      msNeuralRef: entry.msNeuralRef,
      piperModelId: entry.piper.modelId,
      piperStatus: entry.piper.status,
      approxMb: entry.piper.approxMb,
      sha256: entry.piper.sha256,
      jsonSha256: entry.piper.jsonSha256,
      numSpeakers: entry.piper.numSpeakers,
      manifestVersion: PACKAGE_MANIFEST_VERSION,
      downloadUrl: manifestUrl(entry.packageId)
    });
  }

  function bundledDescriptor(voiceId) {
    const entry = entryForVoice(voiceId);
    if (!entry?.bootstrap) return null;
    const source = entry.bootstrap;
    return Object.freeze({
      voiceId: entry.voiceId,
      language: entry.language,
      packageId: entry.packageId,
      voiceIdInternal: source.modelId,
      modelPath: source.modelPath,
      configPath: source.configPath,
      speakerId: null,
      directText: Boolean(source.directText),
      phonemeMode: entry.phonemeMode,
      interim: Boolean(source.interim),
      source: "bootstrap"
    });
  }

  function hasBundledPiper(voiceId) {
    return Boolean(bundledDescriptor(voiceId));
  }

  function languagesWithBundledPiper() {
    const languages = new Set();
    for (const entry of ENTRIES) {
      if (bundledDescriptor(entry.voiceId)) languages.add(entry.language);
    }
    return [...languages];
  }

  /** @deprecated Prefer entry.piper — kept for transitional callers */
  function piperTargetCompat(entry) {
    return Object.freeze({
      modelId: entry.piper.modelId,
      status: entry.piper.status,
      approxMb: entry.piper.approxMb
    });
  }

  globalThis.AI_NTTS_VOICE_CATALOG = Object.freeze({
    ENTRIES,
    BY_VOICE_ID,
    BY_PACKAGE_ID,
    BY_LANGUAGE,
    GENDER_LABELS,
    LEGACY_VOICE_IDS,
    DEFAULT_VOICE_BY_LANGUAGE,
    PACKAGE_MANIFEST_VERSION,
    DOWNLOAD_BASE_URL,
    uiLabel,
    voicesForLanguage,
    normalizeVoiceId,
    entryForVoice,
    bundledDescriptor,
    hasBundledPiper,
    languagesWithBundledPiper,
    manifestUrl,
    packageManifestEntry,
    piperTargetCompat,
    allPackageManifests: () => ENTRIES.map(packageManifestEntry)
  });
})();
