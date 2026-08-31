(() => {
  "use strict";
  if (typeof globalThis.AI_NTTS_G2P_CORE?.create !== "function") {
    throw new Error("g2p-core.js must load before de-g2p.js");
  }
  if (!globalThis.AI_NTTS_DE_G2P_DATA) {
    throw new Error("de-g2p-data.js must load before de-g2p.js");
  }
  globalThis.AI_NTTS_DE_G2P = globalThis.AI_NTTS_G2P_CORE.create(globalThis.AI_NTTS_DE_G2P_DATA, { locale: "de-DE" });
})();
