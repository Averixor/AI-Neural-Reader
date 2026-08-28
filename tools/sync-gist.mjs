#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const helperDir = join(root, "helper-service-1.1.0");
const gistId = "e5b5ce0cd67d6480cd79d481f0f6de4d";

const files = [
  "README.md", "MANIFEST.sha256", "THIRD-PARTY-NOTICES.md", "config.example.json",
  "install-helper.sh", "install-helper.ps1", "install-helper-macos.sh",
  "install.sh", "install.ps1", "install-macos.sh",
  "uninstall.sh", "uninstall.ps1", "uninstall-macos.sh",
  "requirements-edge.txt", "requirements-piper.txt", "server.py"
];

execFileSync("sha256sum", ["-c", "MANIFEST.sha256"], { cwd: helperDir, stdio: "inherit" });

const payload = { files: {} };
for (const name of files) {
  payload.files[name] = { content: readFileSync(join(helperDir, name), "utf8") };
}

execFileSync("gh", ["api", `gists/${gistId}`, "-X", "PATCH", "--input", "-"], {
  input: JSON.stringify(payload),
  stdio: ["pipe", "inherit", "inherit"]
});

console.log(`Synced helper Gist https://gist.github.com/Averixor/${gistId}`);
