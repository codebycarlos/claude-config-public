# fix-chrome-extension-connection

Finds out why the Claude in Chrome extension is not connected and fixes what can be fixed safely.
When a Chrome tool fails with "Browser extension is not connected", a mod runs the diagnostic and
tells Claude what to try, then Claude asks you only for what only you can do.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Skill | `fix-chrome-connection` | The steps: diagnose, apply the reversible fixes, report, then ask |
| Script | `scripts/diagnose-chrome-connection.py` | The diagnostic, with `--fix` for the safe repairs |
| Mod | Chrome tool advice | Adds the diagnosis to a failed connection and a fix to eight other known errors |

## Install

```text
/plugin install fix-chrome-extension-connection --marketplace codebycarlos/claude-config-public
```

## Try it

```sh
python3 -I scripts/diagnose-chrome-connection.py
```

It prints one finding per line as `LEVEL | what | fix`, for example a `FAIL` when only the desktop
app's helper is running. Add `--fix` to apply the reversible repairs.

## Guides

- [The diagnostic](docs/diagnostic.md): each finding, what `--fix` changes and how to undo it.
- [Known errors](docs/known-errors.md): the other Chrome tool errors the mod answers.
