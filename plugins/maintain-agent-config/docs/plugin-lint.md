# Plugin lint

`scripts/plugin_lint.py` finds coupling between plugins, and command hooks that could be mods.

```sh
python3 scripts/plugin_lint.py --plugins plugins/ ../other-repo/plugins \
  --baseline lint-baseline.json --allow lint-allow.json --layers layers.json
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
| duplicate name | One plugin name in two marketplaces, since the lint can read only one of them |

## Layers

With `--layers`, the lint also holds the [layer rule](architecture.md): nothing points to a marketplace of the same or a higher rank than its own. The file maps each marketplace to a rank, lowest innermost:

```json
{ "layers": { "core-market": 1, "domain-market": 2, "personal-market": 3 } }
```

| Rule | Finds |
|---|---|
| `layer-outward` | A dependency, or an allowed cross-marketplace dependency, that points to the same or a higher rank. It has no baseline |
| `layer-unranked` | A marketplace the layers file does not list. It has no baseline |
| `layer-name` | A file, test files included, that names a marketplace or plugin of the same or a higher rank. It counts against the baseline |

A dependency counts when it sits in a plugin's `plugin.json` or in its entry in `marketplace.json`. Fix `layer-outward` by moving the shared part inward or dropping the dependency. Fix `layer-name` by removing the name. Without `--layers` none of these run.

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

An entry that matches nothing, because its plugin, script or file is gone, prints a note asking you to remove it. Prefer removing the name to adding an exemption.
