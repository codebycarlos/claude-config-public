# How it works

The script is a short `sh` wrapper with three steps.

1. **Find the real binary.** It walks `PATH` for an executable named `typescript-language-server` that is not the wrapper itself. A link in `~/.local/bin` with that name is also skipped, since that is where the wrapper is usually linked.
2. **Cap the heap.** It appends `--max-old-space-size=<MB>` to `NODE_OPTIONS`, keeping any value already there. The default is 2048 megabytes.
3. **Run it.** It replaces itself with the real binary and passes every argument through, so the editor sees an ordinary language server.

## Setting

| Variable | Effect | Default |
|---|---|---|
| `TS_LSP_MAX_MB` | The heap cap in megabytes | 2048 |

## Failure mode

When no other `typescript-language-server` is on `PATH`, the wrapper prints
`typescript-language-server: real binary not found` to standard error and exits with 127.
