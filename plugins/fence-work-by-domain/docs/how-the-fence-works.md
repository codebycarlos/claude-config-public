# How the fence works

## Which domain a session belongs to

The guard starts from the folder the session began in and asks each declared domain whether it owns it, by folder, by the main checkout of a worktree, or by the `origin` of the repo.

- **One domain owns it:** that domain applies, and every other declaration becomes its fence.
- **Two own it:** the higher `precedence` applies. A tie is refused, because the data is ambiguous.
- **None owns it:** nothing is guarded, unless a declaration sets `deny_unowned_start`. Then writes are refused, except to scratch and from a `neutral_starts` folder.

## What it checks

The guard looks at calls that can write: the file tools, `Bash`, and connector calls whose name says write, such as `save_issue`. Reads pass.

- **Files:** a write is allowed inside the domain's folders and repos, and in scratch. Anywhere else asks you first.
- **Commands:** the guard reads the command, follows `cd`, redirects, `cp`, `mv`, `tee`, `git`, `gh` and similar, and checks each place it would write.
- **Connectors:** a write to a connector the domain does not own, and has not listed as neutral, asks you first.
- **Text:** a commit message, a pull request title or body, a branch name or a tag that carries another domain's term is refused when the target repo belongs to a different domain, to none, or to one the guard cannot identify.

## Asking and refusing

A call that crosses the fence is put to you in the engine's permission dialog. The dialog names the tool, the path or command, and the domain. The main session and a subagent are treated alike.

If you refuse, or the session cannot ask (a `-p` run), the agent reads a refusal that says what the rule is and that it covers one call, not the task. It carries on with the rest of the work and lists the blocked call (tool, path or command, what it would change) in its final report, so the main session can run it.

A call another plugin issues through `$.tool.call` is refused, because the engine turns every ask on such a call into an allow.

Set `CLAUDE_DOMAIN_OVERRIDE=1` in a session's environment to let it through without asking.

## What fails closed

The guard asks instead of passing when:

- the installed plugins list or the settings cannot be read,
- a `domain.json` exists and cannot be parsed, or lists no folder,
- no enabled plugin declares a domain,
- two domains own the start folder at the same precedence, or
- the guard itself throws.
