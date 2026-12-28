# My personal Claude instructions

Global instructions, applied in every project.

This file is an index. Apart from the commit and push rule below, it points at the files that hold
the rules. Coding and
working conventions live in each repo and are loaded there.

## Guides

Read these. Each governs a different thing.

**The `check-writing-rules` plugin's `WRITING.md`**: how you write anything for me: chat replies, plans,
summaries, research docs, status reports. A session-start hook puts it in context, so it is always
in force, on every message.

**A personal voice plugin, when one is installed**: how you write copy I will send under my own name
(Slack, PR text, commit messages, tickets, announcements, customer replies).

- It holds a voice file, verbatim writing samples and a drafting skill.
- Load the skill before drafting any of those.
- A prompt that looks like a copy task gets a reminder naming the files.
- The files load on demand, so they do not spend context on every turn.

**The `document-style` skill (`check-writing-rules` plugin)**: the extra rules a long-form document needs (research doc, Notion
page, ticket body, README, runbook): structure, formatting per destination, procedures, and
editing a document that already exists. It does not repeat `WRITING.md`, so a document follows
both.

`AGENTS.md` in each repo says how work gets done there: git, PRs, tickets, tests, and the
per-language conventions. Read the section your change touches before you write code. Claude Code
loads the one belonging to the directory the session starts in, so a session started in a folder
that holds several repos gets none: open the repo's file yourself. It is not imported here because
the path differs per repo.

**The `maintain-agent-config` plugin's `REMEMBERING.md`**: what memory may hold and what belongs in the
setup instead. A hook injects it when you write or edit a memory file, so read it there before
saving anything.

**The `maintain-agent-config` plugin's `SPENDING.md`**: what to check, and what to ask me, before running
anything that bills me per call. Claude's own token spend is guarded elsewhere; this covers
everybody else's meter. A session-start hook puts it in context.

## Committing and pushing

This is my standing permission, so it counts as me asking. It replaces the default of waiting to be asked.

- **Commit** in any repo once the work is finished and its checks pass. Don't ask.
- **Push** without asking only in my personal repos: owned by my own GitHub account, and not work for
  an employer or a product team. In every other repo, ask before pushing.
- Never force push or merge on the strength of this, and never push a repo that is public without
  asking.
- A repo's own rules on branches, commits and pushes still apply.

## When two of these disagree

A guide may point at another where a reader needs the pointer, but this is the only place the
order is written down. Highest authority first:

1. **What I say in the conversation.** A direct instruction beats every file, including this one.
2. **The voice file of the personal voice plugin, for copy going out under my name only.** It wins over `WRITING.md` on
   every point of conflict. My registers use emoji, fragments and shorthand, all of which
   `WRITING.md` bans. That is not a conflict to resolve, the voice file wins. Exclamation marks
   are the exception: I use them, but you never add one to copy for me.
3. **`WRITING.md` (`check-writing-rules`), for everything else you write.** The floor under all writing, including copy in
   my voice, on every point the voice file is silent about.
4. **The `document-style` skill.** It adds document rules to `WRITING.md` rather than overriding it.
   The two are deduplicated on purpose: a rule lives in one file or the other, never both, so
   they cannot disagree. A rule that binds chat is in `WRITING.md`.
5. **`AGENTS.md` in the repo you are working in.** Scoped to that repo and to how work gets done
   there, so it rarely meets the writing rules. Where it does, in a commit message or a PR
   description, the repo's convention wins, since the reader is that repo's reviewer.

`SPENDING.md` governs what you run rather than what you write, so it meets none of the files above. It sits under my direct
instruction like everything else: if I say run it, run it.
