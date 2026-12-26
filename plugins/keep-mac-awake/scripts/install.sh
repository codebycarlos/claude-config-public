#!/bin/sh
# Builds the helper and installs it as a root LaunchDaemon. Run with sudo.
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
[ "$(id -u)" = 0 ] || { echo "run with sudo: sudo $0" >&2; exit 1; }
here=$(cd "$(dirname "$0")/.." && pwd)
label=local.keep-mac-awake
binary=/Library/PrivilegedHelperTools/$label
plist=/Library/LaunchDaemons/$label.plist
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
swiftc -O -module-cache-path "$work/cache" "$here/daemon/Logic.swift" "$here/daemon/main.swift" -o "$work/helper"
launchctl bootout system/$label 2>/dev/null || true
install -d -o root -g wheel -m 755 /Library/PrivilegedHelperTools
install -o root -g wheel -m 755 "$work/helper" "$binary"
cat > "$work/plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>$label</string>
    <key>ProgramArguments</key><array><string>$binary</string></array>
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key><true/>
</dict>
</plist>
PLIST
install -o root -g wheel -m 644 "$work/plist" "$plist"
# bootout returns before the old job has gone, so the first bootstrap can fail.
launchctl bootstrap system "$plist" 2>/dev/null || { sleep 2; launchctl bootstrap system "$plist"; }
echo "installed $label"
