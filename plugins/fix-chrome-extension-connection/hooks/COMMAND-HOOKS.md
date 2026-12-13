# Command hooks in fix-chrome-extension-connection

Every hook in this plugin is a `"type": "command"` entry in `hooks/hooks.json`.

## PostToolUse and PostToolUseFailure: `chrome-failure-context.py`

- **Runs:** `python3 -S hooks/chrome-failure-context.py` after any `mcp__claude-in-chrome__*` tool. It matches known failure text and adds the fix to context. For "Browser extension is not connected" it runs `scripts/diagnose-chrome-connection.py` first.
- **Why a mod cannot do it:** the diagnostic spawns processes and reads the file system, and a command hook can add `additionalContext` to a tool result.
- **What would move it:** a mod hook on tool results that can add context.
