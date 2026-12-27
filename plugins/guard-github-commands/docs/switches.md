# Switches

A switch is an environment variable that lifts one guard for the session. Each rule a domain declares has its own entry here, and [Policy](policy.md) lists the rules.

| Variable | Effect for the session |
|---|---|
| `CLAUDE_ALLOW_MERGE=1` | Lets an agent run `gh pr merge` where the domain refuses it |
| `CLAUDE_OWN_REPO=1` | Tells the push guard the remote is yours. It refuses a merge in a repo it does not recognise as yours, so set this in a repo you own under another account or organisation |
| `CLAUDE_ALLOW_TICKET_KEYS=1` | Lets a commit message carry a ticket key where the domain refuses them |
| `CLAUDE_ALLOW_NEW_COMMIT=1` | Lets a commit stand on its own where the guard says it belongs in an earlier commit of the branch |
| `CLAUDE_ALLOW_BRANCH_SWITCH=1` | Lets a branch switch run with uncommitted work in the checkout |
| `CLAUDE_ALLOW_REPO_GIT_IDENTITY=1` | Lets a command write the repo's git identity |
| `CLAUDE_ALLOW_UNCHECKED_HASH=1`, `CLAUDE_ALLOW_EMPTYING_PUSH=1`, `CLAUDE_ALLOW_STRANDING_PUSH=1`, `CLAUDE_ALLOW_LEAKING_PUSH=1` | Lifts the matching push check |
| `CLAUDE_ALLOW_PRODUCT_NAMES=1` | Lets a push put another domain's product name into a public setup repo. It works in front of the command too |
| `CLAUDE_SKIP_ESLINT_PUSH_GUARD=1` | Skips the lint run before a push |
| `CLAUDE_SKIP_WHY_THIS_CHANGE=1` | Skips the whitespace and move-only report before a push |
| `CLAUDE_ATTRIBUTION_PEOPLE` | Comma-separated names whose reported positions on a pull request need a link and a quote. Empty by default |
| `CLAUDE_ATTRIBUTION_MAP` | Path of a file of `login = Full Name` lines that adds names to that list. Empty by default |

`KILL_ANYWAY=1` is written in the command itself. It lets that one command close an app, the terminal or a Claude session. The guard reads kills written in the command. It cannot see one inside a script file, or a PID read from a file.

The push guard's cases are in `hooks/git-push-guard/push.test.tsx`.
