# override-plugin-instructions

Adds your own instructions to a skill or agent in another plugin, without forking it. The shared plugin keeps its text, and yours arrives with it when the skill or agent runs.

## What it adds

| Scope | Folder | Who sees it |
|---|---|---|
| Plugin | an `overrides/` folder at the root of any enabled plugin | Everyone who installs that plugin |
| Project | `<project>/.claude/plugin-instructions/` | Everyone who clones the repo |
| Local | the same folder, as `SKILL.local.md` or `<agent>.local.md` | You, in this repo |

A plugin that a domain declaration lists in its `plugins` adds its `overrides/` folder only to sessions started in that domain's folders. A plugin no declaration lists, or a setup without the fence plugin, adds it everywhere.

Inside each folder the path is `<plugin>/skills/<skill>/SKILL.md` or `<plugin>/agents/<agent>.md`.

## Install

```text
/plugin install override-plugin-instructions --marketplace <owner>/claude-config-public
```

It is a mod, so a session loads it with the plugin and there is nothing else to set up.

## Try it

An override is a short Markdown file named for the skill or agent it adds to. For the `team-reviews` skill, it sits at `overrides/team-reviews/skills/team-reviews/SKILL.md`:

```md
- Open pull requests as drafts. I mark them ready for review myself.
- Put the ticket key at the start of the pull request title.
```

## Guides

- [Where overrides go](docs/where-overrides-go.md): the scopes, the file names, when the text arrives and how it is checked.
- [Write an override](docs/write-an-override.md): how to word one, with two examples.
