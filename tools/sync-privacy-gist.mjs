#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const gistId = "d717a1c12697f0506eed31c7f14edc66";
const policyPath = join(root, "PRIVACY-POLICY.md");

const payload = {
  files: {
    "PRIVACY-POLICY.md": {
      content: readFileSync(policyPath, "utf8")
    }
  }
};

execFileSync("gh", ["api", `gists/${gistId}`, "-X", "PATCH", "--input", "-"], {
  input: JSON.stringify(payload),
  stdio: ["pipe", "inherit", "inherit"]
});

console.log(`Synced privacy Gist https://gist.github.com/Averixor/${gistId}`);
