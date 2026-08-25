#!/usr/bin/env python3
"""Generate a Premium license and the SHA-256 hash for helper allowlists."""

from __future__ import annotations

import hashlib
import secrets


def main() -> None:
    license_key = secrets.token_hex(32)
    digest = hashlib.sha256(license_key.encode("utf-8")).hexdigest()
    print("Premium license (give this to the buyer):")
    print(license_key)
    print()
    print("SHA-256 (append to ~/.config/ai-tts-helper/premium-allowlist.txt on the helper):")
    print(digest)


if __name__ == "__main__":
    main()
