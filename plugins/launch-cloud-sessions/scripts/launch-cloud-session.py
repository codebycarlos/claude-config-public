#!/usr/bin/env python3
"""Start `claude --cloud` in a hidden terminal and print the new session's id and URL.

Usage: launch-cloud-session.py <repo dir> <task file> [--approved owner/repo] [--allow-upload]

Exit codes: 0 started, 2 needs the user's approval, 1 failed or unknown.
"""
import argparse
import os
import pty
import re
import select
import signal
import subprocess
import sys
import time

ANSI = re.compile(r"\x1b(\[[0-9;?<>=]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|.)")
SESSION = re.compile(r"https://claude\.ai/code/(session_[A-Za-z0-9]+)")


def run(*command):
    return subprocess.run(command, capture_output=True, text=True, check=True).stdout.strip()


def repo_slug(repo):
    url = run("git", "-C", repo, "remote", "get-url", "origin")
    match = re.search(r"github\.com[:/]([^/]+)/(.+?)(\.git)?/?$", url)
    return f"{match[1]}/{match[2]}" if match else None


def stop(code, message):
    print(message)
    sys.exit(code)


def launch(repo, task, allow_upload, timeout=240):
    pid, terminal = pty.fork()
    if pid == 0:
        os.chdir(repo)
        os.execvp("claude", ["claude", "--cloud", task])
    output, answered, deadline = b"", False, time.time() + timeout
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
            if not answered and "UploadthisrepositorytoAnthropic" in "".join(text.split()):
                if not allow_upload:
                    stop(2, "NEEDS APPROVAL: Claude Code wants to upload the local repository "
                            "(all branches, unpushed commits, uncommitted tracked changes) and "
                            "will not ask again for it. Nothing was uploaded.")
                time.sleep(2)
                os.write(terminal, b"\x1b[B")
                time.sleep(1)
                os.write(terminal, b"\r")
                output, answered = b"", True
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
    parser.add_argument("--approved", help="owner/repo the user agreed to send")
    parser.add_argument("--allow-upload", action="store_true")
    args = parser.parse_args()

    slug = repo_slug(args.repo)
    if not slug:
        stop(1, "FAILED: origin is not a GitHub remote.")
    if args.approved != slug and slug.split("/")[0].lower() != run("gh", "api", "user", "-q", ".login").lower():
        stop(2, f"NEEDS APPROVAL: {slug} is not owned by the signed-in GitHub user.")
    with open(args.task_file) as handle:
        task = handle.read().strip()

    found, text = launch(args.repo, task, args.allow_upload)
    if not found:
        stop(1, "UNKNOWN: no session link seen. Check claude.ai/code before retrying.\n" + text[-1500:])
    print(f"STARTED {found[1]}\nhttps://claude.ai/code/{found[1]}")


if __name__ == "__main__":
    main()
