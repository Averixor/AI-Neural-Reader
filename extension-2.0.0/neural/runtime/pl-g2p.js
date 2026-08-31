(() => {
  "use strict";
  if (typeof globalThis.AI_NTTS_G2P_CORE?.create !== "function") {
    throw new Error("g2p-core.js must load before pl-g2p.js");
  }
  if (!globalThis.AI_NTTS_PL_G2P_DATA) {
    throw new Error("pl-g2p-data.js must load before pl-g2p.js");
  }
  globalThis.AI_NTTS_PL_G2P = globalThis.AI_NTTS_G2P_CORE.create(globalThis.AI_NTTS_PL_G2P_DATA, { locale: "pl-PL" });
})();
