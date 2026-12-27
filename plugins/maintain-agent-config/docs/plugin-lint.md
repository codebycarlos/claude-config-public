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
| `model-pin` | An agent or skill `model:` line that is neither the `default` nor one of the `aliases` in `models.json` |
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
| `layer-name` | A file, test files and each `marketplace.json` included, that names a marketplace, plugin, skill or agent of the same or a higher rank. Case and `_` against `-` do not matter, so `CLAUDE_CONFIG_TOP` matches `claude-config-top`, and so does a variable such as `TOP_REPO`. It counts against the baseline |
| `layer-path` | A file that holds the absolute folder of an outer marketplace's repo, with or without the plugin name |

A dependency counts when it sits in a plugin's `plugin.json` or in its entry in `marketplace.json`. Fix `layer-outward` by moving the shared part inward or dropping the dependency. Fix `layer-name` by removing the name. Without `--layers` none of these run.

A one-word skill or agent name can also be an ordinary English word, such as `garden`. When the word is in `scripts/everyday-words.txt`, `layer-name` counts it only where it is written as a name: in backticks, as `/garden`, as `plugin:garden`, as a `skills/` or `agents/` path, or next to the word "skill". Every other name counts wherever it appears as a whole word, one-word names included.

## The baseline

The baseline lists violations that already exist. Only an entry beyond the baseline fails, and the
baseline only shrinks: `--update-baseline` never adds to an existing one, and it refuses to write
when the file cannot be read.

## The allow list

`--allow` reads a JSON file with five keys.

| Key | Meaning |
|---|---|
| `classic_hooks` | Command hooks that must stay, each with a reason |
| `ignore_plugins` | Plugins the lint skips |
| `exempt_paths` | Files that may name a plugin, each with a reason, such as a table that documents where plugins live |
| `optional_dependencies` | A plugin that works with another when it is installed and runs without it, each with a reason. `plugin` may then name `uses` anywhere |
| `generic_names` | Skill and agent names that `layer-name` leaves alone altogether |

An entry that matches nothing, because its plugin, script or file is gone, fails with `allow-unused`, so a stale entry cannot stay. Prefer removing the name to adding an exemption.
