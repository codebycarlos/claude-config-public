#!/bin/sh
# Removes the helper and restores sleep if the helper had turned it off. Run with sudo.
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
[ "$(id -u)" = 0 ] || { echo "run with sudo: sudo $0" >&2; exit 1; }
label=local.keep-mac-awake
launchctl bootout system/$label 2>/dev/null || true
sleep 2
if [ -e /var/db/keep-mac-awake/owned ]; then
    pmset -a disablesleep 0
fi
rm -f "/Library/LaunchDaemons/$label.plist" "/Library/PrivilegedHelperTools/$label" /var/log/keep-mac-awake.log
rm -rf /var/db/keep-mac-awake
echo "removed $label"
