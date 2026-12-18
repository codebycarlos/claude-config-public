#!/usr/bin/env python3
"""SessionStart hook: puts WRITING.md in the session's context.

Prints one JSON object with the guide as additionalContext. Any error prints
nothing and exits 0, so a hook never blocks a session.
"""

import json
import os
import sys
from pathlib import Path

TOKEN = "${CLAUDE_PLUGIN_ROOT}"


def guide_text(root):
    return (root / "WRITING.md").read_text(encoding="utf-8").replace(TOKEN, str(root))


def main():
    try:
        sys.stdin.read()
    except Exception:
        pass
    try:
        root = Path(os.environ.get("CLAUDE_PLUGIN_ROOT") or Path(__file__).resolve().parent.parent)
        text = guide_text(root)
    except Exception:
        return
    if not text.strip():
        return
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": text}}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
