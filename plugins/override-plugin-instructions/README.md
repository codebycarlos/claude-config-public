# override-plugin-instructions

Adds your own instructions to a skill or agent in another plugin, without forking it. The shared plugin keeps its text, and yours arrives with it when the skill or agent runs.

## What an override looks like

An override is a short Markdown file named for the skill or agent it adds to. For the `team-reviews` skill, it sits at `overrides/team-reviews/skills/team-reviews/SKILL.md`:

```md
- Open pull requests as drafts. I mark them ready for review myself.
- Put the ticket key at the start of the pull request title.
```

## Where overrides live

| Scope | Folder | Who sees it |
|---|---|---|
| Plugin | an `overrides/` folder at the root of any enabled plugin | Everyone who installs that plugin |
| Project | `<project>/.claude/plugin-instructions/` | Everyone who clones the repo |
| Local | the same folder, as `SKILL.local.md` or `<agent>.local.md` | You, in this repo |

Inside each folder the path is `<plugin>/skills/<skill>/SKILL.md` or `<plugin>/agents/<agent>.md`.

## Guides

- [Where overrides go](docs/where-overrides-go.md): the scopes, the file names, when the text arrives and how it is checked.
- [Write an override](docs/write-an-override.md): how to word one, with two examples.

## Needs

Nothing to install. It is a mod, so a session loads it with the plugin.
