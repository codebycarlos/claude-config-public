# Reply checks

These mods act on what Claude says to you, as opposed to copy that leaves the session.

## Reply guard

Before a final answer is shown, the guard runs three checks. A refused reply goes back to Claude
with the reason, and Claude writes it again. The guard retries twice at most, and a crash in a
check lets the reply through.

- **Length.** Each kind of request has a word budget, shown below. The guard reads your last request to pick the kind. A reply goes back when it passes 2.5 times its budget, or 3 times across the whole turn. A chat reply to you is never sent back.
- **Drafts.** A copy-paste draft in a reply is run through slopcheck. A draft is a fenced block opened by four or more backticks, or a run of quoted lines. Ordinary text and triple-backtick code are not checked.
- **Extra guards.** Other plugins can list reply-check scripts in `hooks/reply-guards.json`. This plugin's own list is empty.

| Request kind | Words |
|---|---|
| Slack | 105 |
| review comment | 120 |
| chat | 195 |
| ticket | 195 |
| pull request | 650 |
| document | 1560 |

## Concision warning

After Claude writes or edits a text file (Markdown, text or reStructuredText) of 120 words or
more, a small model reads it and names sentences to drop: padding, restated points, summaries and
wrap-ups.

It skips reference files such as guides, memory, changelogs and licences. A file is checked twice
at most in a burst, with a 15-minute cooldown. The result comes back as a message in the session,
and a failed check leaves the edit alone. `models.json` names the model.

## Ticket-key follow-up

When an answer names a ticket key with no title beside it, such as `ABC-123` alone, the mod sends
a follow-up asking Claude to add the title. Keys inside code, links and fences are ignored.

## /copy-draft

`/copy-draft` copies the last quoted or fenced draft from the session to the clipboard.

| Flag | Effect |
|---|---|
| `--back N` | Use the Nth draft back |
| `--print` | Show the draft instead of copying |

## Writing guide

A `SessionStart` command hook (`hooks/writing-guide.py`) adds `WRITING.md` to the context on startup,
resume, `/clear` and compaction. See `hooks/COMMAND-HOOKS.md` for why it is not a mod.
