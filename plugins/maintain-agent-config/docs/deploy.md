# Deploying

`scripts/deploy-config.py` brings the config repos and `~/.claude` into step.

```sh
python3 scripts/deploy-config.py            # copy what is safe, report the rest
python3 scripts/deploy-config.py --dry-run  # say what it would do
python3 scripts/deploy-config.py --force    # also overwrite local edits
```

## What is copied

Instruction files, writing samples, hook files, settings, keybindings and the identity file go to
`~/.claude`. A file is copied only when it is
safe: it is not deployed yet, or the deployed copy matches what `HEAD` says, so the repo is strictly
ahead. Anything else is left alone and printed for you to merge. `--force` copies those too, and
discards the deployed version.

## What is not copied

Skills, agents, hooks and mods ship as plugins. The deploy registers the marketplaces named in
`settings.json` and installs or updates every enabled plugin. An installed copy changes only when
`version` in `.claude-plugin/plugin.json` changes, so bump it with every change.

Files owned by a desktop app, such as hook entries the app writes into `settings.json`, are never
compared or removed. See [Settings and models](settings-and-models.md).

## Removing a file or plugin

A running session keeps calling the hook paths it loaded at startup, so removal has a fixed order:

1. Stop tracking the file, or remove the plugin from the marketplace and from `enabledPlugins`.
2. Deploy.
3. Restart every session.
4. Delete the files.

Deleting first breaks any session that still calls them.

## Retiring old deploy files

`scripts/retire-old-deploy-files.py` moves files in `~/.claude/hooks`, `scripts` and `lib` that
nothing deploys or calls any more into `~/.claude/backups/retired-<time>/`. It refuses while a
session older than the change is open, and `--dry-run` lists the files and the sessions in the way.

## Afterwards

The deploy runs the [health check](health-check.md) at the end.
