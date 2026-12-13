# The .diff guard

The guard watches shell commands for `zed` opening a `.diff` file, which shows plain text.

| `watch` setting | Result |
|---|---|
| `true` (the default) | The command runs unchanged |
| `false` | The command is refused, with advice to call `open-zed-diff` with the two revisions |

Set `watch` to `false` in the plugin's settings once you trust the tool to cover every case.
