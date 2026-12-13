# Use the matcher in a plugin

For plugin authors who want a guard or a skill to know which rules apply to a diff, a command or a ticket.

## The consumer call

A consumer finds the packs it depends on, loads one, matches a subject, then asks which matches are unread:

```ts
const home = (await $.env.get('HOME')) ?? ''
const checkout = `${home}/Code/my-rules-data`      // where the rule files are edited
const readLog: Record<string, number> = {}         // file -> when this session read it, in ms
const diffText = await run('git diff main')        // however the consumer gets a diff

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
| `diffFiles` | `{ output, nameOnly? }` | `{ path: addedText }` from a git diff, an API file list or a list of paths. A list of paths with no diff needs `nameOnly: true`, otherwise it returns nothing |

## The freshness rule

`unread` compares two times for each matched file, both in milliseconds: when the session read it (`readLog[file]`) and when it last changed (`modified[file]`). A match is unread when there is no read time or the read came before the change. The consumer supplies both and decides where the change time comes from. A file's time in the plugin cache is its install time, so a consumer that needs a true edit time stats the checkout instead.

Both records use the `file` of a match as the key, which is the name in the index. A consumer with two packs keeps one log for each.

## Discovery

`discover` finds a pack through `installed_plugins.json`, using each entry's `installPath`. It never scans the cache folder, which stores more than one version of a plugin. It returns a ref only for a plugin that meets all three tests:

1. listed in the caller's own `dependencies`,
2. installed, and
3. set to `true` in `enabledPlugins`.

Where a plugin has more than one install entry (a user copy and a project copy, say), `discover` uses the first entry that has an `installPath`, in file order. It ignores scope.

Each failed test comes back in `problems` with its reason, so the consumer can stop with a clear message. The `marketplace` argument resolves a dependency written without one, as does the single marketplace that installed it. Where two marketplaces installed the same name, the dependency has to be written `name@marketplace`.
