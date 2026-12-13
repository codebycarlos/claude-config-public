# A change in five steps

A change committed to a config repo does nothing until it is deployed, and a plugin's installed copy changes only when its `version` changes.

1. Edit the file in the repo, never in the live config folder. The deploy guard refuses a direct write there.
2. Bump the versions.
3. Deploy with `python3 plugins/maintain-agent-config/scripts/deploy-config.py`. Never copy the tree by hand.
4. Restart the session. Skills, hooks and instruction files load at startup.
5. Commit and push in the same turn, since a staged edit blocks the next deploy.

## What to bump

| Change | Bump |
|---|---|
| A fix inside a skill | The skill's `metadata.version`, patch number |
| New behaviour in a skill | The skill's `metadata.version`, minor number |
| A change that breaks how a skill is used | The skill's `metadata.version`, major number |
| Anything in a plugin | `version` in `.claude-plugin/plugin.json` |

## When the guard says the config is out of step

| Message | What to do |
|---|---|
| In the repo, never deployed, or the repo copy is behind | Run the deploy |
| Edited in the repo, neither committed nor deployed | Deploy to try it, commit when it is right |
| Both copies have been edited separately | Show the difference and ask. Do not pick a side |

`--force` discards the deployed version, so use it only for a setup fix you have just committed.
