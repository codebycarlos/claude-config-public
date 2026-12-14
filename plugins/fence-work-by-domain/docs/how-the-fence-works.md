# How the fence works

## Which domain a session belongs to

The guard starts from the folder the session began in and asks each declared domain whether it owns it, by folder, by the main checkout of a worktree, or by the `origin` of the repo.

- **One domain owns it:** that domain applies, and every other declaration becomes its fence.
- **Two own it:** the higher `precedence` applies. With a tie, the domain with the longest matching folder applies, then the one declared first, and the guard says so once.
- **None owns it:** nothing is guarded unless a declaration sets `deny_unowned_start: true`. Then writes carry a warning, except to the session's own start folder, to a shared `neutral_starts` folder and to shared scratch. A shared declaration cannot set the flag, and no domain's scratch or neutral starts apply. Nothing is blocked.
- **Nothing declared:** no plugin declares a domain, so nothing is guarded.

## What it checks

The guard looks at calls that can write: the file tools, `Bash`, and connector calls whose name says write, such as `save_issue`. Reads pass.

- **Files:** a write is allowed inside the domain's folders and repos, and in scratch. Anywhere else crosses the fence.
- **Commands:** the guard reads the command, follows `cd`, redirects, `cp`, `mv`, `tee`, `git`, `gh` and similar, and checks each place it would write.
- **Connectors:** a write to a connector the domain does not own, and has not listed as neutral, crosses the fence.
- **Text:** a commit message, a pull request title or body, a branch name or a tag that carries another domain's term carries a warning when the target repo belongs to a different domain, to none, or to one the guard cannot identify.

## What the agent reads

A call that crosses the fence runs. The agent reads a warning after its result, whoever made the call:

> Domain guard: this Write call writes outside the zeta domain this session started in: /path/file. Nothing was blocked. If that was not intended, undo it and keep the work inside the domain; otherwise say so in your report.

The warning rides on the result of the call as context, so it reaches the main session and a subagent alike. Nothing is asked, because an asked call waits for a person with no time limit, and a background agent would stay blocked on a dialog you may not see.

A call another plugin issues through `$.tool.call` shows its issuer no context, so a crossing one of those is refused with a plain reason. That holds in every case that carries a warning for a session's own calls: a write outside the domain, a session started in no domain, and declarations the guard cannot read. A plugin call that only reads, or writes inside the domain or scratch, runs.

A call whose path or command is not text (a number, a list, a missing field) has nothing to check, so it carries no warning and is not refused.

Set `CLAUDE_DOMAIN_OVERRIDE=1` in a session's environment to turn the warnings off for it.

## When the guard cannot tell

Every call that writes carries a warning saying the guard could not check it, when the installed plugins list or the settings cannot be read.

One `domain.json` that cannot be read or lists no folder is left out and reported once, and the other declarations still apply.

A call that writes nothing still runs in that case, because a read cannot cross a fence.

When the guard itself throws, that one call is refused, and the reason tells the agent to carry on and list the call in its report. A crashed guard is not a prompt, so it stays a refusal.

## The results

| Session started in | A write to | Result |
|---|---|---|
| `~/Code/acme` | a file or repo `acme` owns | no warning |
| `~/Code/acme` | a file or repo `zeta` owns | runs, with a warning |
| `~/Code/acme` | a commit, pull request, branch or tag carrying a `zeta` term, aimed at a repo `zeta` does not own | the same |
| a folder no domain owns | anything outside the start folder and shared scratch | runs, with a warning only when a declaration sets `deny_unowned_start` to `true` |

When the installed plugins list or the settings cannot be read, every call that writes carries a warning saying the guard could not check it. A call that only reads carries none. A call another plugin issues through `$.tool.call` shows its issuer no warning, so a crossing one is refused.
