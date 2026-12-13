# guard-github-commands

Guards for git and GitHub work: commits, branches, pushes, merges and pull request text.

## What it adds

| Guard | What it does |
|---|---|
| Push guard | Refuses a merge from an agent, and force pushes without a lease |
| Command guards | Block or rewrite risky `git` and `gh` commands |
| PR text guards | Check descriptions and commit messages before they go out |
| Stranded-work check | Warns about uncommitted work when you switch branch |

## Install

```text
/plugin install guard-github-commands --marketplace codebycarlos/claude-config-public
```

## Try it

The `why-this-change` command is on the Bash tool's `PATH` while the plugin is enabled. It lists whitespace and move-only changes in a diff:

```sh
why-this-change main HEAD
```

`scripts/check-stack.py` checks a pull request stack.

## Guides

- [Switches](docs/switches.md): the merge rule and the environment switches.
