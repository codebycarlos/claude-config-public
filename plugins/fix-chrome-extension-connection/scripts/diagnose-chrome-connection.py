#!/usr/bin/env python3
"""Diagnose why Claude in Chrome is not connected, and optionally apply the reversible fixes.

Read-only by default. With --fix it applies only reversible steps: it renames the Claude desktop
app's native-messaging manifest, stops the desktop app's stray helper process, and points the
Claude Code helper script at this session's config folder. It never quits Chrome or the desktop app.

Output: one finding per line, "LEVEL | what | fix", then a "Tried:" summary of what --fix did.
"""

import glob
import json
import os
import re
import signal
import subprocess
import sys

HOME = os.path.expanduser("~")
NMH = os.path.join(HOME, "Library/Application Support/Google/Chrome/NativeMessagingHosts")
DESKTOP_HOST = "/Applications/Claude.app/Contents/Helpers/chrome-native-host"
CHROME_BIN = "Google Chrome.app/Contents/MacOS/Google Chrome"
OFF_SUFFIX = ".off-for-claude-code"


def ps():
    out = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout
    rows = []
    for line in out.splitlines():
        m = re.match(r"\s*(\d+)\s+(.*)", line)
        if m:
            rows.append((int(m.group(1)), m.group(2)))
    return rows


def account(config_dir):
    candidates = [os.path.join(config_dir, ".claude.json")]
    if os.path.abspath(config_dir) == os.path.join(HOME, ".claude"):
        candidates.append(os.path.join(HOME, ".claude.json"))
    for path in candidates:
        try:
            with open(path) as handle:
                oauth = json.load(handle).get("oauthAccount") or {}
            if oauth.get("emailAddress"):
                return oauth.get("emailAddress"), oauth.get("accountUuid")
        except Exception:
            continue
    return None, None


def host_config_dir(wrapper):
    try:
        text = open(wrapper).read()
    except Exception:
        return None, False
    m = re.search(r'CLAUDE_CONFIG_DIR="?([^"\n]+)"?', text)
    return (m.group(1).strip() if m else os.path.join(HOME, ".claude")), bool(m)


def main():
    fix = "--fix" in sys.argv
    findings, tried = [], []
    procs = ps()

    chrome = [(p, c) for p, c in procs if CHROME_BIN in c and "--type=" not in c and "Helper" not in c]
    real = [(p, c) for p, c in chrome if not re.search(r"--remote-debugging-pipe|--enable-automation|user-data-dir=/(private/)?tmp", c)]
    if not chrome:
        findings.append(("FAIL", "Chrome is not running", "Open Chrome normally, wait 10 s, retry. Only the author can do this."))
    elif not real:
        findings.append(("FAIL", "Only an automation instance of Chrome is running (extensions disabled, temporary profile)", "Open Chrome normally from the Dock. Only the author can do this."))

    manifests = sorted(glob.glob(os.path.join(NMH, "com.anthropic.*")))
    desktop_manifest = os.path.join(NMH, "com.anthropic.claude_browser_extension.json")
    code_manifest = os.path.join(NMH, "com.anthropic.claude_code_browser_extension.json")
    for m in manifests:
        findings.append(("INFO", "manifest " + os.path.basename(m), ""))
    code_on = os.path.exists(code_manifest)
    desktop_on = os.path.exists(desktop_manifest)
    if not code_on:
        findings.append(("FAIL", "Claude Code's native-messaging manifest is missing", "Run /chrome in the session to reinstall it."))

    hosts = [(p, c) for p, c in procs if "chrome-native-host" in c and "grep" not in c]
    desktop_hosts = [(p, c) for p, c in hosts if "/Applications/Claude.app" in c]
    code_hosts = [(p, c) for p, c in hosts if "--chrome-native-host" in c]
    desktop_running = any("/Applications/Claude.app/Contents/MacOS/Claude" in c for _, c in procs)
    if desktop_on and code_on:
        findings.append(("FAIL", "Both the desktop app and Claude Code register a native host for the same extension; the desktop app's can take the connection", "--fix renames the desktop manifest to " + os.path.basename(desktop_manifest) + OFF_SUFFIX))
    if desktop_hosts and not code_hosts:
        findings.append(("FAIL", "Only the desktop app's helper is running (pid %s); Claude Code's helper is not" % desktop_hosts[0][0], "--fix stops the desktop helper; the author then reloads the extension or restarts Chrome"))
    if desktop_running:
        findings.append(("WARN", "The Claude desktop app is running and re-creates its manifest and helper", "Ask the author to quit it if the clash returns"))
    if not hosts:
        findings.append(("WARN", "No chrome-native-host process is running", "The extension starts it on load: reload it at chrome://extensions or restart Chrome"))

    cfg = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
    s_email, s_uuid = account(cfg)
    findings.append(("INFO", "this session is signed in as %s (config %s)" % (s_email, cfg), "The extension must be signed in to the same claude.ai account: only the author can check it"))
    wrapper = None
    try:
        wrapper = json.load(open(code_manifest)).get("path")
    except Exception:
        pass
    if wrapper:
        hdir, explicit = host_config_dir(wrapper)
        h_email, _ = account(hdir) if hdir else (None, None)
        if hdir and os.path.abspath(hdir) != os.path.abspath(cfg):
            findings.append(("FAIL", "ACCOUNT MISMATCH: the Claude Code helper runs on %s (%s) but this session is %s" % (h_email, hdir, s_email), "--fix adds CLAUDE_CONFIG_DIR to the helper script (backup kept as .bak)"))
    try:
        d = json.load(open(os.path.join(HOME, "Library/Application Support/Claude/config.json")))
        d_uuid = d.get("lastKnownAccountUuid")
        if d_uuid and s_uuid and d_uuid != s_uuid:
            findings.append(("WARN", "ACCOUNT MISMATCH: the Claude desktop app is signed in to a different account than this session", "Sign both into one account"))
    except Exception:
        pass

    if fix:
        if desktop_on and code_on:
            try:
                os.rename(desktop_manifest, desktop_manifest + OFF_SUFFIX)
                tried.append("renamed the desktop manifest to " + os.path.basename(desktop_manifest) + OFF_SUFFIX + " (rename it back to undo)")
            except Exception as e:
                tried.append("could not rename the desktop manifest: %s" % e)
        if desktop_hosts and not code_hosts:
            for pid, _ in desktop_hosts:
                try:
                    os.kill(pid, signal.SIGTERM)
                    tried.append("stopped the desktop app's helper, pid %d (it holds no data and restarts with the desktop app)" % pid)
                except Exception as e:
                    tried.append("could not stop pid %d: %s" % (pid, e))
        if wrapper and any(f[1].startswith("ACCOUNT MISMATCH: the Claude Code helper") for f in findings if f[0] == "FAIL"):
            try:
                text = open(wrapper).read()
                open(wrapper + ".bak", "w").write(text)
                line = 'export CLAUDE_CONFIG_DIR="%s"\n' % cfg
                new = re.sub(r"^(exec .*)$", lambda m: line + m.group(1), text, count=1, flags=re.M)
                if new != text:
                    open(wrapper, "w").write(new)
                    tried.append("set CLAUDE_CONFIG_DIR in the Claude Code helper script (backup: %s.bak)" % wrapper)
                code_pids = [p for p, _ in code_hosts]
                for pid in code_pids:
                    os.kill(pid, signal.SIGTERM)
                if code_pids:
                    tried.append("stopped the old Claude Code helper so it restarts on the right account")
            except Exception as e:
                tried.append("could not patch the helper script: %s" % e)

    for level, what, how in findings:
        print("%s | %s | %s" % (level, what, how))
    if fix:
        print("Tried: " + ("; ".join(tried) if tried else "nothing to change on disk"))
        print("Still the author's: reload the extension at chrome://extensions or restart Chrome, and check the extension is signed in as %s. Then retry once." % s_email)
    return 0


if __name__ == "__main__":
    sys.exit(main())
