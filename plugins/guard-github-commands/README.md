# guard-github-commands

Guards for git and GitHub work: commits, branches, pushes, merges and pull request text.

## What it adds

| Guard | What it does |
|---|---|
| Push guard | Refuses a merge where the domain says so, and pushes that empty or strand a branch |
| Command guards | Block or rewrite risky `git` and `gh` commands |
| Product name guard | Refuses a push to a public setup repo when the new commits name a product that a domain declares. It reads the names from the installed domain fence, and does nothing without one |
| Kill guard | Refuses a `kill`, `pkill` or `killall` that would close an app, macOS, the terminal or a Claude session. The refusal names the safe command, and `KILL_ANYWAY=1` in the command lets it through |
| PR text guards | Check descriptions and commit messages before they go out |
| Stranded-work check | Warns about uncommitted work when you switch branch |

## Install

```text
/plugin install guard-github-commands --marketplace <owner>/claude-config-public
```

## Try it

The `why-this-change` command is on the Bash tool's `PATH` while the plugin is enabled. It lists whitespace and move-only changes in a diff:

```sh
why-this-change main HEAD
```

`scripts/check-stack.py` checks a pull request stack.

## Guides

- [Policy](docs/policy.md): the rules a domain declares and what each one does.
- [Switches](docs/switches.md): the environment switches.
