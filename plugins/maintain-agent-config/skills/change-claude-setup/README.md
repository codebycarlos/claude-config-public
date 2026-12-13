# change-claude-setup

Walks Claude through changing a Claude Code setup that lives in git: where each file lives, how to deploy a change so it loads, and what to do when the repo and the live copy differ.

## What it adds

| Part | What it covers |
|---|---|
| Where files live | Which repo owns a file, and why the live config folder is output and never a source |
| Making a change | Edit in the repo, bump the version, deploy, restart, commit and push |
| Out-of-step guard | What each guard message means and which one needs a decision from you |
| Adding things | A plugin, skill, mod, agent, hook or a new check for outgoing copy, each with its naming rules |

## Install

The skill ships with the plugin:

```text
/plugin install maintain-agent-config --marketplace codebycarlos/claude-config-public
```

## Try it

```text
Add a skill to my config repo that summarises a pull request.
```

Claude loads the skill, edits the file in the repo, bumps the versions, deploys and tells you to restart.

## Guides

- [A change in five steps](docs/a-change-in-five-steps.md): the order, what to bump and how to read the out-of-step guard.

The full rules are in [`SKILL.md`](SKILL.md).
