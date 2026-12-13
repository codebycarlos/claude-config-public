"""Finds the config repos next to this one without naming any of them.

The repo holding the running script is found from the script's own path. The
personal half is the sibling repo that holds a settings.json at its root and a
marketplace of its own. A marketplace name is read from the marketplace file,
never written into a script.
"""

import json
import os
from pathlib import Path

LIVE_SETTINGS = Path.home() / ".claude" / "settings.json"
ENV = "CLAUDE_PERSONAL_REPO"
MISSING = "no-personal-config-repo"


def own_repo(script_file):
    return Path(script_file).resolve().parents[3]


def marketplace_file(root):
    return Path(root) / "plugins" / ".claude-plugin" / "marketplace.json"


def marketplace_name(root, default=None):
    try:
        return json.loads(marketplace_file(root).read_text(encoding="utf-8"))["name"]
    except (OSError, ValueError, KeyError, TypeError):
        return default


def registered_roots(settings_path=None):
    """Repo roots whose plugins/ folder the settings file registers as a directory marketplace."""
    try:
        data = json.loads(Path(settings_path or LIVE_SETTINGS).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    roots = set()
    for spec in (data.get("extraKnownMarketplaces") or {}).values():
        path = ((spec or {}).get("source") or {}).get("path") or ""
        folder = Path(os.path.expanduser(path))
        if folder.name == "plugins":
            roots.add(folder.parent.resolve())
    return roots


def flat_marketplaces(settings_path=None):
    """Directory marketplaces whose folder is not named plugins and holds its own .claude-plugin/marketplace.json, as {name: folder}.
    Their plugin folders sit directly inside the marketplace folder, so no repo root sits above a plugins/ folder."""
    try:
        data = json.loads(Path(settings_path or LIVE_SETTINGS).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    found = {}
    for name, spec in (data.get("extraKnownMarketplaces") or {}).items():
        source = (spec or {}).get("source") or {}
        if source.get("source") != "directory":
            continue
        folder = Path(os.path.expanduser(source.get("path") or ""))
        if folder.name != "plugins" and (folder / ".claude-plugin" / "marketplace.json").is_file():
            found[name] = folder
    return found


def is_personal(folder):
    has_settings = (folder / "settings.json").is_file()
    has_marketplace = marketplace_file(folder).is_file()
    return has_settings and has_marketplace


def siblings_of(repo):
    try:
        folders = [p for p in repo.parent.iterdir() if p.is_dir()]
    except OSError:
        return []
    return sorted(p for p in folders if p.resolve() != repo)


def repo_holding(plugin, settings_path=None):
    """The registered repo whose plugins/ folder holds the named plugin, or None."""
    held = [root for root in sorted(registered_roots(settings_path)) if (root / "plugins" / plugin).is_dir()]
    return held[0] if held else None


def personal_repo(repo, settings_path=None):
    """The sibling repo that holds settings.json, preferring one the settings file registers.
    A path that does not exist when there is none, so callers can test it as they would a real one."""
    override = os.environ.get(ENV)
    if override:
        return Path(override).expanduser()
    repo = Path(repo).resolve()
    found = [p for p in siblings_of(repo) if is_personal(p)]
    registered = registered_roots(settings_path)
    preferred = [p for p in found if p.resolve() in registered]
    chosen = preferred or found
    return chosen[0] if chosen else repo.parent / MISSING
