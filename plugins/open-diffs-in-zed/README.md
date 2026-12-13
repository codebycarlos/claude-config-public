# open-diffs-in-zed

Opens a git comparison in Zed as one multi-file diff, in a single window with a tab per comparison.
The `open-zed-diff` tool builds the before and after trees a revision range needs, and a skill
tells Claude how to use Zed without opening a heavy window or a plain-text diff.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Tool | `open-zed-diff` | Builds snapshot trees for two revisions and opens them as a diff |
| Skill | `open-in-zed` | How to show you a diff, file or draft in Zed |
| Mod | `.diff` guard | Refuses `zed file.diff`, which shows plain text, when watch mode is off |

## Install

```text
/plugin install open-diffs-in-zed --marketplace codebycarlos/claude-config-public
```

## Try it

Ask "open the diff of my branch against main", or call the tool with two revisions:

```text
open-zed-diff from: main to: HEAD name: my-branch
```

Zed opens a tab named `Diff (N files)` with the changed text files, language servers off.

## Guides

- [The open-zed-diff tool](docs/open-zed-diff.md): inputs, what it builds, what it skips.
- [The Zed skill](docs/open-in-zed-skill.md): why one window, why the snapshot folder, and how to close what was opened.
- [The .diff guard](docs/diff-guard.md): the watch setting.
