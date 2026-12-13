# maintain-agent-config

Everything for changing and checking a Claude Code setup that lives in git. It deploys the config
repos into `~/.claude` without overwriting your edits, runs a health check that turns past
mistakes into pass or fail conditions, and lints plugins for coupling. Its guards warn when memory
holds a rule, when a command hook could be a mod, and when the live config no longer matches the repo.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Skill | `change-claude-setup` | Where every file lives, how to deploy a change so it loads, what to do when repo and live copy differ |
| Skill | `check-claude-setup` | Runs the health check and explains each failure |
| Scripts | `deploy-config.py`, `setup-doctor.py`, `plugin_lint.py`, `sync-settings.py` and more | See the guides |
| Mods | deployed-config guard, memory guard, hook-vs-mod warning, spending guide | Warn or inform, and never block |

## Install

```text
/plugin install maintain-agent-config --marketplace codebycarlos/claude-config-public
```

## Try it

```sh
python3 plugins/maintain-agent-config/scripts/deploy-config.py --dry-run
python3 plugins/maintain-agent-config/scripts/setup-doctor.py --quiet
```

The first lists what a deploy would copy. The second prints the checks that failed or were
skipped, and exits 1 when any failed.

## Guides

- [Deploying](docs/deploy.md): what the deploy copies, what it never touches, and the order for removing a plugin.
- [The health check](docs/health-check.md): the check groups and how a skipped check differs from a failed one.
- [Architecture](docs/architecture.md): the layers, the rule that dependencies point inward, and how the lint holds it.
- [Plugin lint](docs/plugin-lint.md): the coupling and layer rules, the baseline and the allow list.
- [Settings and models](docs/settings-and-models.md): syncing settings, the public example and `models.json`.
- [The guards](docs/guards.md): the four mods and the two guides they carry.
- [A rules data plugin](docs/rules-data-plugin.md): how to ship rules with their own matcher, and how a consumer reaches it.
