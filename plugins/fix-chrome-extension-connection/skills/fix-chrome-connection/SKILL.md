---
name: fix-chrome-connection
description: Diagnoses and fixes a Claude in Chrome connection that fails ("Browser extension is not connected", empty browser list, tools missing, wrong account), and says exactly what is left for the user. Use when any mcp__claude-in-chrome tool fails to connect, when the user asks to fix Chrome, or before the second retry of a failed connection.
metadata:
  version: "1.0.0"
---

# Fix a Claude in Chrome connection

Do not retry the tool before the diagnostic.

1. Diagnose: `python3 -I "${CLAUDE_PLUGIN_ROOT}/scripts/diagnose-chrome-connection.py"`.
2. Apply the reversible fixes: `python3 -I "${CLAUDE_PLUGIN_ROOT}/scripts/diagnose-chrome-connection.py" --fix`. Rename the manifest back, or restore the `.bak` file, to undo a change.
3. Report in a line starting "Tried:" what it changed, then ask only for what is the user's:
   - Reload the extension at `chrome://extensions`, or quit and reopen Chrome (never do this for them).
   - Check the extension is signed in to the account the diagnostic printed for this session.
   - Open Chrome normally if only an automation instance is running.
4. After they confirm, call `tabs_context_mcp` with `createIfEmpty: true` once. If it still fails, stop and report; do not loop.

Other known failures, each with its fix, come from the plugin's `tool.call` mod: a missing tab group (`createIfEmpty: true`), output hidden as `[BLOCKED: Cookie/query string data]`, the "Leave site?" dialog (wait 15 s, never `force: true`), blocked sites (a social site is often one, claude.ai Settings and Plugins), and tools called before their schemas load (one ToolSearch call).
