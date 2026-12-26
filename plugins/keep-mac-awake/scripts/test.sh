#!/bin/sh
# Runs the helper's decision tests. Changes no power setting.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
swiftc -parse-as-library -module-cache-path "$work/cache" "$here/daemon/Logic.swift" "$here/daemon/Tests.swift" -o "$work/tests"
"$work/tests"
swiftc -typecheck -module-cache-path "$work/cache" "$here/daemon/Logic.swift" "$here/daemon/main.swift"
