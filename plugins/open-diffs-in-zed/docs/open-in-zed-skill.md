# The Zed skill

The skill is the instruction file Claude follows when it shows you something in Zed. This guide
explains the reasons behind its rules.

## Never open a diff as a file

`zed something.diff` opens plain text with no highlighting and no file list. `zed --diff OLD
NEW` gives the real view, and two folders give one multi-diff of everything that differs.

## One window per session

Zed opens the folder a command runs from as the window's project and starts language servers over
all of it. Run from a repo, every diff window indexes the repo, and a handful of windows once used
more than 50 GB. So the skill runs Zed from the snapshot folder, which has language servers off,
opens the first diff with `-n` for a window of its own, and opens later diffs with `-e` as tabs.

## One tab per pull request

Showing more than one pull request gives each its own tab, with a pair of folders named for it, such as
`pr-123-pushed` and `pr-123-local`. Four tabs are easier to read than one tree with the branches
folded into prefixes. Before comparing files already compared, Claude closes the old tab, because
rewriting snapshot files under an open comparison does not update it.

## After opening

Claude says what it opened, what each tab holds and which revisions the snapshots came from, since
the window may not be in front.

## Closing what was opened

A window Claude opened is Claude's to close, using the window's own close button. Keystroke
shortcuts reach whichever app is in front, so the skill avoids them. Before closing, it reads the
window's document path and acts only on a path it wrote.

## Settings

The skill keeps Zed's own configuration out of scope. Change it where you manage your dotfiles, and
not in the live copy.
