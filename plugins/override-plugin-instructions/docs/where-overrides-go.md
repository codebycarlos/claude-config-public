# Where overrides go

An override adds text to a skill or agent in another plugin. The shared plugin is never edited.

## The three scopes

| Scope | File |
|---|---|
| Plugin | `<plugin root>/overrides/<plugin>/skills/<skill>/SKILL.md` and `.../agents/<agent>.md` |
| Project, committed | `<project>/.claude/plugin-instructions/<plugin>/skills/<skill>/SKILL.md` and `.../agents/<agent>.md` |
| Local, not committed | the same project folder, `SKILL.local.md` and `<agent>.local.md` |

- `<plugin root>` is any enabled plugin that has an `overrides/` folder. A team ships its overrides this way, as a plugin of data.
- A plugin that a domain declaration lists under `plugins` adds its overrides only to sessions started in that domain's folders. The fence plugin answers this through its `owns` tool. A plugin no declaration lists, and a setup with no fence plugin, adds them in every folder.
- A plugin that is installed but disabled adds nothing. When it holds overrides for the skill or agent being started and no enabled plugin supplies any, the skill text or agent prompt gets one line naming the plugin, and the same line appears as a toast. A switched-off data plugin is then not mistaken for no override. A plugin that is not installed cannot be seen, so it gets no warning.
- `<project>` is `$CLAUDE_PROJECT_DIR` if set, else the folder Claude started in.
- `<plugin>` is the name of the plugin being added to, for example `team-reviews`.

Add this line to the repo's `.gitignore` so local files stay out of commits:

```
.claude/plugin-instructions/**/*.local.md
```

The text is sent in the order plugin, project, local, from the widest scope to the narrowest. A skill or agent with no file gets nothing.

## Trust

- Project files come from the repo and carry the same trust as its `CLAUDE.md`.
- A project or local file that is a symbolic link is skipped, and so is one inside a linked folder.
- A local file that git tracks came from the repo, and it is labelled as a repo file.

## When the text arrives

| Event | What is added |
|---|---|
| A skill loads, typed as `/<plugin>:<skill>`, run by Claude, or preloaded by an agent | The skill's files, at the end of the skill's own text |
| An agent starts | The agent's files, ahead of the task it is given |

Because the text rides with the skill, it comes back whenever the skill's own text does, and it is added each time the skill loads.

A name matches exactly, case included. `plugin:skill` matches only that plugin. A skill name with no plugin prefix uses the plugin that owns the skill. Where no plugin owns it, the name matches only when one plugin folder holds it.

## When a file cannot be read

- A skill still runs, without the text, and a toast says so.
- An agent is not started. The refusal names the agent. This is deliberate: an agent that should carry an instruction never runs without it.

## Dead overrides

A plugin that ships overrides can check them. The setup doctor fails when an `overrides/` file names a skill or agent its plugin no longer has.

## Known gap

When Claude reads a `SKILL.md` file directly with the Read tool, instead of running the skill, it gets no additions.
