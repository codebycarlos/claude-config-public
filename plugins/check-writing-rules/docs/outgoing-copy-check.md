# Slopcheck and the outgoing-copy guard

Slopcheck checks a draft against the writing rules. The guard runs it on copy before the copy
leaves the session, and refuses a draft that has a confirmed hit.

## The check

`hooks/lib/slopcheck.py --for <destination> <file>` reads a file, or `-` for stdin. The destination
picks the rules. `chat` runs the confirmed rules only. The others add the rules that matter for
text other people read: `slack`, `commit`, `pr`, `ticket`, `doc`, `notion` and `setup`.

The report has three parts:

- **Confirmed hits** are rule matches to fix. The first line counts them, so read that line first.
- **Watchlist** entries are words to look at. They never fail a draft.
- **Style measures** compare sentence length, commas and similar numbers with the author's own samples, when the samples exist. A draft under 40 words skips the voice layer.

The check is also a model tool named `slopcheck`:

| Input | Meaning |
|---|---|
| `text` or `file` | The draft, or the absolute path of a file holding it. Give exactly one |
| `for` | The destination. The default is `chat` |
| `mode` | `report` (the full report), `outward` (the first private-setup hit as one line) or `confirmed` (the first confirmed hit as one JSON line) |

## The guard

The guard looks at calls that send text out: shell commands that make a commit or a pull request,
Slack, Gmail, Linear, Notion comment and Asana tools, and pages published as artifacts. For each
piece of copy it checks, in this order:

1. **Confirmed hits.** A hit refuses the call and names the fix. For a pull request edit, only the new lines are checked.
2. **Word ceiling.** Each destination has a limit.
3. **Critic stamp.** Outgoing copy needs a stamp from the `writing-critic` agent. The stamp is a hash of the text with whitespace collapsed, so any edit after the pass needs a new pass.

| Destination | Ceiling in words |
|---|---|
| commit | 105 |
| review comment | 156 |
| Slack | 260 |
| ticket | 260 |
| customer message | 325 |
| pull request | 1625 |
| document | 2340 |

A refusal for length says how many words to remove. A commit in the configuration repo itself is
checked as chat text and skips the stamp, and a review that is still pending skips it too. A command
whose message body sits in a file the guard cannot read is refused, with the reason.

Stamps live in the plugin's own store. `hooks/lib/critic-stamp.py add <file>` records one and
`check <file>` tests one. Only the critic agent should add stamps.

## Overrides

| Override | Effect |
|---|---|
| `CLAUDE_SKIP_WRITING_CHECKS=1` | Skips every check in the guard for the session |
| the same variable before one command | Skips the checks for that command |
| `CLAUDE_ALLOW_LONG_EMISSION=1` | Lets one piece of copy pass the word ceiling |

## When the guard cannot run

The guard lets a call through when its own script fails or times out. A refusal always names the
rule and the fix.

## Changing the rules

One confirmed rule bans every way of saying a check was only a read: the reading verbs (read, reviewing, inspecting, scanning, tracing) after from, by, on, after, based on, only or just, in front of a code object, plus `static analysis` and `by inspection`. The fix is to run it, or to name the file and line and say what it shows. The cases are in `tests/test-slopcheck-read-claims.py`.

The phrase rules and their replacements live in `hooks/lib/slopcheck.py`. `--test` runs every
rule against the author's samples before a rule ships, and a rule that fires on real writing does
not ship. `SLOPCHECK-SOURCES.md` lists where each rule comes from and under which licence.
