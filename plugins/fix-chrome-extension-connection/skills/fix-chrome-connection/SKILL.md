---
name: fix-chrome-connection
description: Diagnoses and fixes a Claude in Chrome connection that fails ("Browser extension is not connected", empty browser list, tools missing, wrong account), applies the reversible fixes itself, and says exactly what is left for the author. Use when any mcp__claude-in-chrome tool fails to connect, when the author asks to fix Chrome, or before the second retry of a failed connection.
metadata:
  version: "1.0.0"
---

# Fix a Claude in Chrome connection

Run the diagnostic first, on the first failure. Do not retry the tool before it.

1. Diagnose: `python3 -I "${CLAUDE_PLUGIN_ROOT}/scripts/diagnose-chrome-connection.py"`. Each line is `LEVEL | finding | fix`.
2. Apply the reversible fixes without asking: `python3 -I "${CLAUDE_PLUGIN_ROOT}/scripts/diagnose-chrome-connection.py" --fix`. It renames the desktop app's manifest, stops the desktop app's stray helper, and points Claude Code's helper at this session's config folder. Rename the manifest back, or restore the `.bak` file, to undo a change.
3. Report in a line starting "Tried:" what it changed, then ask only for what is the author's:
   - Reload the extension at `chrome://extensions`, or quit and reopen Chrome (never do this for them).
   - Check the extension is signed in to the account the diagnostic printed for this session.
   - Open Chrome normally if only an automation instance is running.
4. After they confirm, call `tabs_context_mcp` with `createIfEmpty: true` once. If it still fails, stop and report; do not loop.

An account mismatch is the usual silent cause: the same "not connected" text appears whether the extension is signed in to another account or a different host holds the connection, so print the session account every time.

Other known failures, each with its fix, come from the PostToolUse hook: a missing tab group (`createIfEmpty: true`), output hidden as `[BLOCKED: Cookie/query string data]`, the "Leave site?" dialog (wait 15 s, never `force: true`), blocked sites (reddit.com, claude.ai Settings and Plugins), and tools called before their schemas load (one ToolSearch call).
