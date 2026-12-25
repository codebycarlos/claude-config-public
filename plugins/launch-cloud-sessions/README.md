# launch-cloud-sessions

Say "do this in the cloud" and Claude starts a cloud session for the task, gives you the link and
reads the answer back.

| Kind | Name | Job |
|---|---|---|
| Skill | `launch-cloud-session` | When and how to send a task, and what needs your approval |
| Script | `launch-cloud-session.py` | Runs `claude --cloud`, which needs a terminal, in a hidden one |

It stops and asks before sending a repository you do not own, or uploading a local folder.
It needs `gh` signed in and a claude.ai login.

## Install

```text
/plugin install launch-cloud-sessions --marketplace <owner>/claude-config-public
```
