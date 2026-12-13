# The diagnostic

`scripts/diagnose-chrome-connection.py` is read-only until you pass `--fix`. It never quits Chrome
or the desktop app.

## Findings

Each line reads `LEVEL | what | fix`, with the levels `FAIL`, `WARN` and `INFO`.

| Finding | Meaning |
|---|---|
| Chrome is not running | Open Chrome normally and wait 10 seconds. Only you can do this |
| Only an automation instance of Chrome is running | The extension is off in a temporary profile. Open Chrome normally |
| Claude Code's native-messaging manifest is missing | Run `/chrome` in the session to reinstall it |
| Both the desktop app and Claude Code register a native host | The desktop app's host can win the connection |
| Only the desktop app's helper is running | The extension talks to the wrong helper |
| The desktop app is running | It re-creates its manifest and helper, so quit it if the clash returns |
| No native-host process is running | The extension starts one on load: reload it at `chrome://extensions` or restart Chrome |
| Account mismatch | The helper, the desktop app or the extension is signed in to a different account than this session |

The script also prints the account this session is signed in to, because the extension must use
the same one. Only you can check the extension side.

## What `--fix` changes

`--fix` applies only reversible steps:

- renames the desktop app's native-messaging manifest, adding the suffix `.off-for-claude-code`
- stops the desktop app's stray helper process
- points the Claude Code helper script at this session's config folder, keeping a `.bak` copy

It ends with a `Tried:` summary of what it did.

## Undo

Rename the manifest back, removing the suffix, or restore the `.bak` file.

## What is left for you

Reload the extension at `chrome://extensions` or quit and reopen Chrome, check the extension is
signed in to the printed account, and open Chrome normally if only an automation instance runs.
After you confirm, Claude calls `tabs_context_mcp` with `createIfEmpty: true` once. If that fails,
it stops and reports.
