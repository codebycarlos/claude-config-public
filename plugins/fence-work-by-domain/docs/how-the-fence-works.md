# How the fence works

## Which domain a session belongs to

The guard starts from the folder the session began in and asks each declared domain whether it owns it, by folder, by the main checkout of a worktree, or by the `origin` of the repo.

- **One domain owns it:** that domain applies, and every other declaration becomes its fence.
- **Two own it:** the higher `precedence` applies. A tie is refused, because the data is ambiguous.
- **None owns it:** nothing is guarded, unless a declaration sets `deny_unowned_start`. Then writes are refused, except to scratch and from a `neutral_starts` folder.

## What it checks

The guard looks at calls that can write: the file tools, `Bash`, and connector calls whose name says write, such as `save_issue`. Reads pass.

- **Files:** a write is allowed inside the domain's folders and repos, and in scratch. Anywhere else crosses the fence.
- **Commands:** the guard reads the command, follows `cd`, redirects, `cp`, `mv`, `tee`, `git`, `gh` and similar, and checks each place it would write.
- **Connectors:** a write to a connector the domain does not own, and has not listed as neutral, crosses the fence.
- **Text:** a commit message, a pull request title or body, a branch name or a tag that carries another domain's term is refused when the target repo belongs to a different domain, to none, or to one the guard cannot identify.

## Asking and refusing

Who made the call decides what happens when it crosses the fence:

| Caller | Result |
|---|---|
| The main session | You are asked in the engine's permission dialog, which names the tool, the path or command, and the domain. |
| A subagent | The call is refused at once, and you are not asked. |
| The main session of a `-p` run | The call is refused, because nobody can be asked. |

A subagent is never asked about because the engine holds an asked call until someone answers. It has no time limit and does not tell the guard whether you saw the dialog, so a background agent would stay blocked for as long as the dialog went unanswered.

The refusal a subagent reads names the rule the call hit and says that only this one call is blocked. It tells the agent to carry on with its other work and to list the exact call (tool, path or command) in its final report, so the main session can run it or you can approve it there.

A call another plugin issues through `$.tool.call` is refused, because the engine turns every ask on such a call into an allow.

Set `CLAUDE_DOMAIN_OVERRIDE=1` in a session's environment to let it through without asking.

## What fails closed

The guard holds back every call that writes, by the same rule (the main session asks, a subagent is refused at once), when:

- the installed plugins list or the settings cannot be read,
- a `domain.json` exists and cannot be parsed, or lists no folder,
- no enabled plugin declares a domain,
- two domains own the start folder at the same precedence.

A call that writes nothing still runs in each of these cases, because a read cannot cross a fence.

When the guard itself throws, the call is refused for every caller.
