# hide-routine-tool-rows

Folds every tool call in the transcript to one dim line and hides the output under it. Press ctrl+o to see a row in full.

## What it adds

| Before | After |
|---|---|
| A tool row with its output | `Read: src/app.ts` |
| A failed call with its error | `Bash failed: bun test` |

## Install

```text
/plugin install hide-routine-tool-rows --marketplace codebycarlos/claude-config-public
```

## Try it

Enable the plugin and it applies to every session. Disable it to get the normal display back.

## Guides

- [What it hides](docs/what-it-hides.md): which rows fold and which stay.
