#!/usr/bin/env python3
"""Start `claude --cloud` in a hidden terminal and print the new session's id and URL.

Usage: launch-cloud-session.py <repo dir> <task file>

Exit codes: 0 started, 2 the user must answer Claude Code's upload prompt, 1 failed or unknown.
"""
import argparse
import os
import pty
import re
import select
import signal
import sys
import time

ANSI = re.compile(r"\x1b(\[[0-9;?<>=]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|.)")
SESSION = re.compile(r"https://claude\.ai/code/(session_[A-Za-z0-9]+)")


def stop(code, message):
    print(message)
    sys.exit(code)


def launch(repo, task, timeout=240):
    pid, terminal = pty.fork()
    if pid == 0:
        os.chdir(repo)
        os.execvp("claude", ["claude", "--cloud", task])
    output, deadline = b"", time.time() + timeout
    try:
        while time.time() < deadline:
            if not select.select([terminal], [], [], 1)[0]:
                continue
            try:
                chunk = os.read(terminal, 4096)
            except OSError:
                break
            if not chunk:
                break
            output += chunk
            text = ANSI.sub(" ", output.decode(errors="replace"))
            found = SESSION.search(text)
            if found:
                time.sleep(3)
                return found, text
            if "UploadthisrepositorytoAnthropic" in "".join(text.split()):
                stop(2, "UPLOAD PROMPT: Claude Code is asking to upload the local repository. "
                        "Nothing was uploaded. The user answers it by running claude --cloud "
                        "in a terminal, or installs the Claude GitHub App on the repository.")
        return None, ANSI.sub(" ", output.decode(errors="replace"))
    finally:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("repo")
    parser.add_argument("task_file")
    args = parser.parse_args()

    with open(args.task_file) as handle:
        task = handle.read().strip()

    found, text = launch(args.repo, task)
    if not found:
        stop(1, "UNKNOWN: no session link seen. Check claude.ai/code before retrying.\n" + text[-1500:])
    print(f"STARTED {found[1]}\nhttps://claude.ai/code/{found[1]}")


if __name__ == "__main__":
    main()
