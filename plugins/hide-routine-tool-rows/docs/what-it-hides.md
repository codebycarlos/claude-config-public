# What it hides

The plugin is a mod that redraws parts of the transcript. It changes the display only. Tool calls, results and the model's view of them are untouched.

## Redrawn

| Part | Shown instead |
|---|---|
| A tool call row | One dim line: the tool name and the first 80 characters of its description, command, file path or search pattern |
| A failed or interrupted call | One dim line naming the tool, whether it failed or was interrupted, and what it was doing |
| A tool result | Nothing |
| Tool progress hints | The hint text is blanked |
| The turn duration line | Nothing |
| Info notices | Nothing |
| A background task notice | Nothing |
| A `Poll` call row | Nothing |

An expanded row (ctrl+o) is drawn as normal.

## Verbose mode

Verbose mode shows every tool row in full, so the mod turns it off when a session starts and shows a toast saying so. If Claude Code refuses the change, the toast says verbose is still on and tells you to turn it off in `/config`.

## Switching it off

Disable the plugin and reload plugins. There is no setting.
