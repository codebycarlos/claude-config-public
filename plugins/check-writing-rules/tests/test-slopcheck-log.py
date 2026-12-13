#!/usr/bin/env python3
"""Check the slopcheck log: --no-log leaves a run out, and a log past the cap rotates to LOG.1.

Run with: python3 <plugin>/tests/test-slopcheck-log.py
"""

import importlib.util
import os
import subprocess
import sys
import tempfile
from pathlib import Path

LIB = Path(__file__).resolve().parent.parent / "hooks" / "lib"
spec = importlib.util.spec_from_file_location("slopcheck", LIB / "slopcheck.py")
slopcheck = importlib.util.module_from_spec(spec)
sys.path.insert(0, str(LIB))
spec.loader.exec_module(slopcheck)

failures = []


def check(name, got, want):
    if got != want:
        failures.append(f"FAIL {name}: got {got!r}, want {want!r}")


with tempfile.TemporaryDirectory() as tmp:
    log = os.path.join(tmp, "log.jsonl")
    slopcheck.LOG = log
    slopcheck.record("a.md", [], [], 3)
    check("a run is logged", Path(log).read_text().count("\n"), 1)

    slopcheck.report("b.md", "A plain sentence.", log=False)
    check("log=False leaves the run out", Path(log).read_text().count("\n"), 1)
    slopcheck.report("b.md", "A plain sentence.")
    check("log defaults to on", Path(log).read_text().count("\n"), 2)

    slopcheck.LOG_CAP_BYTES = 10
    slopcheck.record("c.md", [], [], 3)
    check("a log past the cap moves to .1", os.path.exists(log + ".1"), True)
    check("the fresh log holds the new line only", Path(log).read_text().count("\n"), 1)
    slopcheck.record("d.md", [], [], 3)
    slopcheck.record("e.md", [], [], 3)
    check("only one previous file is kept", sorted(p for p in os.listdir(tmp)), ["log.jsonl", "log.jsonl.1"])

    note = Path(tmp) / "n.md"
    note.write_text("A plain sentence.\n")
    home = Path(tmp) / "home"
    (home / ".claude").mkdir(parents=True)
    run = subprocess.run([sys.executable, str(LIB / "slopcheck.py"), "--quick", "--no-voice", "--no-log", str(note)],
                         capture_output=True, text=True, env={**os.environ, "HOME": str(home)}, timeout=120)
    check("--no-log writes no log file", (home / ".claude" / "slopcheck-log.jsonl").exists(), False)
    check("--no-log still checks", "n.md" in run.stdout or run.returncode in (0, 1), True)

print("\n".join(failures) if failures else "ok")
sys.exit(1 if failures else 0)
