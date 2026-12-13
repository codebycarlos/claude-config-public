# Reference

Subjects for `match` and the errors the matcher throws.

## Subjects

| Kind | Subject |
|---|---|
| `diff` | `{ files: { path: addedText }, pathsOnly?, codeSuffixes? }`. `codeSuffixes` replaces the suffixes a regex token runs on, each written with its dot |
| `command` | `{ command: string }` |
| `ticket` | `{ labels?, project?, area?, type? }` |

## Failure modes

Every failure is thrown, never swallowed, and the message starts with its code in brackets:

| Code | When |
|---|---|
| `missing-pack` | no `rules-pack.json` at the root, or at the `manifest` path |
| `bad-manifest` | the manifest is not valid JSON, lacks `format`, `name` or `indexes`, repeats a kind, or names a path outside the pack |
| `bad-index` | an index cannot be read, has no table with the trigger column, has no rows, has a row with no link or no token, has a token the kind does not accept, has a regex that does not compile, or links outside the pack |
| `unknown-kind` | `match` asked for a kind the pack has no index for |
| `missing-rule-file` | `unread` has no modification time for a matched file |
| `bad-installed` | the installed-plugins list has no `plugins` object |

The consumer decides what a failure means. A guard that must not fail open catches the error and denies.
