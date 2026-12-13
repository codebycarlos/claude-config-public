# Command hooks in writing

Every hook in this plugin is a TypeScript mod. `hooks/hooks.json` holds no `"type": "command"` entry.

The writing guide reaches the session as a `prompt.compose` section (`hooks/writing-context/`), which
stays in the prompt after `/clear`, compaction and resume.
