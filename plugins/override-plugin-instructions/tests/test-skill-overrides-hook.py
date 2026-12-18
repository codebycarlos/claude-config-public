#!/usr/bin/env python3
"""The PostToolUse hook adds plugin and project overrides to a loaded skill, honours domains and stays silent on error.

Run with: python3 <plugin>/tests/test-skill-overrides-hook.py
"""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "hooks" / "skill-overrides.py"
failed = 0


def check(label, ok):
    global failed
    print(("PASS " if ok else "FAIL ") + label)
    failed += 0 if ok else 1


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def run(config, project, skill, tool="Skill"):
    env = {**os.environ, "CLAUDE_CONFIG_DIR": str(config), "CLAUDE_PROJECT_DIR": str(project)}
    stdin = json.dumps({"tool_name": tool, "tool_input": {"skill": skill}, "cwd": str(project)})
    done = subprocess.run([sys.executable, "-S", str(SCRIPT)], input=stdin, capture_output=True, text=True, env=env, cwd=str(project))
    text = json.loads(done.stdout)["hookSpecificOutput"]["additionalContext"] if done.stdout else ""
    return done.returncode, text


def setup(tmp, domain_folders=None):
    config, team, off = tmp / "config", tmp / "cache" / "team", tmp / "cache" / "off"
    project = tmp / "work" / "proj"
    project.mkdir(parents=True)
    plugins = {"team@m": [{"installPath": str(team)}], "off@m": [{"installPath": str(off)}]}
    enabled = {"team@m": True, "off@m": False}
    write(team / "overrides/pr/skills/ship/SKILL.md", "TEAM-SHIP")
    write(off / "overrides/pr/skills/ship/SKILL.md", "OFF-SHIP")
    write(off / "overrides/pr/skills/lonely/SKILL.md", "OFF-LONELY")
    write(project / ".claude/plugin-instructions/pr/skills/ship/SKILL.md", "PROJECT-SHIP")
    if domain_folders is not None:
        decl = tmp / "cache" / "decl"
        plugins["decl@m"] = [{"installPath": str(decl)}]
        enabled["decl@m"] = True
        write(decl / "domain.json", json.dumps({"folders": domain_folders, "plugins": ["team@m"]}))
    write(config / "plugins/installed_plugins.json", json.dumps({"plugins": plugins}))
    write(config / "settings.json", json.dumps({"enabledPlugins": enabled}))
    return config, project


with tempfile.TemporaryDirectory() as t:
    tmp = Path(t).resolve()
    config, project = setup(tmp)
    code, text = run(config, project, "pr:ship")
    check("exit 0", code == 0)
    check("plugin text then project text", "TEAM-SHIP" in text and text.index("TEAM-SHIP") < text.index("PROJECT-SHIP"))
    check("disabled plugin adds nothing", "OFF-SHIP" not in text)
    check("bare name uses the one holder", "TEAM-SHIP" in run(config, project, "ship")[1])
    check("no override, no output", run(config, project, "pr:other") == (0, ""))
    check("other tools are ignored", run(config, project, "pr:ship", tool="Read") == (0, ""))
    lonely = run(config, project, "pr:lonely")[1]
    check("disabled-only override is named, not applied", "off@m holds overrides for the pr:lonely skill" in lonely and "OFF-LONELY" not in lonely)
    check("a bad name finds nothing", run(config, project, "../etc:x") == (0, ""))
    check("garbage stdin stays silent", subprocess.run([sys.executable, str(SCRIPT)], input="not json", capture_output=True, text=True).returncode == 0)

with tempfile.TemporaryDirectory() as t:
    tmp = Path(t).resolve()
    config, project = setup(tmp, domain_folders=[str(tmp / "work")])
    text = run(config, project, "pr:ship")[1]
    check("domain cwd: plugin override applies", "TEAM-SHIP" in text)

with tempfile.TemporaryDirectory() as t:
    tmp = Path(t).resolve()
    config, project = setup(tmp, domain_folders=[str(tmp / "elsewhere")])
    text = run(config, project, "pr:ship")[1]
    check("non-domain cwd: plugin override skipped", "TEAM-SHIP" not in text)
    check("non-domain cwd: project file still arrives", "PROJECT-SHIP" in text)

sys.exit(1 if failed else 0)
