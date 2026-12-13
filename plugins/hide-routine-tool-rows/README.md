# hide-routine-tool-rows

Folds every tool call in the transcript to one dim line and hides the output under it. Press ctrl+o to see a row in full.

| Before | After |
|---|---|
| A tool row with its output | `Read: src/app.ts` |
| A failed call with its error | `Bash failed: bun test` |

## Install

```text
/plugin install hide-routine-tool-rows --marketplace codebycarlos/claude-config-public
```

Enable the plugin and it applies to every session. Disable it to get the normal display back.

Details: [what it hides](docs/what-it-hides.md).
