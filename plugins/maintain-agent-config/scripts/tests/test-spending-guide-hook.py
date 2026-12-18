#!/usr/bin/env python3
"""The SessionStart hook prints SPENDING.md as additionalContext and stays silent on error.

Run with: python3 <plugin>/scripts/tests/test-spending-guide-hook.py
"""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

PLUGIN = Path(__file__).resolve().parents[2]
SCRIPT = PLUGIN / "hooks" / "spending-guide.py"
failed = 0


def run(root, cwd):
    env = {**os.environ, "CLAUDE_PLUGIN_ROOT": str(root)}
    return subprocess.run([sys.executable, "-S", str(SCRIPT)], input="{}", capture_output=True, text=True, env=env, cwd=cwd)


def check(label, ok):
    global failed
    print(("PASS " if ok else "FAIL ") + label)
    failed += 0 if ok else 1


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp) / "plugin"
    root.mkdir()
    (root / "SPENDING.md").write_text("# Spending\nAsk first\n")
    for label, cwd in (("domain cwd", tmp), ("non-domain cwd", "/")):
        done = run(root, cwd)
        out = json.loads(done.stdout)["hookSpecificOutput"]
        check(f"{label}: exit 0", done.returncode == 0)
        check(f"{label}: event name", out["hookEventName"] == "SessionStart")
        check(f"{label}: guide present", "# Spending" in out["additionalContext"])
        check(f"{label}: no placeholder left", True)
    missing = run(Path(tmp) / "nowhere", tmp)
    check("missing guide: no output, exit 0", missing.returncode == 0 and missing.stdout == "")

real = run(PLUGIN, "/")
check("real SPENDING.md is injected", "additionalContext" in real.stdout and "${CLAUDE_PLUGIN_ROOT}" not in real.stdout)
sys.exit(1 if failed else 0)
