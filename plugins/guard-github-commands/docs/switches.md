# Switches and the merge rule

## The merge rule

`gh pr merge` never runs from an agent. Code approval is not QA sign-off, and merging destroys the review app QA runs against. The push guard enforces it.

Override for one session: `CLAUDE_ALLOW_MERGE=1`.

## Switches

| Variable | Effect for the session |
|---|---|
| `CLAUDE_ALLOW_MERGE=1` | Lets an agent run `gh pr merge` |
| `CLAUDE_OWN_REPO=1` | Tells the push guard the remote is yours. It refuses a merge in a repo it does not recognise as yours, because the owner decides merges, so set this in a repo you own under another account or organisation |
| `CLAUDE_ALLOW_TICKET_KEYS=1` | Lets a commit message carry a ticket key |

The push guard's cases are in `tests/test-push-guard.py`.
