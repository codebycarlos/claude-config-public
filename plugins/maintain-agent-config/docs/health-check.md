# The health check

`scripts/setup-doctor.py` turns each mistake this setup has made once into a condition a script can
decide. Run it after a deploy and whenever the setup feels off.

```sh
python3 scripts/setup-doctor.py             # every check, one line each
python3 scripts/setup-doctor.py --quiet     # failures and skips only
python3 scripts/setup-doctor.py --only hooks writing
```

The exit status is 1 when any check fails, so a deploy script can stop on it. A leftover the deploy never removes, such as an old plugin version folder in the cache or an old copy of a moved file, fails too, and the failure prints the command that clears it.

## Groups

| Group | What it checks |
|---|---|
| `deploy` | Repo and `~/.claude` agree, nothing sits untracked where the deploy cannot see it, both repos are pushed, the settings example matches the settings, and every path the instruction files name exists |
| `hooks` | Every hook points at a file that exists, every command hook says why it is not a mod, agents pin a model, names follow the rules, enabled plugins match the marketplaces, installed copies match their source, no installed entry or cache folder is left for a gone plugin or an old version, the two `settings.json` files enable the same plugins, every enabled plugin has its dependencies enabled and none depends outward, and `claude plugin validate` passes |
| `writing` | The voice folder is set, the word and phrase check passes its own false-positive test, and the instruction files carry no confirmed hit |
| `machine` | The CLI is signed in to the expected account, daemons are loaded, and no `node_modules` sits above a checkout |

## Skipped and failed

A check whose prerequisite is missing on this machine, such as no private half or no daemons
folder, is skipped and not failed, so the same script works on a colleague's copy.

## Options

| Option | Meaning |
|---|---|
| `--config-dir` | The Claude config folder. Default `~/.claude` |
| `--repo` | The public checkout |
| `--private` | The private half. Defaults to the sibling folder |
| `--account` | The email the CLI should be signed in as |

## Adding a check

Write a function in `setup-doctor.py` decorated with `@check("<group>", "<what must hold>")` that
returns a list of problems. Raise `Skip` when the prerequisite is missing.
