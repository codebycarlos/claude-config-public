# guard-github-commands

Guards for git and GitHub work: commits, branches, pushes, merges and pull request text.

| Guard | What it does |
|---|---|
| Push guard | Refuses a merge from an agent, and force pushes without a lease |
| Command guards | Block or rewrite risky `git` and `gh` commands |
| PR text guards | Check descriptions and commit messages before they go out |
| Stranded-work check | Warns about uncommitted work when you switch branch |

Scripts: `scripts/check-stack.py` checks a pull request stack. The `why-this-change` command, on the Bash tool's `PATH` while the plugin is enabled, lists whitespace and move-only changes in a diff: `why-this-change <base> HEAD`.

Details: [`docs/switches.md`](docs/switches.md) has the merge rule and the environment switches.
