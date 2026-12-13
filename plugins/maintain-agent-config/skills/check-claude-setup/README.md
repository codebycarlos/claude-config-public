# check-claude-setup

Runs the health check over a Claude Code setup and explains what each failure means.

## What it adds

| Part | What it covers |
|---|---|
| The run | `setup-doctor.py` in full, quiet, or limited to some groups |
| Reading a failure | What each group's failure means and the first thing to do |
| Skipped checks | A check whose prerequisite is missing is skipped, not failed |

## Install

The skill ships with the plugin:

```text
/plugin install maintain-agent-config --marketplace codebycarlos/claude-config-public
```

## Try it

```text
Is my setup healthy?
```

Claude runs the check in a forked context and reports the failures grouped as the script prints them.

## Guides

- [Reading a failure](docs/reading-a-failure.md): each failure by group, with the cache and installed-entry checks that need a clean-up.

The full rules are in [`SKILL.md`](SKILL.md).
