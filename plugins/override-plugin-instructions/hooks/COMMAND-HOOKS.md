# Command hooks in override-plugin-instructions

Every hook in this plugin is a TypeScript mod except the one below. It is a `"type": "command"` entry
in `hooks/hooks.json`.

## PostToolUse, matcher `Skill`: `skill-overrides.py`

- **Runs:** `python3 -S hooks/skill-overrides.py`. When Claude runs a skill through the Skill tool, it looks
  the skill up in the plugin and project override folders and prints the labelled text as
  `additionalContext`, which reaches Claude right after the skill's own text.
- **Why a mod cannot do it:** the `skill.prompt` mod is the natural fit, but the org plan's built-in security
  plugin sits outermost and bypasses every user-tier plugin's `skill.prompt` mod, so the text never
  reached the model.
- **What it cannot reach:** a skill the user types as `/<plugin>:<skill>`, and a skill an agent preloads,
  never pass through the Skill tool, so they get no overrides. The domain check reads each enabled
  plugin's `domain.json` and matches the start folder against its `folders` alone: a domain that owns a
  checkout only by `repos` leaves the plugin's overrides out.
- **What would move it:** the built-in plugin no longer bypassing user-tier `skill.prompt` mods. Then
  restore the `skill.prompt` handler in `register.tsx` and drop this hook.
