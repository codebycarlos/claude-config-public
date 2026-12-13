# Settings and models

## Syncing settings

`scripts/sync-settings.py` copies the live `~/.claude/settings.json` into the private half, minus
keys that move as you work (`model` and `effortLevel`), so a model switch is not a change to review.
It also writes `settings.example.json` for the public repo.

```sh
python3 scripts/sync-settings.py [--example-only]
```

## The public example

`scripts/settings_example.py` decides what the example may carry. It keeps the public
marketplaces and the plugins that come from them or from a public source. It drops a custom theme,
and replaces values such as the voice folder and the bastion user with placeholders.

## App-owned hooks

Desktop apps write their own hook entries into `settings.json` and rewrite them on each launch.
The deploy, the config-mismatch guard and the example ignore them.

A command belongs to an app when it contains a known marker. No marker is built in: all of them come from `app-hook-markers.json` in
the private half, as `{"markers": [...]}`. The same file lists `app_plugin_keys`, the plugin keys
an app switches on itself, `app_marketplaces`, the marketplaces an app owns, which the lint leaves out, and `skip_name_check`, the marketplaces whose plugin names the name check skips.
The public settings example carries only generic content: no marker, no personal environment name and no plugin from outside this repo.

## models.json

Each plugin names its models once, in `models.json` at its root. `default` is the model for its
agents and skills. Frontmatter cannot read a variable, so `scripts/stamp_models.py` writes the
value into each `model:` line.

```sh
python3 scripts/stamp_models.py plugins/some-plugin
python3 scripts/stamp_models.py --check plugins/some-plugin
```

`--check` lists the lines that differ and exits 1 if any do. A model upgrade is one edit to
`models.json` and one run of the script.
