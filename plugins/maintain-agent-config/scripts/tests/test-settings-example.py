#!/usr/bin/env python3
"""The public settings example carries only generic content: no personal env name, no plugin of another source, no app hook."""

import importlib.util
import json
import os
import sys
import tempfile
from pathlib import Path

scripts = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(scripts))
spec = importlib.util.spec_from_file_location("settings_example", scripts / "settings_example.py")
example = importlib.util.module_from_spec(spec)
spec.loader.exec_module(example)

failed = 0


def check(label, got, want):
    global failed
    if got != want:
        failed += 1
        print(f"FAIL {label}: got {got!r}, want {want!r}")


own = example.OWN_MARKETPLACE
settings = {
    "env": {
        "CLAUDE_CODE_SUBAGENT_LIMIT": "5",
        "BASH_MAX_OUTPUT_LENGTH": "15000",
        "BASTION_USER": "someone",
        "WRITING_VOICE_DIR": "/home/someone/voice",
    },
    "enabledPlugins": {
        f"a@{own}": True,
        "swift-lsp@claude-plugins-official": True,
        "b@builtin": True,
        "c@private-market": True,
    },
    "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "sh /h/SomeApp/outside/notify.sh"}]}]},
}

with tempfile.TemporaryDirectory() as tmp:
    markers = Path(tmp) / "app-hook-markers.json"
    markers.write_text(json.dumps({"markers": ["SomeApp/outside/"]}))
    os.environ["APP_HOOK_MARKERS_FILE"] = str(markers)
    shown = example.public_example(settings)
    check("a personal env name is dropped", sorted(shown["env"]), ["BASH_MAX_OUTPUT_LENGTH", "CLAUDE_CODE_SUBAGENT_LIMIT"])
    check("only own and built-in plugins stay", sorted(shown["enabledPlugins"]), [f"a@{own}", "b@builtin"])
    check("an app hook is dropped", shown["hooks"], {})

    os.environ["APP_HOOK_MARKERS_FILE"] = str(Path(tmp) / "missing.json")
    check("no marker file means no hook is an app's", example.app_installed(settings["hooks"]["Stop"][0]), False)

print("FAIL" if failed else "ok")
sys.exit(1 if failed else 0)
