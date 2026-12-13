#!/usr/bin/env python3
"""PostToolUse and PostToolUseFailure hook for mcp__claude-in-chrome__* tools.

Matches the known failure strings and puts the fix in context, so Claude acts on the first
failure instead of retrying. For "Browser extension is not connected" it runs the diagnostic and
includes the findings. Silent on every other result and on every failure of its own.
"""

import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "scripts", "diagnose-chrome-connection.py")

ADVICE = [
    ("tab group no longer exists", "Call tabs_context_mcp with createIfEmpty: true now, then retry on the new tab."),
    ("[BLOCKED: Cookie/query string data]", "The extension hides output that looks like cookies or query strings. Strip URLs and the characters = & ? inside the page script and return innerText, or reword the read."),
    ("Leave site?", "Unsaved changes. Blur the field, wait 15 s for the autosave, then navigate. Never pass force: true."),
    ("Claude cannot access this site", "The site is on the extension's block list (reddit.com is). Do not retry: use another source and say so."),
    ("Settings, Customize, or Plugins", "The extension refuses claude.ai Settings, Customize and Plugins pages under any permission. Give the author the exact steps in one message."),
    ("Inspected target navigated or closed", "A wait inside the script spanned a navigation. Call tabs_context_mcp, then read again without sleeping across a page change."),
    ("input schema was not in your prompt", "Load every Chrome tool schema with one ToolSearch call before using them."),
    ("Invalid computer action", "Use the actions the error lists: hover, not mouse_move; screenshot is a computer action, not its own tool."),
]


def main():
    data = json.load(sys.stdin)
    if not str(data.get("tool_name", "")).startswith("mcp__claude-in-chrome__"):
        return 0
    blob = json.dumps(data.get("tool_response", "")) + json.dumps(data.get("error", ""))
    notes = []
    if "Browser extension is not connected" in blob:
        out = subprocess.run([sys.executable, "-I", SCRIPT], capture_output=True, text=True, timeout=20).stdout.strip()
        notes.append(
            "Claude in Chrome is not connected. Diagnosis (level | finding | fix):\n" + out +
            "\nNow run `python3 -I \"" + SCRIPT + "\" --fix` to apply the reversible fixes, without asking first, and tell the author what it changed in a line starting \"Tried:\". "
            "Then ask only for what is the author's: reload the extension or restart Chrome, and check the extension is signed in to this session's account. "
            "Retry the connection at most once after that, and never loop on it."
        )
    for needle, advice in ADVICE:
        if needle in blob:
            notes.append(advice)
    if not notes:
        return 0
    event = data.get("hook_event_name") or "PostToolUse"
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": "\n".join(notes)}}))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
