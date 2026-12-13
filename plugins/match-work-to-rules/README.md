# match-work-to-rules

Tells a plugin which rules apply to a change. Give it a diff, a command or a ticket, and it returns the rule files that match and which of them the session has not read since they last changed.

A regex trigger tests added lines only, never unchanged context.

The matcher only matches. The rules sit in a separate data plugin (a *rules pack*), and your plugin decides what to do with the result: block a push, add a reminder, list files to read.

## What a pack looks like

A pack is a folder of rule files plus one table that says when each file applies:

| File | Read when | Triggers |
|---|---|---|
| [styles.md](styles.md) | A stylesheet changes | `**/*.scss` |
| [queries.md](queries.md) | A query is added | `app/models/**` `/find_by\|where\(/` |
| [pushing.md](pushing.md) | Before a push | `$ git push` |
| [always.md](always.md) | Every change | `always` |

A row matches when any one of its triggers matches. A change to `app/models/user.rb` that adds a `find_by` call matches the second row. The command `git push` matches the third, and the fourth matches everything.

## Try it in three steps

1. Put a `rules-pack.json` next to your tables (see the [example pack](example-pack/)).
2. List your data plugin and `match-work-to-rules` under `dependencies` in your plugin's `plugin.json`.
3. Call `$.rules.match` from a hook and act on what it returns.

```ts
const pack = await $.rules.loadPack({ root })
const matches = await $.rules.match({ pack, kind: 'command', subject: { command: 'git push' } })
```

## Guides

- [Write a rules pack](docs/write-a-rules-pack.md): the manifest, the tables, the example.
- [Trigger grammar](docs/trigger-grammar.md): every kind of trigger, and mixing kinds in one table.
- [Use the matcher in a plugin](docs/use-in-a-plugin.md): finding packs, matching, and the unread check.
- [Reference](docs/reference.md): subjects and errors.
