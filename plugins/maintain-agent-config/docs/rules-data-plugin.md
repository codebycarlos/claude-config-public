# A rules data plugin

A set of rules that guards and skills look up by diff, command or ticket belongs in one data plugin. The plugin carries the rule files, an index and its own small matcher, so a consumer depends on that one plugin and nothing else.

## What the plugin holds

```
rules-pack.json      names the index files and the trigger column
rules/*.md           the rule files
INDEX.md             a table: file, when to read it, triggers
hooks/               one hooks module that registers the matcher
```

The index is a Markdown table. A row matches when any one of its triggers does:

| File | Read when | Triggers |
|---|---|---|
| [styles.md](rules/styles.md) | A stylesheet changes | `**/*.scss` |
| [queries.md](rules/queries.md) | A query is added | `app/models/**` `/find_by/` |
| [pushing.md](rules/pushing.md) | Before a push | `$ git push` |

A trigger is a path glob, a regex between slashes that tests added lines only, a command after `$ `, or `always`.

## How a consumer reaches it

1. The consumer lists the data plugin under `dependencies` in its `plugin.json`, as `name@marketplace`.
2. The data plugin registers a noun on the engine in its hooks module (`engine.create`), with calls to find its own install folder, load a pack, match a subject and report the matches a session has not read since they changed.
3. The consumer calls that noun and decides what to do with the result: warn, add a reminder, list files to read.

A plugin has one hooks module, so the data plugin registers the noun in the module it already has.

## Why the matcher lives with the data

Each kind of data has its own trigger grammar. Code rules match on paths and diffs, and ticket rules on labels and projects. A matcher shared across them has to carry both grammars, and a change for one risks the other. A small matcher copied into each data plugin changes with its data and can be fixed on its own.

The matcher only matches. The consumer owns enforcement.
