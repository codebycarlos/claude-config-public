# Command hooks in check-writing-rules

Every hook in this plugin is a TypeScript mod except the one below. It is a `"type": "command"` entry
in `hooks/hooks.json`.

## SessionStart: `writing-guide.py`

- **Runs:** `python3 -S hooks/writing-guide.py`, with no matcher, so it fires on startup, resume, clear and
  compact. It prints `WRITING.md` with the plugin root filled in as `additionalContext`.
- **Why a mod cannot do it:** a `prompt.compose` section is the natural fit, but the org plan's built-in
  security plugin sits outermost and bypasses every user-tier plugin's `prompt.compose` mod, so the
  section never reached the model.
- **What would move it:** the built-in plugin no longer bypassing user-tier `prompt.compose` mods. Then
  restore the mod, which put `WRITING.md` in the system prompt, and drop this hook.
