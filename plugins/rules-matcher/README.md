# rules-matcher

Matches a diff, a command or a ticket against the rule files of a **rules pack**, and says which matched rules a session has not read since they last changed. The plugin does the matching and nothing else. The rules live in separate data plugins, so anyone can ship a pack and build their own skill or guard on this plugin.

It adds one noun to the engine, `$.rules`, and ships its types as a contract. A plugin that lists `rules-matcher` under `dependencies` in its `plugin.json` gets `$.rules` typed on its own `$`.

## The consumer call

A consumer finds the packs it depends on, loads one, matches a subject, then asks which matches are unread:

```ts
const installed = JSON.parse(await $.fs.read(`${home}/.claude/plugins/installed_plugins.json`))
const enabled = (await $.settings.read({ key: 'enabledPlugins' })) ?? {}
const own = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))

const { refs, problems } = await $.rules.discover({
  installed, enabled, dependencies: own.dependencies ?? [], names: ['my-rules-data'], marketplace: 'my-marketplace',
})
if (problems.length) throw new Error(problems.join('; '))

const pack = await $.rules.loadPack({ root: refs[0].installPath })
const matches = await $.rules.match({ pack, kind: 'diff', subject: { files: await $.rules.diffFiles({ output: diffText }) } })

const modified: Record<string, number> = {}
for (const m of matches) modified[m.file] = (await $.fs.stat(`${checkout}/rules/${m.file}`)).mtimeMs
const stale = await $.rules.unread({ matches, readLog, modified })
```

Every call is passed one object and returns a promise, because the engine passes plain data across a plugin boundary. Enforcement stays with the consumer: the matcher never blocks a post, a stop or a write, and it parses no commands beyond matching them.

| Call | Input | Returns |
|---|---|---|
| `discover` | `installed`, `enabled`, `dependencies`, optional `names` and `marketplace` | `{ refs, problems }` |
| `loadPack` | `{ root, manifest? }` | the pack: its name and parsed indexes. `manifest` is the path of a `rules-pack.json` outside `root`; the index paths and rule files still resolve against `root` |
| `match` | `{ pack, kind, subject }` | `RulesMatch[]`: `kind`, `file`, `token`, and `unchecked` for a regex that could not be tested |
| `unread` | `{ matches, readLog, modified }` | the matches not read since their file changed |
| `diffFiles` | `{ output, nameOnly? }` | `{ path: addedText }` from a git diff, an API file list or a list of paths |

## The pack

A data plugin ships `rules-pack.json` at its root, an index file per kind, and the rule files the indexes link to.

```json
{
  "format": 1,
  "name": "example-rules",
  "indexes": [
    { "kind": "diff", "path": "rules/DIFF-INDEX.md", "trigger-column": "Triggers" },
    { "kind": "command", "path": "rules/COMMAND-INDEX.md", "trigger-column": "Triggers" },
    { "kind": "ticket", "path": "rules/TICKET-INDEX.md", "trigger-column": "Covers" }
  ]
}
```

- `format` is `1`. `name` is the pack's own name.
- `kind` is `diff`, `command` or `ticket`, once per pack.
- `path` is relative to the pack root and may not leave it.
- `mixed` is optional, `true` or `false`. See *A mixed index* below.
- `trigger-column` is the exact header of the table column holding the triggers. The other columns are free, so an index can add a section number or a "Read when" note.

## The index format

An index is a Markdown table. The row names the rule file in a Markdown link, and the trigger column lists tokens, each in backticks:

```
| File | Read when | Triggers |
|------|-----------|----------|
| [styles.md](styles.md) | A stylesheet changes | `**/*.scss` |
| [queries.md](queries.md) | A query is added | `app/models/**` `/find_by\|where\(/` |
```

A row matches when any one of its tokens matches. A `|` inside a token is written `\|`. The link may name a file in a subfolder of the pack, such as `risks/bugs.md`.

## The trigger grammar

| Token | Written as | Kinds | Matches |
|---|---|---|---|
| `glob` | `**/*.scss`, `app/models/**` | diff | a changed path. `*` stays in one folder, `**` crosses folders, `?` is one character |
| `diff-regex` | `/find_by/`, `/rescue /m` | diff | the added lines of a changed code file. The `m` flag makes `^` and `$` match per line |
| `cmd` | `$ git push`, `$ gh pr *` | command | the start of any command in the subject. `*` stands for any one word. Leading `NAME=value` words are ignored. After `git`, leading flags are skipped, as the git flags section explains |
| `ticket-label` | `label:bug` | ticket | a label of the ticket |
| `ticket-project` | `project:Platform` | ticket | the ticket's project |
| `ticket-area` | `area:ci` | ticket | the ticket's area |
| `ticket-type` | `type:Defect` | ticket | the ticket's type |
| `always` | `always` | all | every subject, even an empty diff |
| `none` | `none` | all | never matches. A row that no diff, command or ticket triggers uses it, so the row still has a token |

Ticket values compare case-insensitively. A regex only runs on files with a code suffix, and with `pathsOnly: true` in a diff subject (a name-only list, with no added text) a regex row matches by path and comes back with `unchecked: true`, so the consumer knows to check the diff.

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

## Subjects

| Kind | Subject |
|---|---|
| `diff` | `{ files: { path: addedText }, pathsOnly?, codeSuffixes? }`. `codeSuffixes` replaces the suffixes a regex token runs on, each written with its dot |
| `command` | `{ command: string }` |
| `ticket` | `{ labels?, project?, area?, type? }` |

## The freshness rule

`unread` compares two times for each matched file, both in milliseconds: when the session read it (`readLog[file]`) and when it last changed (`modified[file]`). A match is unread when there is no read time or the read came before the change. The consumer supplies both and decides where the change time comes from. A file's time in the plugin cache is its install time, so a consumer that needs a true edit time stats the checkout instead.

Both records use the `file` of a match as the key, which is the name in the index. A consumer with two packs keeps one log for each.

## Discovery

`discover` finds a pack through `installed_plugins.json`, using each entry's `installPath`. It never scans the cache folder, which stores more than one version of a plugin. It returns a ref only for a plugin that meets all three tests:

1. listed in the caller's own `dependencies`,
2. installed, and
3. set to `true` in `enabledPlugins`.

Each failed test comes back in `problems` with its reason, so the consumer can stop with a clear message. The `marketplace` argument resolves a dependency written without one, as does the single marketplace that installed it. Where two marketplaces installed the same name, the dependency has to be written `name@marketplace`.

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

## An example pack

`example-pack/` in this plugin is a working pack with one index of each kind. The tests and the live check load it.

## Writing a data plugin

1. Add `rules-pack.json`, the index files and the rule files to a plugin.
2. Keep the pack free of code. The plugin holds data only, so it needs no hooks.
3. In the consumer's `plugin.json`, list the data plugin and `rules-matcher` under `dependencies`, as `name@marketplace` when they come from another marketplace.
4. Call `discover` and `loadPack` once per session and keep the pack, since the indexes change only when the plugin is updated.
