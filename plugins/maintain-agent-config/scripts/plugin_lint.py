#!/usr/bin/env python3
"""Lint for coupling between plugins and for classic hooks.

A plugin may name another plugin only through a `dependencies` entry in its own plugin.json, and a
plugin should use a mod where the engine allows one. This script finds the plugin names that sit in
another plugin's code, the files copied between plugins, the plugin cycles and missing
dependencies, and the command hooks in `hooks.json`. A baseline file lists the violations that
already exist: only an entry beyond the baseline fails, and the baseline only shrinks.

  python3 plugin_lint.py --plugins DIR [DIR ...] --baseline FILE [--allow FILE] [--update-baseline]
"""

import argparse
import collections
import hashlib
import json
import os
import re
import sys
from pathlib import Path

SKIP_DIRS = {"node_modules", ".git", "__pycache__", "worktrees", ".venv"}
CODE_EXT = {".py", ".ts", ".tsx", ".js", ".mjs", ".sh", ".json", ".ps1", ".cs"}
COPY_EXT = {".py", ".ts", ".tsx", ".js", ".sh", ".json", ".md"}
RESERVED_PREFIXES = ("claude-", "anthropic-", "anthropics-", "cc-plugin-")
MIN_COPY_CHARS = 500
MODEL_WORD = re.compile(r"(?<![\w-])(sonnet|haiku|opus|fable)(?![\w-])|claude-(?:sonnet|haiku|opus|fable)-[\w.-]+", re.IGNORECASE)
MODEL_SKIP_PARTS = {"writing-samples"}
FRONTMATTER_MODEL = re.compile(r"^model:[ \t]*(.*?)[ \t]*$", re.MULTILINE)


def is_plugin_dir(entry):
    if not entry.is_dir():
        return False
    if entry.name.startswith("."):
        return False
    return (entry / ".claude-plugin" / "plugin.json").exists()


def find_plugins(plugin_dirs, ignore=frozenset()):
    found = {}
    for base in plugin_dirs:
        base = Path(base)
        if not base.is_dir():
            continue
        for entry in sorted(base.iterdir()):
            if entry.name in ignore:
                continue
            if is_plugin_dir(entry):
                found[entry.name] = entry
    return found


def declared_dependencies(plugin_dir):
    try:
        data = json.loads((plugin_dir / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    names = []
    for dep in data.get("dependencies") or []:
        name = dep.get("name") if isinstance(dep, dict) else dep
        if isinstance(name, str):
            names.append(name.split("@")[0])
    return names


def walk_files(plugin_dir):
    for dirpath, dirnames, filenames in os.walk(plugin_dir):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if name.endswith((".pyc", ".test.ts", ".test.tsx")):
                continue
            yield Path(dirpath) / name


def prose_form(line, start, end):
    if line[max(0, start - 1):start] in ("`", "/"):
        return True
    return line[end:end + 1] in ("`", "@", "/", ":")


def read_text(path):
    try:
        return path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return ""


def rule_for(path, line, match):
    if path.suffix in CODE_EXT:
        return "name-in-code"
    if path.suffix != ".md":
        return None
    if prose_form(line, match.start(), match.end()):
        return "name-in-prose"
    return None


def name_hits(plugins):
    """(rule, from, to, file) -> count, for each plugin name found in another plugin's files."""
    pattern = re.compile(r"(?<![\w-])(" + "|".join(re.escape(n) for n in sorted(plugins, key=len, reverse=True)) + r")(?![\w-])")
    counts = collections.Counter()
    for name, root in plugins.items():
        for path in walk_files(root):
            for line in read_text(path).splitlines():
                for match in pattern.finditer(line):
                    other = match.group(1)
                    rule = None if other == name else rule_for(path, line, match)
                    if rule:
                        counts[(rule, name, other, str(path.relative_to(root)))] += 1
    return counts


def load_models(root):
    try:
        data = json.loads((root / "models.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def frontmatter_files(root):
    """Agent and skill files of a plugin, with the value of their frontmatter `model:` line (None if absent)."""
    for folder, pattern in (("agents", "*.md"), ("skills", "*/SKILL.md")):
        for path in sorted((root / folder).glob(pattern)):
            text = read_text(path)
            head = text.split("---", 2)[1] if text.startswith("---") and text.count("---") >= 2 else ""
            found = FRONTMATTER_MODEL.search(head)
            yield path, (found.group(1).strip("\"'") if found else None)


def model_hits(plugins):
    """A model named outside models.json, and a frontmatter pin that differs from the plugin's default."""
    counts = collections.Counter()
    for name, root in plugins.items():
        models = load_models(root)
        default = (models or {}).get("default")
        for path, value in frontmatter_files(root):
            if value is not None and value != default:
                counts[("model-pin", name, "", str(path.relative_to(root)))] += 1
        for path in walk_files(root):
            if path.name == "models.json" or path.suffix not in COPY_EXT or MODEL_SKIP_PARTS & set(path.parts):
                continue
            for line in read_text(path).splitlines():
                if line.startswith("model:") and path.suffix == ".md":
                    continue
                if MODEL_WORD.search(line):
                    counts[("model-name", name, "", str(path.relative_to(root)))] += 1
    return counts


def copied_files(plugins):
    seen = collections.defaultdict(list)
    for name, root in plugins.items():
        for path in walk_files(root):
            if path.suffix not in COPY_EXT:
                continue
            text = read_text(path)
            if len(text) > MIN_COPY_CHARS:
                seen[hashlib.md5(text.encode()).hexdigest()].append((name, str(path.relative_to(root))))
    counts = collections.Counter()
    for group in seen.values():
        owners = {n for n, _ in group}
        if len(owners) < 2:
            continue
        for a, rel in group:
            for b in sorted(owners - {a}):
                counts[("copied-file", a, b, rel)] += 1
    return counts


def hook_script(command):
    found = re.findall(r"[\w.-]+\.(?:py|sh|mjs|js|ts|ps1)\b", command)
    if len(set(found)) == 1:
        return found[0]
    return command


def classic_hooks(plugins, allowed):
    counts = collections.Counter()
    for name, root in plugins.items():
        try:
            data = json.loads((root / "hooks" / "hooks.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for groups in (data.get("hooks") or {}).values():
            for group in groups:
                for hook in group.get("hooks") or []:
                    if hook.get("type") != "command":
                        continue
                    script = hook_script(hook.get("command", ""))
                    if (name, script) not in allowed:
                        counts[("classic-hook", name, "", script)] += 1
    return counts


def graph_problems(plugins):
    """Missing dependencies, cycles and reserved names, each a violation with no baseline."""
    problems = []
    edges = {}
    for name, root in plugins.items():
        edges[name] = declared_dependencies(root)
        if name.startswith(RESERVED_PREFIXES):
            problems.append(f"{name}: the name starts with a reserved prefix")
        for dep in edges[name]:
            if dep not in plugins:
                problems.append(f"{name}: declares a dependency on {dep}, which no plugin folder provides")
    state = {}

    def visit(node, trail):
        if state.get(node) == 1:
            problems.append("dependency cycle: " + " -> ".join(trail[trail.index(node):] + [node]))
            return
        if state.get(node) == 2:
            return
        if node not in edges:
            return
        state[node] = 1
        for dep in edges[node]:
            visit(dep, trail + [node])
        state[node] = 2

    for node in edges:
        visit(node, [])
    return problems


def collect(plugin_dirs, allowed=frozenset(), ignore=frozenset(), exempt=()):
    plugins = find_plugins(plugin_dirs, ignore)
    counts = collections.Counter()
    for found in (name_hits(plugins), copied_files(plugins), classic_hooks(plugins, allowed), model_hits(plugins)):
        counts.update(found)
    declared = {name: set(declared_dependencies(root)) for name, root in plugins.items()}
    for key in list(counts):
        rule, a, b, _file = key
        if (a, _file) in exempt:
            del counts[key]
            continue
        if rule == "copied-file":
            continue
        if b in declared.get(a, ()):
            del counts[key]
    return plugins, counts


def load_allowed(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return frozenset()
    return frozenset((h["plugin"], h["script"]) for h in data.get("classic_hooks", []) if h.get("reason"))


def load_ignored(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return frozenset()
    return frozenset(i["plugin"] for i in data.get("ignore_plugins", []) if i.get("reason"))


def load_exempt(path):
    """(plugin, file) -> reason: a declared path whose plugin names are allowed, printed on every run."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return {}
    return {(e["plugin"], e["file"]): e["reason"] for e in data.get("exempt_paths", []) if e.get("reason")}


def load_baseline(path):
    """The baseline as a dict, or None when the file exists and cannot be read."""
    if not Path(path).exists():
        return {}
    try:
        entries = json.loads(Path(path).read_text(encoding="utf-8"))
        return {(e["rule"], e["from"], e["to"], e["file"]): e["count"] for e in entries}
    except (OSError, ValueError, TypeError, KeyError):
        return None


def write_baseline(path, counts):
    entries = [{"rule": r, "from": a, "to": b, "file": f, "count": n} for (r, a, b, f), n in sorted(counts.items())]
    Path(path).write_text(json.dumps(entries, indent=1) + "\n", encoding="utf-8")


def lint(plugin_dirs, baseline_path, allow_path=None):
    """Return (failures, notices). A failure is a violation beyond the baseline."""
    allowed = load_allowed(allow_path) if allow_path else frozenset()
    ignore = load_ignored(allow_path) if allow_path else frozenset()
    exempt = load_exempt(allow_path) if allow_path else {}
    plugins, counts = collect(plugin_dirs, allowed, ignore, exempt)
    baseline = load_baseline(baseline_path)
    failures = list(graph_problems(plugins))
    if baseline is None:
        return failures + [f"the baseline {baseline_path} exists and cannot be read"], []
    for key, n in sorted(counts.items()):
        if n > baseline.get(key, 0):
            rule, a, b, rel = key
            target = f" -> {b}" if b else ""
            failures.append(f"{rule}: {a}{target} in {rel} ({n} now, {baseline.get(key, 0)} allowed)")
    notices = [f"exempt, declared: {plugin} {rel}: {reason}" for (plugin, rel), reason in sorted(exempt.items())]
    notices += [f"baseline entry gone, remove it: {k[0]} {k[1]} {k[2]} {k[3]}" for k in sorted(baseline) if counts.get(k, 0) < baseline[k]]
    return failures, notices


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugins", nargs="+", required=True)
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--allow")
    ap.add_argument("--update-baseline", action="store_true", help="write the baseline from today's violations, never adding to an existing one")
    args = ap.parse_args()
    if args.update_baseline:
        allowed = load_allowed(args.allow) if args.allow else frozenset()
        ignore = load_ignored(args.allow) if args.allow else frozenset()
        exempt = load_exempt(args.allow) if args.allow else {}
        _plugins, counts = collect(args.plugins, allowed, ignore, exempt)
        old = load_baseline(args.baseline)
        if old is None:
            print(f"refusing to write: {args.baseline} exists and cannot be read")
            return 1
        if Path(args.baseline).exists():
            counts = collections.Counter({k: min(n, old[k]) for k, n in counts.items() if k in old})
        write_baseline(args.baseline, counts)
        print(f"baseline holds {sum(counts.values())} violations in {len(counts)} entries")
        return 0
    failures, notices = lint(args.plugins, args.baseline, args.allow)
    for line in failures:
        print("FAIL", line)
    for line in notices:
        print("note", line)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
