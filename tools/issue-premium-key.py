#!/usr/bin/env python3
"""Generate a 6-character Premium code for AI Neural Reader."""

from __future__ import annotations

import secrets

# Unambiguous A–Z / 2–9 (no 0/O/1/I — easy to type and dictate).
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6


def main() -> None:
    code = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))
    print("Premium code (6 letters/digits — give this to the buyer):")
    print(code)
    print()
    print("Append the same code to ~/.config/ai-tts-helper/premium-allowlist.txt:")
    print(code)
    print()
    print("Append to extension-2.0.0/config.js → premiumAllowlistCodes:")
    print(f'  "{code}",')


if __name__ == "__main__":
    main()
