# What this setup is for

Every change in this repo serves one of the aims below. A proposed change names the aim it serves
and the aim it could work against.

- **Claude writes like a colleague, and the reader sees only the final version.** A Stop hook
  measures length against a budget per surface, and slopcheck greps the phrasing before the text
  goes out, so the reader sees a draft that has already been fixed.
- **Guidance lives in files, enforcement lives in hooks.** A rule that keeps being broken and that
  a script can check moves into a hook.
- **Every rule has one home.** `CLAUDE.md` is an index with no rules of its own, `plugins/check-writing-rules/WRITING.md`
  holds what binds chat, the `document-style` skill holds document-length rules, the voice file
  holds the user's registers, and slopcheck holds any phrasing a regex can catch.
- **Context goes where the work needs it.** Everything imported with `@` loads on every request,
  so the always-on file carries only the rules that get broken, and the long tail lives in skills
  that use one description line until used.
- **Tokens and money go where the work needs them.** A subagent names its model, the default tier
  is Sonnet at low effort, with Haiku for read-and-report work, and an agent gets 40 tool
  calls.
- **Nothing reaches another person before the user reads it.** A ticket comment, Slack message,
  pull request comment or email is posted only when asked for in those words, and the hook layer
  holds the posting tools for approval.
- **The user's voice stays theirs.** Copy sent under the user's name counts as them, and commits
  carry their name with no agent attribution.
- **A claim carries its evidence.** Every fact comes with the link, the quote, the measurement or
  the file behind it, and a subagent's diff and tool record get read before its summary is
  relayed.
- **The repo is the record, and it matches what runs.** A session-start guard names every file
  whose repo and deployed copies disagree, and no work is left uncommitted.
- **Anything a user of a tool needs ships with that tool, not in this personal setup.** A commit hook
  refuses added text carrying a listed product term, and the list lives in the private half.
- **Anyone can copy it, and the public half names no work.** The public repo carries no employer,
  product, colleague or real ticket key, and every example uses a placeholder.
- **A miss becomes prevention.** When work misses the mark, the session works out why and moves
  the lesson into an instruction file, a skill, a hook, or slopcheck.
- **Long work runs unattended.** A running agent keeps going with the lid shut, the Mac sleeps
  again once the turn ends, and a cap stops a forgotten session running up an invoice or heat.

## Proposing a change

Name the aim the change serves, quote the evidence behind it, and name the aim it could work
against: usually a new always-on rule against context spend, a new guard against the quiet-guard
rule, or a rule restated in a second file against one home per rule. Where a change serves no aim
here, add the aim first or leave the change out.
