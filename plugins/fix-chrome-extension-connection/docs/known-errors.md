# Known errors

When a Chrome tool result contains one of these messages, the mod adds the fix as context for
Claude. A failure inside the mod never changes the tool result.

| Message | Advice |
|---|---|
| Browser extension is not connected | Runs the diagnostic and tells Claude to apply `--fix`, report with a `Tried:` line, retry once and never loop |
| tab group no longer exists | Call `tabs_context_mcp` with `createIfEmpty: true`, then retry on the new tab |
| `[BLOCKED: Cookie/query string data]` | The extension hides output that looks like cookies or query strings: strip URLs and the characters `=`, `&` and `?` in the page script and return `innerText`, or reword |
| Leave site? | Unsaved changes: blur the field, wait 15 seconds for the autosave, then navigate. Never pass `force: true` |
| Claude cannot access this site | The site is on the extension's block list. Use another source and say so |
| Settings, Customize, or Plugins | The extension refuses those pages under any permission, so give the exact steps in one message |
| Inspected target navigated or closed | A wait in the script spanned a navigation: call `tabs_context_mcp`, then read again |
| input schema was not in your prompt | Load every Chrome tool schema with one `ToolSearch` call before using them |
| Invalid computer action | Use an action the error lists, such as `hover` and not `mouse_move`; a screenshot is a computer action |

To add an error, add a row to `ADVICE` in `hooks/register.tsx` and a test in `hooks/register.test.ts`.
