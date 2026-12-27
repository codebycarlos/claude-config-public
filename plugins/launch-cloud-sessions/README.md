# launch-cloud-sessions

Say "do this in the cloud" and Claude starts a cloud session for the task, gives you the link and
reads the answer back.

| Kind | Name | Job |
|---|---|---|
| Skill | `launch-cloud-session` | When and how to send a task, and how to read the answer |
| Script | `launch-cloud-session.py` | Runs `claude --cloud`, which needs a terminal, in a hidden one |

It launches without asking you. If Claude Code asks to upload your local repository, the script
answers yes, including for code that belongs to an employer or client.

An upload can contain all
branches, unpushed commits and uncommitted changes to tracked files, and Claude Code does not ask
again for that repository. [Claude Code's docs](https://code.claude.com/docs/en/claude-code-on-the-web#send-local-repositories-without-github)
list what is left out and which repositories are refused.
It needs a claude.ai login.

## Install

```text
/plugin install launch-cloud-sessions --marketplace <owner>/claude-config-public
```
