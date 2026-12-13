# Setup

## The voice folder

The voice layer of the check compares a draft to verbatim writing samples. It reads them from the
folder in the `WRITING_VOICE_DIR` environment variable, which holds `writing-samples/`,
`WRITING-SAMPLES.md` and `WRITING-AS-ME.md`. Without the variable it falls back to `~/.claude`. When the voice layer
cannot run, the report says why and the rule layers still run.

## The writing guide

`WRITING.md` is the always-on guide. It covers who reads a reply and how long they have, what
belongs in a reply, how to state claims, how a reply reads and the checks to run before it goes out. Edit it in the repo and bump the plugin version, so the installed copy updates.

## Switches

| Variable | Effect |
|---|---|
| `CLAUDE_SKIP_WRITING_CHECKS=1` | Skips the critic stamp, the phrase check and the length budget |

## Tests

```sh
claude plugin test plugins/check-writing-rules
python3 plugins/check-writing-rules/tests/test-wall-of-text.py
```
