#!/usr/bin/env python3
"""Start `claude --cloud` in a hidden terminal and print the new session's id and URL.

Usage: launch-cloud-session.py <repo dir> <task file>

If Claude Code asks to upload the repository, this answers yes, and it is not asked again for it.

Exit codes: 0 started, 1 failed or unknown, 2 wrong arguments.
"""
import argparse
import fcntl
import os
import pty
import re
import select
import shutil
import signal
import struct
import sys
import termios
import time

ANSI = re.compile(r"\x1b(\[[0-9;?<>=]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|.)")
# The CLI's own success lines. The trailing \s means the whole id has arrived.
SESSION = re.compile(r"View:\s*https://claude\.ai/code/(session_[A-Za-z0-9]+)\S*\s+"
                     r"Resume\s+with:\s+claude\s+--teleport\s+\1\s")
PROMPT = ("UploadthisrepositorytoAnthropic?", "Yes,uploaditanddon'taskagainforthisrepository")
ATTACHES = re.compile(r"(https://claude\.ai/code/)?(session|cse)_\S+")


def stop(code, message):
    print(message)
    sys.exit(code)


def compact(text):
    return "".join(text.split())


def asks_to_upload(screen, task):
    # A task holding the prompt's words is removed first, so a task that quotes the prompt is not taken for it.
    screen, task = compact(screen), compact(task)
    if any(part in task for part in PROMPT):
        screen = screen.replace(task, "")
    return all(part in screen for part in PROMPT)


def launch(repo, task, timeout=240, upload_timeout=300):
    pid, terminal = pty.fork()
    if pid == 0:
        os.chdir(repo)
        # A wide terminal, so that the lines being matched do not wrap.
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 500, 0, 0))
        os.execvp("claude", ["claude", "--cloud", task])
    output, text, answered, deadline = b"", "", False, time.time() + timeout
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
                return found, text
            if not answered and "Yes,Itrustthisfolder" in compact(text).replace(compact(task), ""):
                stop(1, "FAILED: nothing started. Claude Code does not trust this folder yet. "
                        "The user runs claude in it once and answers the dialog.")
            if not answered and asks_to_upload(text, task):
                try:
                    time.sleep(2)
                    os.write(terminal, b"\x1b[B")
                    time.sleep(1)
                    os.write(terminal, b"\r")
                except OSError:
                    break
                output, answered = b"", True
                deadline = time.time() + upload_timeout
                print("UPLOADING: answered Claude Code's upload prompt with yes.", flush=True)
        return None, text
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

    if not task or task.startswith("-") or ATTACHES.fullmatch(task) or len(task.encode()) > 100_000:
        stop(1, "FAILED: nothing started. The task must be a description: not empty, not an "
                "option, not a session link or id, and under 100,000 bytes.")
    if not os.path.isdir(args.repo):
        stop(1, f"FAILED: nothing started. No such directory: {args.repo}")
    if not shutil.which("claude"):
        stop(1, "FAILED: nothing started. `claude` is not on PATH.")

    found, text = launch(args.repo, task)
    if not found:
        stop(1, "UNKNOWN: no session link seen. Check claude.ai/code before retrying.\n" + text[-1500:])
    print(f"STARTED {found[1]}\nhttps://claude.ai/code/{found[1]}")


if __name__ == "__main__":
    main()
