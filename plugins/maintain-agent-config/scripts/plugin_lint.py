#!/usr/bin/env python3
"""Lint for coupling between plugins and for classic hooks.

A plugin may name another plugin only through a `dependencies` entry in its own plugin.json, and a
plugin should use a mod where the engine allows one. This script finds the plugin names that sit in
another plugin's code, the files copied between plugins, the plugin cycles and missing
dependencies, and the command hooks in `hooks.json`. A baseline file lists the violations that
already exist: only an entry beyond the baseline fails, and the baseline only shrinks.

With `--layers FILE` it also holds the layer rule: a layers file maps each marketplace name to a rank,
and nothing may point to a marketplace of the same or a higher rank than its own, by a dependency or by
name. The ranks are data the outermost layer supplies, so this script names no marketplace.

  python3 plugin_lint.py --plugins DIR [DIR ...] --baseline FILE [--allow FILE] [--layers FILE] [--update-baseline]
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
EVERYDAY_WORDS = Path(__file__).with_name("everyday-words.txt")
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


def duplicate_names(plugin_dirs, ignore=frozenset()):
    """One failure per plugin name found in two marketplaces: find_plugins keeps only the last, so the first goes unlinted."""
    seen = {}
    for base in plugin_dirs:
        base = Path(base)
        if not base.is_dir():
            continue
        for entry in sorted(base.iterdir()):
            if entry.name not in ignore and is_plugin_dir(entry):
                seen.setdefault(entry.name, []).append(entry)
    return [f"duplicate-name: {name} is in {' and '.join(str(e.parent) for e in paths)}; keep one, since the lint can read only one of them"
            for name, paths in sorted(seen.items()) if len({e.resolve() for e in paths}) > 1]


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


def parse_refs(dependencies):
    refs = []
    for dep in dependencies or []:
        name = dep.get("name") if isinstance(dep, dict) else dep
        if isinstance(name, str):
            plugin, _, market = name.partition("@")
            refs.append((plugin, market or None))
    return refs


def dependency_refs(plugin_dir):
    """(plugin name, marketplace or None) for each dependency in a plugin's plugin.json."""
    try:
        data = json.loads((plugin_dir / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return parse_refs(data.get("dependencies"))


def marketplace_dependency_refs(plugin_dir):
    """The same, from the plugin's entry in its marketplace.json, which can declare dependencies too."""
    refs = []
    for entry in marketplace_file(plugin_dir.parent).get("plugins") or []:
        if isinstance(entry, dict) and entry.get("name") == plugin_dir.name:
            refs += parse_refs(entry.get("dependencies"))
    return refs


def marketplace_file(base):
    try:
        return json.loads((Path(base) / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def load_layers(path):
    """marketplace -> rank, or None when the file exists and cannot be read."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return {name: int(rank) for name, rank in (data.get("layers") or data).items()}
    except (OSError, ValueError, TypeError, AttributeError):
        return None


def layer_problems(plugins, ranks):
    """Failures with no baseline: an unranked marketplace, or a dependency that points outward or sideways."""
    problems = []
    seen_bases = {}
    for name, root in plugins.items():
        base = root.parent
        seen_bases[base] = marketplace_file(base).get("name")
        mine = seen_bases[base]
        if mine not in ranks:
            problems.append(f"layer-unranked: {name} sits in marketplace {mine!r}, which has no rank in the layers file")
            continue
        for plugin, market in dependency_refs(root) + marketplace_dependency_refs(root):
            if market is None and plugin in plugins and plugins[plugin].parent != base:
                home = marketplace_file(plugins[plugin].parent).get("name")
                problems.append(f"layer-bare: {name} depends on {plugin} with no marketplace, and {plugin} lives in {home!r}, not in {mine!r}; write it as {plugin}@{home}")
                market = home
            target = market or mine
            if target not in ranks:
                problems.append(f"layer-unranked: {name} depends on {plugin}@{target}, and {target!r} has no rank in the layers file")
            elif target != mine and ranks[target] >= ranks[mine]:
                problems.append(f"layer-outward: {name} (rank {ranks[mine]}) depends on {plugin}@{target} (rank {ranks[target]}); a dependency may only point to a lower rank, so move the shared part inward or drop the dependency")
    for base, mine in seen_bases.items():
        if mine not in ranks:
            continue
        for target in marketplace_file(base).get("allowCrossMarketplaceDependenciesOn") or []:
            if target in ranks and target != mine and ranks[target] >= ranks[mine]:
                problems.append(f"layer-outward: marketplace {mine} (rank {ranks[mine]}) allows dependencies on {target} (rank {ranks[target]}), which is not a lower rank")
    return problems


LAYER_RULES = ("layer-name", "layer-path")
PATH_SUFFIXES = ("repo", "dir", "root", "home", "path", "folder")


def norm(text):
    """Lower case with _ read as -, so CLAUDE_CONFIG_TOP and claude-config-top are one name. The length never changes."""
    return text.lower().replace("_", "-")


def unit_names(root):
    """Skill folder names and agent file names of a plugin."""
    names = {entry.parent.name for entry in (root / "skills").glob("*/SKILL.md")}
    names |= {entry.stem for entry in (root / "agents").glob("*.md")}
    return names


def everyday_words():
    """The most common English words, one per line in everyday-words.txt."""
    return frozenset(EVERYDAY_WORDS.read_text(encoding="utf-8").split())


def reference_pattern(word, owners, code):
    """Matches an everyday word only where it is written as the name of a skill or agent: `word`, /word,
    plugin:word, skills/word, word@market, "the word skill" or skill: "word". In code a bare /word is a path or a
    regex, so there it counts only right after a quote and with nothing following it."""
    name = re.escape(word)
    plugin = "(?:" + "|".join(re.escape(norm(o)) for o in sorted(owners)) + ")"
    start, end = r"(?<![\w-])", r"(?![\w-])"
    forms = [
        rf"{start}{plugin}[:/](?:skills/|agents/)?{name}{end}",
        rf"`/?{name}`",
        rf"{start}(?:skills|agents)/{name}{end}",
        rf"{start}[\"'*]*/?{name}[\"'*]*\s+skills?{end}",
        rf"{start}skills?[\"']?\s*[:=]?\s*\[?\s*[\"']{name}[\"']",
        rf"{start}{name}@[\w-]",
        rf"[\"'`]/{name}(?![\w/.-])" if code else rf"(?<![\w./~-])/{name}(?![\w/.-])",
    ]
    return re.compile("|".join(forms))


def marketplace_words(market):
    """A marketplace's own name, and the env or variable names built from its short form (TOP_REPO for claude-config-top)."""
    words = {market}
    short = market.split("claude-config-", 1)[1] if market.startswith("claude-config-") else ""
    if short:
        words |= {f"{short}-{suffix}" for suffix in PATH_SUFFIXES}
    return words


def repo_root(base):
    """The repo that holds a marketplace folder: the nearest ancestor with a .git, else the folder itself."""
    for folder in [Path(base).resolve()] + list(Path(base).resolve().parents):
        if (folder / ".git").exists():
            return folder
    return Path(base).resolve()


def path_forms(root):
    """The absolute folder, and the same folder written from the home directory."""
    forms = {str(root)}
    try:
        rel = root.relative_to(Path.home().resolve())
    except ValueError:
        return forms
    return forms | {f"~/{rel}", f"$HOME/{rel}", f"${{HOME}}/{rel}"}


def layer_names(plugins, ranks, generic=frozenset()):
    """(rule, plugin or marketplace, name, file) -> count, for each file that names a marketplace, plugin, skill or
    agent of the same or a higher rank than its own, or the repo folder of such a marketplace. Each marketplace.json
    is read too, under the marketplace's own name."""
    counts = collections.Counter()
    name_of = {root.parent: marketplace_file(root.parent).get("name") for root in plugins.values()}
    bases = {market: base for base, market in name_of.items()}
    skip = {norm(g) for g in generic}
    common = everyday_words()
    for mine in sorted(m for m in bases if m in ranks):
        outer_markets = [m for m, r in ranks.items() if m != mine and r >= ranks[mine]]
        outer = [n for n, root in plugins.items() if ranks.get(name_of[root.parent], 0) >= ranks[mine] and name_of[root.parent] != mine]
        inner_units = set()
        for root in plugins.values():
            if ranks.get(name_of[root.parent], 99) < ranks[mine] or name_of[root.parent] == mine:
                inner_units |= unit_names(root)
        units = set().union(*(unit_names(plugins[n]) for n in outer)) - inner_units if outer else set()
        words = set().union(*(marketplace_words(m) for m in outer_markets)) | set(outer) | units
        everyday = {u for u in units if norm(u) in common} - set(outer)
        words = {norm(w) for w in words - everyday if w} - skip
        owners = {u: [n for n in outer if u in unit_names(plugins[n])] for u in everyday if norm(u) not in skip}
        references = {code: [(norm(u), reference_pattern(norm(u), names, code)) for u, names in sorted(owners.items())] for code in (True, False)}
        pattern = re.compile(r"(?<![\w-])(" + "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True)) + r")(?![\w-])") if words else None
        folders = {m: path_forms(repo_root(bases[m])) for m in outer_markets if m in bases}
        scans = [(name, root, path, str(path.relative_to(root))) for name, root in plugins.items() if name_of[root.parent] == mine
                 for path in walk_files(root, tests=True)]
        market_file = bases[mine] / ".claude-plugin" / "marketplace.json"
        scans.append((mine, bases[mine], market_file, ".claude-plugin/marketplace.json"))
        for owner, _root, path, rel in scans:
            for line in read_text(path).splitlines():
                if pattern:
                    for match in pattern.finditer(norm(line)):
                        counts[("layer-name", owner, match.group(1), rel)] += 1
                for word, reference in references[path.suffix in CODE_EXT]:
                    counts[("layer-name", owner, word, rel)] += len(reference.findall(norm(line)))
                for market, forms in folders.items():
                    if any(form in line for form in forms):
                        counts[("layer-path", owner, market, rel)] += 1
    return +counts


def walk_files(plugin_dir, tests=False):
    """Every file of a plugin the lint reads. A deployed plugin ships its test files, so the layer
    check passes tests=True; the other rules leave tests out because a test names its subject."""
    skipped = (".pyc",) if tests else (".pyc", ".test.ts", ".test.tsx")
    for dirpath, dirnames, filenames in os.walk(plugin_dir):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if name.endswith(skipped):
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
    """A model named outside models.json, and a frontmatter pin that models.json does not list."""
    counts = collections.Counter()
    for name, root in plugins.items():
        models = load_models(root)
        listed = {(models or {}).get("default"), *(models or {}).get("aliases", [])}
        for path, value in frontmatter_files(root):
            if value is not None and value not in listed:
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


def collect(plugin_dirs, allowed=frozenset(), ignore=frozenset(), exempt=(), ranks=None, generic=frozenset(), optional=()):
    plugins = find_plugins(plugin_dirs, ignore)
    counts = collections.Counter()
    for found in (name_hits(plugins), copied_files(plugins), classic_hooks(plugins, allowed), model_hits(plugins)):
        counts.update(found)
    if ranks:
        counts.update(layer_names(plugins, ranks, generic))
    declared = {name: set(declared_dependencies(root)) for name, root in plugins.items()}
    for key in list(counts):
        rule, a, b, _file = key
        if (a, _file) in exempt and rule not in LAYER_RULES:
            del counts[key]
            continue
        if rule == "copied-file" or rule in LAYER_RULES:
            continue
        if b in declared.get(a, ()) or (a, b) in optional:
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


def load_generic(path):
    """Skill and agent names that are everyday words, which the layer check leaves alone."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return frozenset()
    return frozenset(n for n in data.get("generic_names", []) if isinstance(n, str))


def load_exempt(path):
    """(plugin, file) -> reason: a declared path whose plugin names are allowed, printed on every run."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return {}
    return {(e["plugin"], e["file"]): e["reason"] for e in data.get("exempt_paths", []) if e.get("reason")}


def load_optional(path):
    """(plugin, other) -> reason: a plugin that works with another when it is installed and runs without it."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return {}
    return {(e["plugin"], e["uses"]): e["reason"] for e in data.get("optional_dependencies", []) if e.get("reason")}


def hook_scripts(plugin_dir):
    try:
        data = json.loads((plugin_dir / "hooks" / "hooks.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    return {hook_script(hook.get("command", "")) for groups in (data.get("hooks") or {}).values()
            for group in groups for hook in group.get("hooks") or [] if hook.get("type") == "command"}


def unused_allow_entries(allow_path, plugin_dirs):
    """Failures for allow entries that match nothing: the plugin is gone, or it has no such command hook, file or name."""
    try:
        data = json.loads(Path(allow_path).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return []
    plugins = find_plugins(plugin_dirs)
    notices = []
    for entry in data.get("classic_hooks", []):
        root = plugins.get(entry.get("plugin"))
        if root is None or entry.get("script") not in hook_scripts(root):
            notices.append(f"allow-unused: allow entry matches nothing, remove it: classic_hooks {entry.get('plugin')} {entry.get('script')}")
    for entry in data.get("exempt_paths", []):
        root = plugins.get(entry.get("plugin"))
        if root is None or not (root / str(entry.get("file"))).is_file():
            notices.append(f"allow-unused: allow entry matches nothing, remove it: exempt_paths {entry.get('plugin')} {entry.get('file')}")
    for entry in data.get("optional_dependencies", []):
        if entry.get("plugin") not in plugins or entry.get("uses") not in plugins:
            notices.append(f"allow-unused: allow entry matches nothing, remove it: optional_dependencies {entry.get('plugin')} {entry.get('uses')}")
    for entry in data.get("ignore_plugins", []):
        if entry.get("plugin") not in plugins:
            notices.append(f"allow-unused: allow entry matches nothing, remove it: ignore_plugins {entry.get('plugin')}")
    return notices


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


def lint(plugin_dirs, baseline_path, allow_path=None, layers_path=None):
    """Return (failures, notices). A failure is a violation beyond the baseline."""
    allowed = load_allowed(allow_path) if allow_path else frozenset()
    ignore = load_ignored(allow_path) if allow_path else frozenset()
    exempt = load_exempt(allow_path) if allow_path else {}
    optional = load_optional(allow_path) if allow_path else {}
    ranks = load_layers(layers_path) if layers_path else None
    if layers_path and ranks is None:
        return [f"the layers file {layers_path} cannot be read"], []
    generic = load_generic(allow_path) if allow_path else frozenset()
    plugins, counts = collect(plugin_dirs, allowed, ignore, exempt, ranks, generic, optional)
    baseline = load_baseline(baseline_path)
    failures = duplicate_names(plugin_dirs, ignore) + list(graph_problems(plugins))
    if ranks:
        failures += layer_problems(plugins, ranks)
    if baseline is None:
        return failures + [f"the baseline {baseline_path} exists and cannot be read"], []
    for key, n in sorted(counts.items()):
        if n > baseline.get(key, 0):
            rule, a, b, rel = key
            target = f" -> {b}" if b else ""
            failures.append(f"{rule}: {a}{target} in {rel} ({n} now, {baseline.get(key, 0)} allowed)")
    notices = [f"exempt, declared: {plugin} {rel}: {reason}" for (plugin, rel), reason in sorted(exempt.items())]
    notices += [f"optional, declared: {plugin} uses {other}: {reason}" for (plugin, other), reason in sorted(optional.items())]
    failures += unused_allow_entries(allow_path, plugin_dirs) if allow_path else []
    notices += [f"baseline entry gone, remove it: {k[0]} {k[1]} {k[2]} {k[3]}" for k in sorted(baseline) if counts.get(k, 0) < baseline[k]]
    return failures, notices


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugins", nargs="+", required=True)
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--allow")
    ap.add_argument("--layers", help="a JSON file mapping each marketplace name to a rank; nothing may point to the same or a higher rank")
    ap.add_argument("--update-baseline", action="store_true", help="write the baseline from today's violations, never adding to an existing one")
    args = ap.parse_args()
    if args.update_baseline:
        allowed = load_allowed(args.allow) if args.allow else frozenset()
        ignore = load_ignored(args.allow) if args.allow else frozenset()
        exempt = load_exempt(args.allow) if args.allow else {}
        optional = load_optional(args.allow) if args.allow else {}
        ranks = load_layers(args.layers) if args.layers else None
        generic = load_generic(args.allow) if args.allow else frozenset()
        _plugins, counts = collect(args.plugins, allowed, ignore, exempt, ranks, generic, optional)
        old = load_baseline(args.baseline)
        if old is None:
            print(f"refusing to write: {args.baseline} exists and cannot be read")
            return 1
        if Path(args.baseline).exists():
            counts = collections.Counter({k: min(n, old[k]) for k, n in counts.items() if k in old})
        write_baseline(args.baseline, counts)
        print(f"baseline holds {sum(counts.values())} violations in {len(counts)} entries")
        return 0
    failures, notices = lint(args.plugins, args.baseline, args.allow, args.layers)
    for line in failures:
        print("FAIL", line)
    for line in notices:
        print("note", line)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
