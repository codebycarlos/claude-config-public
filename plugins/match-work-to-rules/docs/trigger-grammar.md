# Trigger grammar

The tokens a trigger column accepts, and how each one matches.

## The trigger grammar

| Token | Written as | Kinds | Matches |
|---|---|---|---|
| `glob` | `**/*.scss`, `app/models/**` | diff | a changed path. `*` stays in one folder, `**` crosses folders, `?` is one character |
| `diff-regex` | `/find_by/`, `/rescue /m` | diff | the added lines of a changed code file. The `m` flag makes `^` and `$` match per line |
| `cmd` | `$ git push`, `$ gh pr *` | command | the start of any command in the subject. `*` stands for any one word. Leading `NAME=value` words are ignored. After `git`, leading flags are skipped, as the git flags section below explains |
| `ticket-label` | `label:bug` | ticket | a label of the ticket |
| `ticket-project` | `project:Platform` | ticket | the ticket's project |
| `ticket-area` | `area:ci` | ticket | the ticket's area |
| `ticket-type` | `type:Defect` | ticket | the ticket's type |
| `always` | `always` | all | every subject, even an empty diff |
| `none` | `none` | all | never matches. A row that no diff, command or ticket triggers uses it, so the row still has a token |

A token written between slashes is a regex, unless an unescaped slash sits in its body outside a character class. `/etc/x/` is therefore a glob, and `/a\/b/` and `/[/]x/` stay regexes. A regex tests added lines only. A line already in the file, shown as context in the diff, never triggers it.

Ticket values compare case-insensitively. A regex only runs on files with a code suffix (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.rb`, `.erb`, `.rake`, `.scss`, `.css`, `.html`, `.vue`, `.cs`, `.ps1` and `.py`; a diff subject's `codeSuffixes` replaces the list), and with `pathsOnly: true` in a diff subject (a name-only list, with no added text) a regex row matches by path and comes back with `unchecked: true`, so the consumer knows to check the diff.

### Git global flags

A command token that starts with `git` ignores the flags that come before the subcommand, so `$ git push` matches `git -C repo push`, `git -c k=v push` and `git --no-pager push`. Every leading word that starts with `-` is skipped, and `-C` and `-c` also skip the word after them. Another flag with a separate value, such as `--git-dir /g`, leaves its value in place and the command no longer matches. The `--git-dir=/g` form does match.

### A mixed index

One table can carry tokens of more than one kind, such as a conventions index with `**/*.ts` and `$ git push` in the same cell. Set `"mixed": true` on each manifest entry that reads it, one entry per kind, all with the same `path`:

```json
{ "kind": "diff", "path": "AGENTS.md", "trigger-column": "Triggers", "mixed": true },
{ "kind": "command", "path": "AGENTS.md", "trigger-column": "Triggers", "mixed": true }
```

A mixed entry keeps the tokens of its own kind and ignores the rest. The diff entry never sees `$ git push`, and the command entry never sees a glob.

For an entry, a row with no token of its kind matches nothing. Without `mixed`, a token of another kind is rejected, and a token of no kind at all fails with `bad-index` either way.

A pack can sit apart from its index: pass `manifest` to `loadPack` with the path of the `rules-pack.json`, and `root` as the folder holding the index and the rule files, such as a checkout whose index is not shipped with the plugin. The matched `file` is the link in the index, relative to `root`.
