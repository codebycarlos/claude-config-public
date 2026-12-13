# Plugin lint

`scripts/plugin_lint.py` finds coupling between plugins, and command hooks that could be mods.

```sh
python3 scripts/plugin_lint.py --plugins plugins/ ../other-repo/plugins \
  --baseline lint-baseline.json --allow lint-allow.json
```

## Rules

A plugin may name another plugin only through a `dependencies` entry in its own `plugin.json`.

| Rule | Finds |
|---|---|
| `name-in-code` | A plugin name inside another plugin's code |
| `name-in-prose` | A plugin name inside another plugin's text |
| `copied-file` | A file copied between plugins |
| `classic-hook` | A command hook in `hooks.json` |
| missing dependency | A plugin names another with no dependency entry |
| cycle | Plugins that depend on each other in a loop |
| reserved prefix | A plugin name starting with a reserved prefix |
| `model-name` | A model name in a plugin file, outside `models.json` |
| `model-pin` | An agent or skill `model:` line that differs from `models.json` |

## The baseline

The baseline lists violations that already exist. Only an entry beyond the baseline fails, and the
baseline only shrinks: `--update-baseline` never adds to an existing one, and it refuses to write
when the file cannot be read.

## The allow list

`--allow` reads a JSON file with three keys.

| Key | Meaning |
|---|---|
| `classic_hooks` | Command hooks that must stay, each with a reason |
| `ignore_plugins` | Plugins the lint skips |
| `exempt_paths` | Files that may name a plugin, each with a reason, such as a table that documents where plugins live |

Prefer removing the name to adding an exemption.
