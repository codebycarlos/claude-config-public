# Write a rules pack

For anyone who wants to ship a set of rules as a data plugin. A pack holds files and tables only, with no code.

## Writing a data plugin

1. Add `rules-pack.json`, the index files and the rule files to a plugin.
2. Keep the pack free of code. The plugin holds data only, so it needs no hooks.
3. In the consumer's `plugin.json`, list the data plugin and `match-work-to-rules` under `dependencies`, as `name@marketplace` when they come from another marketplace.
4. Call `discover` and `loadPack` once per session and keep the pack, since the indexes change only when the plugin is updated.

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
- `mixed` is optional, `true` or `false`. See [mixed indexes](trigger-grammar.md#a-mixed-index).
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

## An example pack

`example-pack/` in this plugin is a working pack with one index of each kind. The tests and the live check load it.
