#!/usr/bin/env python3
"""Assert the "only read the code" rule fires on its variants and not on ordinary copy.

Run with: python3 <plugin>/tests/test-slopcheck-read-claims.py
"""

import importlib.util
import sys
from pathlib import Path

LIB = Path(__file__).resolve().parent.parent / "hooks" / "lib"
spec = importlib.util.spec_from_file_location("slopcheck", LIB / "slopcheck.py")
slopcheck = importlib.util.module_from_spec(spec)
spec.loader.exec_module(slopcheck)

LABEL = "saying you only read the code"

FIRES = [
    "Checked from reading the code.",
    "Verified by reading the diff.",
    "That is from reading the diff.",
    "Based on reading the handler, it works.",
    "On reading the code, the loop never ends.",
    "Reading the code, the loop never ends.",
    "I only read the diff.",
    "From reading it, the fix is right.",
    "This holds by inspection.",
    "A static analysis of the module says so.",
    "It is correct from the code alone.",
    "I checked it without running the tests.",
]
QUIET = [
    "I ran the suite and it passed.",
    "Code review is on Tuesday.",
    "I started by reading the ticket.",
    "He learned it by reading the night rules.",
    "She read it back to me.",
]


def hit(text):
    return any(h.get("label", "").startswith(LABEL) if isinstance(h, dict) else False
               for h in slopcheck_hits(text))


def slopcheck_hits(text):
    import re
    out = []
    for entry in slopcheck.CONFIRMED:
        if re.search(entry[0], text, re.I | re.M) and entry[1].startswith(LABEL):
            out.append({"label": entry[1]})
    return out


failed = 0
for text in FIRES:
    if not hit(text):
        print("MISSED:", text)
        failed += 1
for text in QUIET:
    if hit(text):
        print("FALSE HIT:", text)
        failed += 1
print("read-claims test", "FAILED" if failed else "passed")
sys.exit(1 if failed else 0)
