# Reading a failure

Exit status 1 means at least one check failed. A skipped check needed something this machine lacks, so it does not count.

## By group

| Group | A failure means | First step |
|---|---|---|
| `deploy` | The repo, the live copy or the two settings files disagree, or a file sits untracked | Fix in the repo, deploy, commit, push |
| `hooks` | A hook points nowhere, a name breaks the naming rule, an installed copy differs from its folder, or a plugin fails validation | Bump the plugin `version`, deploy, restart |
| `writing` | The slop check fails its own test, or an instruction file carries a confirmed hit | Read the ledger line, which names the next layer |
| `machine` | Wrong account, a daemon not loaded, or a `node_modules` above a checkout | Each line names the path or process |

## Clean-up failures

Two `hooks` checks find leftovers the deploy never removes. Each failure prints the command that clears it.

| Failure | Cause | Clear it |
|---|---|---|
| The plugin cache keeps old version folders | Each deploy installs a new version beside the old ones | Remove the old folders once no session runs them |
| `installed_plugins.json` names a gone plugin or an old version | A plugin was removed or renamed | `claude plugin uninstall <name>@<marketplace>` |

Report the failures as the script groups them. Ask before deleting a folder, and never pick a side for a "both edited" file.
