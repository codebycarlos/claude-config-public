# open-in-zed

How Claude puts a diff, file or draft in front of you in Zed without opening a plain-text diff or a window that indexes a whole repo.

```text
Open the diff of my branch against main.
```

| Rule | Why |
|---|---|
| Use `zed --diff` or the `open-zed-diff` tool, never `zed file.diff` | A `.diff` file shows plain text |
| One window per session, run from the snapshot folder | A repo window starts language servers over the whole tree |
| One tab per pull request | Old comparisons pile up as tabs nobody can tell apart |
| Close only windows Claude opened | Checked by the window's document path |

The rules are in [`SKILL.md`](SKILL.md). The tool is in [`docs/open-zed-diff.md`](../../docs/open-zed-diff.md).
