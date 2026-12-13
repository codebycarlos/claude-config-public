# The open-zed-diff tool

Zed compares paths on disk and knows nothing about revisions. The tool builds two folders from a
git range, then opens them with `zed --diff`.

## Inputs

| Input | Meaning |
|---|---|
| `from` | The older revision, branch or commit. Required |
| `to` | The newer revision. `HEAD` when left out |
| `name` | Names the snapshot pair, such as `pr-123-local`, so the tab says what it holds. `diff` when left out |

## What it builds

For each changed text file it writes the file as it was in `before` and as it is in `after`, under
the session's scratch folder in `zed-diff/<name>/`. It deletes an earlier pair with the same name
first, and skips a side where the file does not exist.

It writes `.zed/settings.json` in `zed-diff/` with the language servers off, and runs Zed from that
folder. The first diff of a session opens its own window and later ones open as tabs in it.

## What it skips

- Binary files, because one in either tree makes Zed open an empty window with no error. They are listed in the answer.
- Lockfiles (`bun.lock`, `package-lock.json`, `yarn.lock` and `pnpm-lock.yaml`), which bury the files you want to read. They are listed too.

## Failure modes

| Case | Result |
|---|---|
| The two revisions do not resolve | The tool reports the git error |
| Only binary files or lockfiles differ | The answer says no text files differ |
| Zed fails to start | The tool reports Zed's error |
