# launch-cloud-sessions

Say "do this in the cloud" and Claude starts a cloud session for the task, gives you the link and
reads the answer back.

| Kind | Name | Job |
|---|---|---|
| Skill | `launch-cloud-session` | When and how to send a task, and how to read the answer |
| Script | `launch-cloud-session.py` | Runs `claude --cloud`, which needs a terminal, in a hidden one |

It sends any GitHub repository without asking. Claude Code's own upload prompt is left for you.
It needs a claude.ai login.

## Install

```text
/plugin install launch-cloud-sessions --marketplace <owner>/claude-config-public
```
