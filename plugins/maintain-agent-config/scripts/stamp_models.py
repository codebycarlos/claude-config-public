#!/usr/bin/env python3
"""Set every agent and skill `model:` line from its plugin's models.json "default".

  python3 stamp_models.py PLUGIN_DIR [PLUGIN_DIR ...]   rewrite the lines
  python3 stamp_models.py --check PLUGIN_DIR ...        list the lines that differ, exit 1 if any

A plugin folder here holds .claude-plugin/plugin.json. models.json sits at its root:
{"default": "<full model id>"}. Frontmatter cannot read a variable, so this is the one place a
model upgrade is made.
"""

import importlib.util
import re
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("plugin_lint", Path(__file__).resolve().parent / "plugin_lint.py")
lint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lint)


def stamp(root, check):
    models = lint.load_models(root)
    problems = []
    for path, value in lint.frontmatter_files(root):
        if value is None:
            continue
        default = (models or {}).get("default")
        if not default:
            problems.append(f"{path}: pins {value} but {root.name} has no models.json default")
        elif value != default:
            problems.append(f"{path}: pins {value}, models.json says {default}")
            if not check:
                text = path.read_text(encoding="utf-8")
                path.write_text(re.sub(r"^model:[ \t]*.*$", f"model: {default}", text, count=1, flags=re.MULTILINE), encoding="utf-8")
    return problems


def main():
    args = sys.argv[1:]
    check = "--check" in args
    roots = [Path(a) for a in args if a != "--check"]
    problems = [p for root in roots for p in stamp(root, check)]
    for line in problems:
        print(("DIFFERS " if check else "stamped ") + line)
    return 1 if (check and problems) else 0


if __name__ == "__main__":
    sys.exit(main())
