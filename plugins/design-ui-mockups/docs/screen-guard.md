# The screen guard

Something that opens a window in front of your work interrupts you. The guard lets the call run and
tells the agent what it did, and refuses when code would force a window forward from a scratch folder.

## Warns

The agent reads a warning after the result of:

- opening an editor (`zed`, `code`, `cursor`), or `open` on a file or folder. `open -a` or `open -b` with `-g` (open in the background) passes
- a script that opens a browser, runs headed, uses `xdg-open` or activates an app through `osascript`
- the browser tools that navigate or open a tab
- the diff-opening tool
- an artifact action that opens a page

The warning says nothing was blocked and tells the agent to show a file path or a screenshot in its report unless you asked to see the window. No prompt appears, so nothing waits on you, and a subagent reads the same warning.

## Refuses

The guard refuses a command or file edit when both hold:

1. the code forces a window forward, for example `orderFrontRegardless`, `makeKeyAndOrderFront`, `NSApp.activate` or `setActivationPolicy(.regular)`, and
2. it lives in a scratch place: a temporary folder, or any path outside your `Code` folder.

The refusal says to draw the result through the project's test runner or render it offscreen.

## When the guard fails

If the refusal check itself crashes, the call is refused with a message naming the guard. If the warning check crashes, the call runs without a warning.

## Where it lives

`hooks/screen-guard/logic.ts` holds the rules and `register.ts` hooks them to tool checks. Commands
are split the way a terminal splits them, so a call hidden in a `&&` chain is still seen.
