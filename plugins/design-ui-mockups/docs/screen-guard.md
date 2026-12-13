# The screen guard

Something that opens a window in front of your work interrupts you. The guard asks first, and
refuses when code would force a window forward from a scratch folder.

## Asks

The guard stops and asks you before:

- opening an editor (`zed`, `code`, `cursor`), or `open` on a file or folder. `open -a` or `open -b` with `-g` (open in the background) passes
- a script that opens a browser, runs headed, uses `xdg-open` or activates an app through `osascript`
- the browser tools that navigate or open a tab
- the diff-opening tool
- an artifact action that opens a page

## Refuses

The guard refuses a command or file edit when both hold:

1. the code forces a window forward, for example `orderFrontRegardless`, `makeKeyAndOrderFront`, `NSApp.activate` or `setActivationPolicy(.regular)`, and
2. it lives in a scratch place: a temporary folder, or any path outside your `Code` folder.

The refusal says to draw the result through the project's test runner or render it offscreen.

## When the guard fails

The guard refuses by default. If the check itself crashes, the call is refused with a message
naming the guard.

## Where it lives

`hooks/screen-guard/logic.ts` holds the rules and `register.ts` hooks them to tool checks. Commands
are split the way a terminal splits them, so a call hidden in a `&&` chain is still seen.
