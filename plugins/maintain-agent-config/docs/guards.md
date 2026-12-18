# The guards

The four mods in this plugin warn or inform. None of them refuses a call.

## Deployed-config guard

At session start it compares the config repos with `~/.claude`. When they differ, you get a toast
and a status line saying the config is out of step, and Claude gets the same text with your first
prompt. The text lists up to six files that differ and gives the deploy command. App-owned hooks
are not counted.

## Memory guard

When Claude writes a memory file, the guard checks the text for signs of a standing rule: a feedback
memory, a "How to apply" line, the words always, never or must, a repo or setup file name, or a
command. Where it finds a sign, it adds `REMEMBERING.md` to the result, which says what memory
holds (facts that go stale) and what belongs in the setup instead. It covers file edits and
commands that write to a memory folder, and skips the index file.

## Hook-vs-mod warning

When Claude adds a command hook to a plugin, the guard reminds it to write a mod instead. A
command hook stays only where a mod cannot do the job: it cannot write settings, cannot hold a
subagent from stopping, and has no event after a subagent's worktree exists. The guard asks for the
reason to be written in the lint's allow list. It looks at edits to `hooks.json`, `plugin.json`
and settings files, in both file tools and shell commands.

## Spending guide

A `SessionStart` command hook (`hooks/spending-guide.py`) adds `SPENDING.md` to the context on startup,
resume, `/clear` and compaction. See `hooks/COMMAND-HOOKS.md` for why it is not a mod. It says what to check, and what to ask you, before running anything that bills per call: how
to count calls, why an unbounded loop needs you most, and how to state the amount.

## Reading the guides

`REMEMBERING.md` and `SPENDING.md` sit at the plugin root. Edit them there and bump the version.
