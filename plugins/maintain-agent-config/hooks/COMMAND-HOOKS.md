# Command hooks in maintain-agent-config

Every hook in this plugin is a TypeScript mod. `hooks/hooks.json` holds no `"type": "command"` entry.

The spending guide reaches the session as a `prompt.compose` section (`hooks/spending-context/`),
and stays in the prompt after `/clear`, compaction and resume.
