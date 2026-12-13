#!/usr/bin/env python3
"""Check the doctor's plugin-state checks: each one has a case that must fail and a case that must pass.

Run with: python3 ~/Code/claude-config-public/plugins/maintain-agent-config/scripts/tests/test-doctor-checks.py
"""

import importlib.util
import json
import os
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace

SCRIPTS = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("doctor", SCRIPTS / "setup-doctor.py")
doctor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(doctor)
import app_hooks  # noqa: E402  (setup-doctor.py put the scripts folder on sys.path)

failed = 0


def check(label, got, want):
    global failed
    if got != want:
        failed += 1
        print(f"FAIL {label}: got {got!r}, want {want!r}")


def skips(fn, ctx):
    try:
        fn(ctx)
    except doctor.Skip:
        return True
    return False


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text if isinstance(text, str) else json.dumps(text))


def plugin(root, name, version):
    write(root / "plugins" / name / ".claude-plugin" / "plugin.json", {"name": name, "version": version})
    return root / "plugins" / name


def context(config, repo, private=None, markets=None):
    roots = [repo] + ([private] if private else [])
    market_names = markets or {repo: "market-a"}
    found = []
    for root in roots:
        for manifest in sorted((root / "plugins").glob("*/.claude-plugin/plugin.json")):
            found.append((root, manifest.parent.parent.name, manifest.parent.parent))
    return SimpleNamespace(config=config, repo=repo, private=private, roots=roots,
                           market_names=lambda: market_names, plugin_dirs=lambda: found)


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    config, repo, private = base / "config", base / "repo", base / "private"
    for folder in (config, repo, private):
        folder.mkdir()
    plugin(repo, "real", "1.0.0")
    ctx = context(config, repo, private, {repo: "market-a", private: "market-b"})

    check("no installed_plugins.json skips", skips(doctor.installed_entries_current, ctx), True)
    installed = config / "plugins" / "installed_plugins.json"
    write(installed, {"plugins": {"real@market-a": [{"version": "1.0.0", "scope": "user"}]}})
    check("an installed entry at the source version passes", doctor.installed_entries_current(ctx), [])
    write(installed, {"plugins": {"real@market-a": [{"version": "0.9.0", "scope": "user"}]}})
    check("an installed entry at an old version fails", len(doctor.installed_entries_current(ctx)), 1)
    write(installed, {"plugins": {"ghost@market-a": [{"version": "1.0.0", "scope": "user"}]}})
    check("an installed entry for a gone plugin fails", "no plugin folder produces it" in doctor.installed_entries_current(ctx)[0], True)
    write(installed, {"plugins": {"ghost@elsewhere": [{"version": "1.0.0", "scope": "user"}]}})
    check("an entry from a marketplace that is not ours is left alone", doctor.installed_entries_current(ctx), [])

    check("no plugin cache skips", skips(doctor.cache_folders_current, ctx), True)
    cache = config / "plugins" / "cache"
    (cache / "market-a" / "real" / "1.0.0").mkdir(parents=True)
    check("a cache holding only the current version passes", doctor.cache_folders_current(ctx), [])
    (cache / "market-a" / "real" / "0.9.0").mkdir()
    check("an old version folder from today is left for running sessions", doctor.cache_folders_current(ctx), [])
    stale = time.time() - 3 * 24 * 3600
    os.utime(cache / "market-a" / "real" / "0.9.0", (stale, stale))
    found = doctor.cache_folders_current(ctx)
    check("an old version folder beside the current one fails after two days", len(found), 1)
    check("the old version failure is not a WARN line", found[0].startswith("WARN "), False)
    (cache / "market-a" / "real" / "0.9.0").rmdir()
    (cache / "market-a" / "gone" / "1.0.0").mkdir(parents=True)
    check("a cache folder for a gone plugin fails", "no plugin folder behind it" in doctor.cache_folders_current(ctx)[0], True)
    (cache / "market-a" / "gone" / "1.0.0").rmdir()
    (cache / "market-a" / "gone").rmdir()
    (cache / "market-b" / "stale" / "1.0.0").mkdir(parents=True)
    check("a marketplace with no plugin left but cache folders fails", "no plugin left" in doctor.cache_folders_current(ctx)[0], True)

    check("a config dir with no moved file passes", doctor.moved_files_gone(ctx), [])
    write(config / "WRITING.md", "old copy")
    found = doctor.moved_files_gone(ctx)
    check("an old copy of a moved file fails", len(found), 1)
    check("the old copy failure is not a WARN line", found[0].startswith("WARN "), False)

    markers = base / "markers.json"
    write(markers, {"app_plugin_keys": ["app-owned@somewhere"]})
    os.environ["APP_HOOK_MARKERS_FILE"] = str(markers)
    check("without_app_plugins drops the app keys", app_hooks.without_app_plugins(
        {"enabledPlugins": {"a@x": True, "app-owned@somewhere": True}}), {"a@x": True})
    check("without_app_plugins on a file with no table is empty", app_hooks.without_app_plugins({}), {})
    check("explicit keys override the file", app_hooks.without_app_plugins(
        {"enabledPlugins": {"a@x": True, "b@x": True}}, keys=("b@x",)), {"a@x": True})

    check("no private half skips", skips(doctor.enabled_plugins_agree, context(config, repo)), True)
    write(private / "settings.json", {"enabledPlugins": {"a@x": True}})
    check("a missing live settings.json fails", len(doctor.enabled_plugins_agree(ctx)), 1)
    check("the missing file is named", "settings.json is missing" in doctor.enabled_plugins_agree(ctx)[0], True)
    write(config / "settings.json", {"enabledPlugins": {"a@x": True}})
    check("matching tables pass", doctor.enabled_plugins_agree(ctx), [])
    write(config / "settings.json", {"enabledPlugins": {"a@x": False}})
    check("a differing value fails", len(doctor.enabled_plugins_agree(ctx)), 1)
    write(config / "settings.json", {"enabledPlugins": {"a@x": True, "app-owned@somewhere": True}})
    check("an app-owned key present only live is ignored", doctor.enabled_plugins_agree(ctx), [])
    write(config / "settings.json", {"enabledPlugins": {"a@x": True, "extra@x": True}})
    check("a plugin enabled only live fails", len(doctor.enabled_plugins_agree(ctx)), 1)
    (private / "settings.json").unlink()
    check("a missing repo settings.json fails", len(doctor.enabled_plugins_agree(ctx)), 1)

os.environ.pop("APP_HOOK_MARKERS_FILE", None)
# enabled plugins must have their declared dependencies enabled, and none may point outward
lint = doctor.load_lint(SimpleNamespace(repo=SCRIPTS.parents[2]))
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    for market, plugin, deps in (("inner", "inner-one", []), ("outer", "outer-one", ["inner-one@inner"]), ("inner", "inner-two", ["outer-one@outer"])):
        root = base / market / plugin
        (root / ".claude-plugin").mkdir(parents=True)
        (root / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": plugin, "dependencies": deps}))
        (base / market / ".claude-plugin").mkdir(exist_ok=True)
        (base / market / ".claude-plugin" / "marketplace.json").write_text(json.dumps({"name": market, "plugins": []}))
    found = lint.find_plugins([base / "inner", base / "outer"])
    ranks = {"inner": 1, "outer": 2}
    problems = doctor.enabled_dependency_problems(lint, found, {"outer-one@outer": True}, ranks, "live")
    check("a plugin enabled without its dependency fails", any("needs inner-one@inner" in p for p in problems), True)
    problems = doctor.enabled_dependency_problems(lint, found, {"outer-one@outer": True, "inner-one@inner": True}, ranks, "live")
    check("a plugin with its dependency enabled passes", problems, [])
    problems = doctor.enabled_dependency_problems(lint, found, {"inner-two@inner": True, "outer-one@outer": True, "inner-one@inner": True}, ranks, "repo")
    check("an inner plugin depending outward fails", any("inner-two@inner (rank 1) depends on outer-one@outer (rank 2)" in p for p in problems), True)
    problems = doctor.enabled_dependency_problems(lint, found, {"outer-one@outer": False}, ranks, "live")
    check("a plugin switched off needs nothing", problems, [])

# the doctor's slopcheck step runs quick, without the voice scorer and without logging
with tempfile.TemporaryDirectory() as tmp:
    import subprocess as sp
    base = Path(tmp)
    lib = base / "plugins" / "check-writing-rules" / "hooks" / "lib"
    lib.mkdir(parents=True)
    argv_file = base / "argv.json"
    (lib / "slopcheck.py").write_text("import json, sys\njson.dump(sys.argv[1:], open(%r, 'w'))\n" % str(argv_file))
    (base / "a.md").write_text("plain\n")
    sp.run(["git", "init", "-q"], cwd=base, check=True)
    sp.run(["git", "add", "a.md"], cwd=base, check=True)
    doctor.instruction_files_clean(SimpleNamespace(repo=base, roots=[base]))
    got = json.loads(argv_file.read_text())
    check("the doctor's slopcheck run is quick", "--quick" in got, True)
    check("the doctor's slopcheck run skips the voice scorer", "--no-voice" in got, True)
    check("the doctor's slopcheck run is not logged", "--no-log" in got, True)

# a marketplace whose folder is not named plugins is checked too
with tempfile.TemporaryDirectory() as tmp:
    import subprocess as sp
    base = Path(tmp)
    config, market = base / "config", base / "app" / "claude-plugin"
    write(market / ".claude-plugin" / "marketplace.json", {"name": "flat", "plugins": []})
    write(market / "tool-one" / ".claude-plugin" / "plugin.json", {"name": "tool-one", "version": "1.0.1"})
    write(market / "tool-one" / "hooks" / "run.py", "new")
    sp.run(["git", "init", "-q"], cwd=market, check=True)
    sp.run(["git", "add", "."], cwd=market, check=True)
    write(config / "settings.json", {"extraKnownMarketplaces": {"flat": {"source": {"source": "directory", "path": str(market)}}}})
    cache = config / "plugins" / "cache" / "flat" / "tool-one" / "1.0.0"
    write(cache / "hooks" / "run.py", "old")
    ctx = SimpleNamespace(config=config)
    write(config / "plugins" / "installed_plugins.json", {"plugins": {"tool-one@flat": [{"version": "1.0.0", "installPath": str(cache)}]}})
    found = doctor.flat_marketplace_cache_current(ctx)
    check("an installed copy at an old version in a flat marketplace fails", len(found), 1)
    cache2 = config / "plugins" / "cache" / "flat" / "tool-one" / "1.0.1"
    write(cache2 / "hooks" / "run.py", "stale")
    write(config / "plugins" / "installed_plugins.json", {"plugins": {"tool-one@flat": [{"version": "1.0.1", "installPath": str(cache2)}]}})
    check("same version with different file contents fails", "differs from the installed copy" in " ".join(doctor.flat_marketplace_cache_current(ctx)), True)
    write(cache2 / "hooks" / "run.py", "new")
    write(cache2 / ".claude-plugin" / "plugin.json", {"name": "tool-one", "version": "1.0.1"})
    check("a matching installed copy passes", doctor.flat_marketplace_cache_current(ctx), [])

print("FAIL" if failed else "ok")
sys.exit(1 if failed else 0)
