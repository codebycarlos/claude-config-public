#!/usr/bin/env python3
"""Check the plugin lint: a command hook, an undeclared name, a declared name and the baseline.

Run with: python3 ~/Code/claude-config-public/plugins/maintain-agent-config/scripts/tests/test-plugin-lint.py
"""

import importlib.util
import json
import shutil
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

    check("two scripts in one command are not matched by the first", lint.hook_script("python3 run.py && python3 other.py"), "python3 run.py && python3 other.py")
    check("one script is keyed by its name", lint.hook_script('python3 "${CLAUDE_PLUGIN_ROOT}/hooks/run.py"'), "run.py")

    broken = base / "broken.json"
    broken.write_text("{bad")
    check("an unreadable baseline is None", lint.load_baseline(broken), None)
    check("an empty baseline is an empty dict", lint.load_baseline(_empty := (base / "empty.json")) , {})
    _empty.write_text("[]")
    check("a baseline of [] reads as empty", lint.load_baseline(_empty), {})

    (base / "plugins" / "beta" / "tests").mkdir()
    (base / "plugins" / "beta" / "tests" / "t.py").write_text("alpha")
    check("code in a tests folder is linted", ("name-in-code", "beta", "alpha", "tests/t.py") in lint.collect(dirs)[1], True)
    plugins, counts = lint.collect(dirs, exempt={("beta", "tests/t.py"): "fixture"})
    check("an exempt path is dropped", ("name-in-code", "beta", "alpha", "tests/t.py") in counts, False)
    plugins, _ = lint.collect(dirs, ignore=frozenset({"beta"}))
    check("an ignored plugin is not found", "beta" in plugins, False)

    mroot = base / "plugins" / "gamma"
    (mroot / ".claude-plugin").mkdir(parents=True)
    (mroot / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "gamma"}))
    (mroot / "agents").mkdir()
    (mroot / "models.json").write_text(json.dumps({"default": "claude-sonnet-5-5"}))
    (mroot / "agents" / "a.md").write_text("---\nname: a\nmodel: claude-sonnet-5-5\n---\nDo the work.\n")
    check("a matching pin and models.json pass", [k for k in lint.model_hits({"gamma": mroot})], [])
    (mroot / "agents" / "a.md").write_text("---\nname: a\nmodel: sonnet\n---\nDo the work.\n")
    check("a differing pin is flagged", ("model-pin", "gamma", "", "agents/a.md") in lint.model_hits({"gamma": mroot}), True)
    (mroot / "models.json").write_text(json.dumps({"default": "claude-sonnet-5-5", "aliases": ["sonnet"]}))
    check("a pin listed as an alias passes", [k for k in lint.model_hits({"gamma": mroot})], [])
    (mroot / "models.json").write_text(json.dumps({"default": "claude-sonnet-5-5"}))
    (mroot / "agents" / "a.md").write_text("---\nname: a\nmodel: claude-sonnet-5-5\n---\nRun this on a Sonnet subagent.\n")
    check("a bare model name in prose is flagged", ("model-name", "gamma", "", "agents/a.md") in lint.model_hits({"gamma": mroot}), True)
    (mroot / "agents" / "a.md").write_text("---\nname: a\nmodel: claude-sonnet-5-5\n---\nPass claude-haiku-5-5 here.\n")
    check("a full model id outside models.json is flagged", ("model-name", "gamma", "", "agents/a.md") in lint.model_hits({"gamma": mroot}), True)

def make_market(base, market, plugin, dependencies=(), prose="", allow_cross=()):
    root = base / market / plugin
    (root / ".claude-plugin").mkdir(parents=True)
    (root / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": plugin, "dependencies": list(dependencies)}))
    (base / market / ".claude-plugin").mkdir(exist_ok=True)
    (base / market / ".claude-plugin" / "marketplace.json").write_text(
        json.dumps({"name": market, "allowCrossMarketplaceDependenciesOn": list(allow_cross)}))
    if prose:
        (root / "notes.py").write_text(prose)


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    make_market(base, "core-market", "core-one")
    make_market(base, "skin-market", "skin-one", dependencies=["core-one@core-market"], allow_cross=["core-market"])
    make_market(base, "top-market", "top-one", dependencies=["skin-one@skin-market"], prose="x = 'skin-market'\n")
    layers = base / "layers.json"
    layers.write_text(json.dumps({"layers": {"core-market": 1, "skin-market": 2, "top-market": 3}}))
    baseline = base / "baseline.json"
    baseline.write_text("[]")
    dirs = [base / "core-market", base / "skin-market", base / "top-market"]

    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("inward dependencies pass", [f for f in failures if f.startswith("layer-")], [])
    check("a name pointing inward passes", [f for f in failures if f.startswith("layer-name")], [])

    make_market(base, "core-market", "core-two", dependencies=["skin-one@skin-market"])
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("an outward dependency fails", any(f.startswith("layer-outward: core-two") for f in failures), True)
    check("the message says what to do", any("move the shared part inward" in f for f in failures), True)

    (base / "core-market" / "core-two" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "core-two", "dependencies": ["core-one@skin-market"]}))
    (base / "core-market" / "core-two" / "notes.py").write_text("see = 'top-market'\n")
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a name pointing outward fails", any(f.startswith("layer-name: core-two -> top-market") for f in failures), True)

    (base / "core-market" / "core-two" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "core-two", "dependencies": ["core-one@core-market"]}))
    make_market(base, "peer-market", "peer-one", dependencies=["skin-one@skin-market"])
    layers.write_text(json.dumps({"layers": {"core-market": 1, "skin-market": 2, "top-market": 3, "peer-market": 2}}))
    failures, _ = lint.lint(dirs + [base / "peer-market"], baseline, layers_path=layers)
    check("a sideways dependency fails", any(f.startswith("layer-outward: peer-one") for f in failures), True)

    (base / "core-market" / "core-two" / "notes.py").write_text("see = 'top-one'\n")
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a plugin name pointing outward fails", any(f.startswith("layer-name: core-two -> top-one") for f in failures), True)
    allow = base / "allow.json"
    allow.write_text(json.dumps({"exempt_paths": [{"plugin": "core-two", "file": "notes.py", "reason": "test"}]}))
    failures, _ = lint.lint(dirs, baseline, allow_path=allow, layers_path=layers)
    check("an exemption does not hide an outward name", any(f.startswith("layer-name: core-two -> top-one") for f in failures), True)
    (base / "core-market" / "core-two" / "notes.py").write_text("see = 'core-one'\n")
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a plugin name pointing inward passes", [f for f in failures if f.startswith("layer-name")], [])

    (base / "core-market" / "core-two" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "core-two", "dependencies": ["top-one"]}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a bare dependency living elsewhere is flagged", any(f.startswith("layer-bare: core-two") for f in failures), True)
    check("a bare dependency is rank-checked", any(f.startswith("layer-outward: core-two") and "top-one@top-market" in f for f in failures), True)
    (base / "core-market" / "core-two" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "core-two", "dependencies": ["core-one"]}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a bare dependency in its own marketplace passes", [f for f in failures if f.startswith("layer-")], [])

    layers.write_text(json.dumps({"layers": {"core-market": 1}}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("an unranked marketplace fails", any(f.startswith("layer-unranked: skin-one") for f in failures), True)
    failures, _ = lint.lint(dirs, baseline, layers_path=base / "missing.json")
    check("an unreadable layers file fails", any("layers file" in f for f in failures), True)
    failures, _ = lint.lint(dirs, baseline)
    check("without a layers file nothing layered is checked", [f for f in failures if f.startswith("layer-")], [])

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    make_market(base, "core-market", "core-one")
    make_market(base, "top-market", "top-one", dependencies=["core-one@core-market"], allow_cross=["core-market"])
    layers = base / "layers.json"
    layers.write_text(json.dumps({"layers": {"core-market": 1, "top-market": 3}}))
    baseline = base / "baseline.json"
    baseline.write_text("[]")
    dirs = [base / "core-market", base / "top-market"]

    (base / "core-market" / "core-one" / "notes.test.ts").write_text("const outer = 'top-market'\n")
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a test file naming an outer marketplace fails", any(f.startswith("layer-name: core-one -> top-market") and "notes.test.ts" in f for f in failures), True)
    check("the other rules still leave test files out", any(f.startswith("name-in-code") for f in failures), False)
    (base / "core-market" / "core-one" / "notes.test.ts").unlink()

    market_file = base / "core-market" / ".claude-plugin" / "marketplace.json"
    market_file.write_text(json.dumps({"name": "core-market", "plugins": [{"name": "core-one", "source": "./core-one", "dependencies": ["top-one@top-market"]}]}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("an outward dependency in a marketplace entry fails", any(f.startswith("layer-outward: core-one") and "top-one@top-market" in f for f in failures), True)
    market_file.write_text(json.dumps({"name": "core-market", "plugins": [{"name": "core-one", "source": "./core-one", "dependencies": [{"name": "top-one@top-market"}]}]}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("an outward dependency written as an object fails", any(f.startswith("layer-outward: core-one") for f in failures), True)
    market_file.write_text(json.dumps({"name": "core-market", "plugins": [{"name": "core-one", "source": "./core-one"}]}))
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("a marketplace entry with no dependencies passes", [f for f in failures if f.startswith("layer-")], [])

    make_market(base, "top-market", "core-one")
    failures, _ = lint.lint(dirs, baseline, layers_path=layers)
    check("one plugin name in two marketplaces fails", any(f.startswith("duplicate-name: core-one") for f in failures), True)
    failures, _ = lint.lint([base / "core-market", base / "core-market"], baseline)
    check("the same marketplace listed twice is not a duplicate", [f for f in failures if f.startswith("duplicate-name")], [])

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp).resolve()
    make_market(base, "claude-config-core", "core-one", prose="x = 1\n")
    make_market(base, "claude-config-top", "top-one")
    (base / "claude-config-top" / "top-one" / "skills" / "do-the-thing").mkdir(parents=True)
    (base / "claude-config-top" / "top-one" / "skills" / "do-the-thing" / "SKILL.md").write_text("---\nname: do-the-thing\n---\n")
    (base / "claude-config-top" / "top-one" / "agents").mkdir()
    (base / "claude-config-top" / "top-one" / "agents" / "sweep-up.md").write_text("---\nname: sweep-up\n---\n")
    layers = base / "layers.json"
    layers.write_text(json.dumps({"layers": {"claude-config-core": 1, "claude-config-top": 3}}))
    baseline = base / "baseline.json"
    baseline.write_text("[]")
    dirs = [base / "claude-config-core", base / "claude-config-top"]
    core_notes = base / "claude-config-core" / "core-one" / "notes.py"

    def layer_fails():
        failures, _ = lint.lint(dirs, baseline, layers_path=layers)
        return [f for f in failures if f.startswith("layer-")]

    check("a clean core passes", layer_fails(), [])
    for label, text in (("an env var spelled with underscores", "os.environ['CLAUDE_CONFIG_TOP']\n"),
                        ("an upper-case name", "see CLAUDE-CONFIG-TOP\n"),
                        ("a short-name repo variable", "root = env('TOP_REPO')\n"),
                        ("a bare skill name", "run the do-the-thing skill\n"),
                        ("a bare agent name", "spawn sweep-up here\n")):
        core_notes.write_text(text)
        check(f"{label} is flagged", any(f.startswith("layer-name: core-one") for f in layer_fails()), True)
    core_notes.write_text("x = 1\n")
    (base / "claude-config-core" / "core-two" / ".claude-plugin").mkdir(parents=True)
    (base / "claude-config-core" / "core-two" / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "core-two"}))
    core_notes.write_text("path = 'core-two'\n")
    check("a named plugin with no dependency is flagged", any(f.startswith("name-in-code: core-one") for f in lint.lint(dirs, baseline)[0]), True)
    paired = base / "paired.json"
    paired.write_text(json.dumps({"optional_dependencies": [{"plugin": "core-one", "uses": "core-two", "reason": "works without it"}]}))
    failures, notices = lint.lint(dirs, baseline, allow_path=paired)
    check("a declared optional dependency passes", failures, [])
    check("a declared optional dependency is printed", any(n.startswith("optional, declared: core-one uses core-two") for n in notices), True)
    paired.write_text(json.dumps({"optional_dependencies": [{"plugin": "core-one", "uses": "gone", "reason": "x"}]}))
    check("an optional dependency on a gone plugin fails", any("optional_dependencies core-one gone" in f for f in lint.lint(dirs, baseline, allow_path=paired)[0]), True)
    shutil.rmtree(base / "claude-config-core" / "core-two")

    core_notes.write_text("run the do-the-thing skill\n")
    generic = base / "generic.json"
    generic.write_text(json.dumps({"generic_names": ["do-the-thing"]}))
    failures, _ = lint.lint(dirs, baseline, allow_path=generic, layers_path=layers)
    check("a generic name is left alone", [f for f in failures if f.startswith("layer-name")], [])

    for unit in ("garden", "brindle"):
        (base / "claude-config-top" / "top-one" / "skills" / unit).mkdir()
        (base / "claude-config-top" / "top-one" / "skills" / unit / "SKILL.md").write_text(f"---\nname: {unit}\n---\n")
    core_doc = base / "claude-config-core" / "core-one" / "notes.md"
    core_notes.write_text("x = 1\n")
    for label, target, text, want in (
            ("an everyday word used as a word", core_doc, "ask for a garden, then garden it again\n", False),
            ("an everyday word in a path", core_doc, "see docs/garden/notes\n", False),
            ("an everyday word in a regex", core_notes, "p = /garden comment|note/\n", False),
            ("an everyday word in a code path", core_notes, "get('/garden/list')\n", False),
            ("an everyday name in backticks", core_doc, "run `garden` first\n", True),
            ("an everyday name as a slash command", core_doc, "type /garden now\n", True),
            ("an everyday name with its plugin", core_doc, "load top-one:garden\n", True),
            ("an everyday name called a skill", core_doc, "use the garden skill\n", True),
            ("an everyday word before the word agent", core_doc, "a garden agent built for that\n", False),
            ("an everyday name as a skill value in code", core_notes, "skill: 'garden'\n", True),
            ("a one-word name that is not everyday", core_doc, "then brindle brings it up\n", True)):
        target.write_text(text)
        check(f"{label} is {'flagged' if want else 'left alone'}", any(f.startswith("layer-name: core-one") for f in layer_fails()), want)
        core_doc.write_text("")
        core_notes.write_text("x = 1\n")

    core_notes.write_text(f"path = '{base / 'claude-config-top'}/x'\n")
    check("an absolute path into an outer repo is flagged", any(f.startswith("layer-path: core-one -> claude-config-top") for f in layer_fails()), True)
    core_notes.write_text("x = 1\n")

    (base / "claude-config-core" / ".claude-plugin" / "marketplace.json").write_text(
        json.dumps({"name": "claude-config-core", "description": "pairs with top-one", "plugins": []}))
    check("a marketplace description naming an outer plugin is flagged", any(f.startswith("layer-name: claude-config-core -> top-one") for f in layer_fails()), True)

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    make(base, "alpha", hook="run.py", code="")
    baseline = base / "baseline.json"
    baseline.write_text("[]")
    dirs = [base / "plugins"]
    allow = base / "allow.json"
    allow.write_text(json.dumps({
        "classic_hooks": [{"plugin": "alpha", "script": "run.py", "reason": "r"}, {"plugin": "alpha", "script": "gone.sh", "reason": "r"},
                          {"plugin": "ghost", "script": "run.py", "reason": "r"}],
        "exempt_paths": [{"plugin": "alpha", "file": "hooks/run.py", "reason": "r"}, {"plugin": "alpha", "file": "nope.md", "reason": "r"}],
        "ignore_plugins": [{"plugin": "alpha", "reason": "r"}, {"plugin": "ghost", "reason": "r"}]}))
    unused, notices = lint.lint(dirs, baseline, allow)
    unused = [n for n in unused if n.startswith("allow-unused: allow entry matches nothing")]
    check("an unused allow entry is a failure, not a note", [n for n in notices if "matches nothing" in n], [])
    check("a hook entry for a script the plugin does not register is noticed", any("classic_hooks alpha gone.sh" in n for n in unused), True)
    check("a hook entry for a plugin that is gone is noticed", any("classic_hooks ghost run.py" in n for n in unused), True)
    check("an exempt path to a missing file is noticed", any("exempt_paths alpha nope.md" in n for n in unused), True)
    check("an ignore entry for a plugin that is gone is noticed", any("ignore_plugins ghost" in n for n in unused), True)
    check("entries that match something are not noticed", len(unused), 4)

sys.exit(1 if failed else 0)
