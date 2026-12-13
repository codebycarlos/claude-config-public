#!/usr/bin/env python3
"""Check the plugin lint: a command hook, an undeclared name, a declared name and the baseline.

Run with: python3 ~/Code/claude-config/plugins/maintain-agent-config/scripts/tests/test-plugin-lint.py
"""

import importlib.util
import json
import sys
import tempfile
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "plugin_lint", Path(__file__).resolve().parent.parent / "plugin_lint.py")
lint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lint)

failed = 0


def check(label, got, want):
    global failed
    if got != want:
        failed += 1
        print(f"FAIL {label}: got {got!r}, want {want!r}")


def make(base, name, dependencies=(), hook=None, code=""):
    root = base / "plugins" / name
    (root / ".claude-plugin").mkdir(parents=True)
    (root / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": name, "dependencies": list(dependencies)}))
    if hook:
        (root / "hooks").mkdir()
        group = [{"hooks": [{"type": "command", "command": f'python3 "${{CLAUDE_PLUGIN_ROOT}}/hooks/{hook}"'}]}]
        (root / "hooks" / "hooks.json").write_text(json.dumps({"hooks": {"PreToolUse": group}}))
        (root / "hooks" / hook).write_text(code)


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    make(base, "alpha", hook="run.py", code='CALLS = "beta"\n')
    make(base, "beta")
    baseline = base / "baseline.json"
    baseline.write_text("[]")
    dirs = [base / "plugins"]

    failures, _ = lint.lint(dirs, baseline)
    check("command hook fails", any(f.startswith("classic-hook: alpha") for f in failures), True)
    check("undeclared name fails", any(f.startswith("name-in-code: alpha -> beta") for f in failures), True)

    allow = base / "allow.json"
    allow.write_text(json.dumps({"classic_hooks": [{"plugin": "alpha", "script": "run.py", "reason": "no mod event"}]}))
    failures, _ = lint.lint(dirs, baseline, allow)
    check("allowed hook passes", any(f.startswith("classic-hook") for f in failures), False)
    check("allow entry needs a reason", lint.load_allowed(base / "missing.json"), frozenset())

    (base / "plugins" / "alpha" / ".claude-plugin" / "plugin.json").write_text(
        json.dumps({"name": "alpha", "dependencies": ["beta@other"]}))
    failures, _ = lint.lint(dirs, baseline, allow)
    check("declared dependency passes", failures, [])

    (base / "plugins" / "alpha" / ".claude-plugin" / "plugin.json").write_text(
        json.dumps({"name": "alpha", "dependencies": ["ghost"]}))
    failures, _ = lint.lint(dirs, baseline, allow)
    check("missing dependency fails", any("ghost" in f for f in failures), True)

    (base / "plugins" / "alpha" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "alpha"}))
    lint.write_baseline(baseline, lint.collect(dirs, lint.load_allowed(allow))[1])
    failures, notices = lint.lint(dirs, baseline, allow)
    check("baselined violation passes", failures, [])
    (base / "plugins" / "alpha" / "hooks" / "run.py").write_text("")
    failures, notices = lint.lint(dirs, baseline, allow)
    check("a shrunk violation is a notice", len(notices), 1)

sys.exit(1 if failed else 0)
