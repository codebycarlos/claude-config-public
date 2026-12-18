#!/usr/bin/env python3
"""PostToolUse hook for the Skill tool: adds the user's overrides to the skill Claude just loaded.

Reads the hook input on stdin, looks the skill up in the plugin and project override folders
(see docs/where-overrides-go.md) and prints one JSON object with the labelled text as
additionalContext. Any error, or no override, prints nothing and exits 0, so a hook never
blocks a session.
"""

import fnmatch
import json
import os
import re
import subprocess
import sys
from pathlib import Path

FOLDER = "overrides"
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
SCOPES = ("plugin", "project", "local")


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def split(raw):
    text = (raw or "").strip().lstrip("/")
    if ":" in text:
        plugin, name = text.split(":", 1)
        return plugin, name
    return None, text


def plain(path):
    """True for a real file or folder: not a link."""
    return not path.is_symlink()


def file_for(root, scope, plugin, name):
    """Path of one scope's file for a skill, or None. A link anywhere on the way is skipped."""
    holder = root / plugin
    skill = holder / "skills" / name
    file = skill / ("SKILL.local.md" if scope == "local" else "SKILL.md")
    for part in (holder, holder / "skills", skill, file):
        if not part.exists() or not plain(part):
            return None
    return file if file.is_file() else None


def holders(sources, name):
    found = set()
    for scope_root, scope_kind in sources:
        try:
            tops = sorted(scope_root.iterdir())
        except OSError:
            continue
        for top in tops:
            if not top.is_dir() or top.is_symlink():
                continue
            for scope in SCOPES:
                if (scope == "plugin") != (scope_kind == "plugin"):
                    continue
                if file_for(scope_root, scope, top.name, name):
                    found.add(top.name)
    return found


def tracked(path):
    try:
        done = subprocess.run(["git", "ls-files", "--error-unmatch", "--", path.name], cwd=path.parent, capture_output=True, timeout=5)
        return done.returncode == 0
    except Exception:
        return False


def label(scope, plugin, name, path, committed):
    if scope == "project" or (scope == "local" and committed):
        return (
            f"This repository's additions to the `{plugin}:{name}` skill, from `{path}`, committed to the repo: "
            "follow them together with the shared instructions, as you would the repo's CLAUDE.md."
        )
    return (
        f"The user's own additions to the `{plugin}:{name}` skill ({scope} scope, from `{path}`). "
        "The user wrote these on purpose: follow them together with the shared instructions."
    )


def build(sources, plugin, name):
    parts = []
    for scope in SCOPES:
        for root, kind in sources:
            if (scope == "plugin") != (kind == "plugin"):
                continue
            path = file_for(root, scope, plugin, name)
            if not path:
                continue
            text = path.read_text(encoding="utf-8").strip()
            if not text:
                continue
            committed = tracked(path) if scope == "local" else False
            parts.append(f"{label(scope, plugin, name, path, committed)}\n\n{text}")
    return "\n\n".join(parts) if parts else None


def config_dir():
    return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")


def enabled_plugins(project):
    enabled = {}
    for path in (config_dir() / "settings.json", project / ".claude" / "settings.json", project / ".claude" / "settings.local.json"):
        data = read_json(path)
        if isinstance(data, dict) and isinstance(data.get("enabledPlugins"), dict):
            enabled.update(data["enabledPlugins"])
    return enabled


def installed_plugins():
    data = read_json(config_dir() / "plugins" / "installed_plugins.json")
    out = {}
    for key, entries in sorted(((data or {}).get("plugins") or {}).items()):
        try:
            path = entries[0]["installPath"]
        except (KeyError, IndexError, TypeError):
            continue
        if isinstance(path, str) and path:
            out[key] = Path(path)
    return out


def domains(plugins, enabled):
    """The declarations of enabled plugins: (folders, plugins) of each domain.json."""
    found = []
    for key, root in plugins.items():
        if enabled.get(key) is not True:
            continue
        data = read_json(root / "domain.json")
        if isinstance(data, dict) and data.get("shared") is not True:
            found.append((list(data.get("folders") or []), list(data.get("plugins") or [])))
    return found


def in_folder(start, patterns):
    for pattern in patterns:
        expanded = os.path.expanduser(str(pattern)).rstrip("/")
        if start == expanded or start.startswith(expanded + "/") or fnmatch.fnmatch(start, expanded) or fnmatch.fnmatch(start, expanded + "/*"):
            return True
    return False


def in_domain(key, declared, start):
    """False only when a domain lists the plugin and no domain listing it owns the start folder (by folders alone)."""
    listing = [folders for folders, plugins in declared if key in plugins]
    return not listing or any(in_folder(start, folders) for folders in listing)


def override_roots(plugins, enabled, declared, start, want_enabled):
    roots = []
    for key, root in plugins.items():
        if (enabled.get(key) is True) != want_enabled:
            continue
        if not in_domain(key, declared, start):
            continue
        folder = root / FOLDER
        if folder.is_dir():
            roots.append((key, folder))
    return roots


def lookup(sources, raw, owner=None):
    plugin, name = split(raw)
    plugin = plugin or owner
    if not NAME.match(name or "") or (plugin and not NAME.match(plugin)):
        return None
    found = holders(sources, name)
    if plugin:
        return (plugin, name) if plugin in found else None
    return (next(iter(found)), name) if len(found) == 1 else None


def main():
    data = json.loads(sys.stdin.read() or "{}")
    if data.get("tool_name") != "Skill":
        return
    raw = str((data.get("tool_input") or {}).get("skill") or "")
    project = Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd())
    start = str(project)
    plugins = installed_plugins()
    enabled = enabled_plugins(project)
    declared = domains(plugins, enabled)
    sources = [(folder, "plugin") for _key, folder in override_roots(plugins, enabled, declared, start, True)]
    sources.append((project / ".claude" / "plugin-instructions", "project"))
    found = lookup(sources, raw)
    text = build(sources, *found) if found else None
    note = None
    if not text:
        for key, folder in override_roots(plugins, enabled, declared, start, False):
            off = lookup([(folder, "plugin")], raw)
            if off:
                note = (
                    f"override-plugin-instructions: {key} holds overrides for the {off[0]}:{off[1]} skill, "
                    f"but it is installed and disabled, so they were not added. Enable {key} to apply them."
                )
                break
    added = "\n\n".join(part for part in (text, note) if part)
    if not added:
        return
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": added}}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
