# Write an override

Your text is added to the skill, so it does not replace it. If your file contradicts the shared instructions, Claude has to pick one. Write additions, or open the line with "Instead of X, do Y". Write for Claude, keep it short, and include only what the shared copy lacks.

## Rules that are not about one skill

Claude Code has built-in files for these. Use a user-level `~/.claude/CLAUDE.md` for every project, or a `CLAUDE.local.md` at a repo root for one repo. [The memory page](https://code.claude.com/docs/en/memory) says these files are concatenated, so one does not override another.

## Examples

For a pull-request skill, saved as `overrides/manage-team-pull-requests/skills/manage-pull-requests/SKILL.md`:

```md
My additions to this skill:

- Before opening a pull request, run the repo's linter and fix every warning.
- Open pull requests as drafts. I mark them ready for review myself.
- Put the ticket key at the start of the pull request title.
```

For the `adversarial-reviewer` agent in `team-reviews`, saved as `overrides/team-reviews/agents/adversarial-reviewer.md`:

```md
My additions:

- Run the repo's test command and read the result before you judge the tests.
- Lead the report with the single most serious finding, then list the rest.
```
