import { expect, test } from 'claude-code/testing'
import { RulesError, diffFiles, discover, loadPack, match, parseIndex, tokenType, unread } from './matcher'

const DIFF_INDEX = [
  '| File | Read when | Triggers |',
  '|------|-----------|----------|',
  '| [always.md](always.md) | Every change | `always` |',
  '| [styles.md](styles.md) | Styles | `**/*.scss` |',
  '| [models.md](models.md) | Models | `app/models/**` `/find_by\\|rescue /` |',
].join('\n')
const COMMAND_INDEX = [
  '| Section | File | Read when | Triggers |',
  '|---|---|---|---|',
  '| 1 | [git.md](git.md) | Pushing | `$ git push` `$ gh pr *` |',
].join('\n')
const TICKET_INDEX = [
  '| File | Read when | Covers |',
  '|---|---|---|',
  '| [bugs.md](risks/bugs.md) | Bugs | `label:bug` `type:Defect` |',
  '| [infra.md](risks/infra.md) | Infra | `project:Platform` `area:ci` |',
].join('\n')
const MANIFEST = {
  format: 1,
  name: 'example-rules',
  indexes: [
    { kind: 'diff', path: 'rules/DIFF.md', 'trigger-column': 'Triggers' },
    { kind: 'command', path: 'rules/COMMAND.md', 'trigger-column': 'Triggers' },
    { kind: 'ticket', path: 'rules/TICKET.md', 'trigger-column': 'Covers' },
  ],
}

function reader(files: Record<string, string>) {
  return async (path: string) => {
    if (!(path in files)) throw new Error('ENOENT')
    return files[path]!
  }
}

const FILES = {
  '/p/rules-pack.json': JSON.stringify(MANIFEST),
  '/p/rules/DIFF.md': DIFF_INDEX,
  '/p/rules/COMMAND.md': COMMAND_INDEX,
  '/p/rules/TICKET.md': TICKET_INDEX,
}

async function pack() {
  return loadPack(reader(FILES), '/p')
}

async function codeOf(run: () => unknown): Promise<string | undefined> {
  try {
    await run()
  } catch (error) {
    return error instanceof RulesError ? error.code : 'other'
  }
  return undefined
}

test('token types are told apart by their shape', () => {
  expect(tokenType('**/*.scss')).toBe('glob')
  expect(tokenType('/rescue /m')).toBe('diff-regex')
  expect(tokenType('$ git push')).toBe('cmd')
  expect(tokenType('label:bug')).toBe('ticket-label')
  expect(tokenType('project:Platform')).toBe('ticket-project')
  expect(tokenType('always')).toBe('always')
  expect(tokenType('two words')).toBeUndefined()
  expect(tokenType('/etc/x/')).toBe('glob')
  expect(tokenType('/a\\/b/')).toBe('diff-regex')
  expect(tokenType('/[/]x/')).toBe('diff-regex')
})

test('glob tokens match the path, and a row with always matches an empty diff', async () => {
  const p = await pack()
  const some = match(p, 'diff', { files: { 'apps/a/b.scss': '.x {}' } })
  expect(some.map(m => [m.file, m.token])).toEqual([['always.md', 'always'], ['styles.md', '**/*.scss']])
  expect(match(p, 'diff', { files: {} }).map(m => m.file)).toEqual(['always.md'])
})

test('a diff-regex token tests the added lines of a code file only', async () => {
  const p = await pack()
  const hit = match(p, 'diff', { files: { 'lib/x.rb': 'User.find_by(id: 1)' } })
  expect(hit.map(m => m.file)).toContain('models.md')
  expect(match(p, 'diff', { files: { 'lib/x.rb': 'nothing here' } }).map(m => m.file)).not.toContain('models.md')
  expect(match(p, 'diff', { files: { 'notes.txt': 'find_by' } }).map(m => m.file)).not.toContain('models.md')
})

test('with only paths known, a regex row is marked unchecked', async () => {
  const p = await pack()
  const hit = match(p, 'diff', { files: { 'lib/x.rb': '' }, pathsOnly: true }).find(m => m.file === 'models.md')
  expect(hit?.unchecked).toBe(true)
})

test('cmd tokens match the start of any command segment, with a wildcard word', async () => {
  const p = await pack()
  expect(match(p, 'command', { command: 'cd x && git push origin main' }).map(m => m.token)).toEqual(['$ git push'])
  expect(match(p, 'command', { command: 'FOO=1 gh pr merge 5' }).map(m => m.token)).toEqual(['$ gh pr *'])
  expect(match(p, 'command', { command: 'echo git push' })).toEqual([])
})

test('ticket tokens match label, project, area and type, ignoring case', async () => {
  const p = await pack()
  expect(match(p, 'ticket', { labels: ['Bug'] }).map(m => m.file)).toEqual(['risks/bugs.md'])
  expect(match(p, 'ticket', { type: 'defect' }).map(m => m.file)).toEqual(['risks/bugs.md'])
  expect(match(p, 'ticket', { project: 'platform', area: 'CI' }).map(m => m.file)).toEqual(['risks/infra.md'])
  expect(match(p, 'ticket', {})).toEqual([])
})

test('a kind the pack lacks throws', async () => {
  const only = { ...MANIFEST, indexes: [MANIFEST.indexes[0]] }
  const p = await loadPack(reader({ ...FILES, '/p/rules-pack.json': JSON.stringify(only) }), '/p')
  expect(await codeOf(() => match(p, 'ticket', {}))).toBe('unknown-kind')
})

test('a rule is unread until it was read after its last change', async () => {
  const p = await pack()
  const matches = match(p, 'diff', { files: { 'apps/a/b.scss': '' } })
  const modified = { 'always.md': 100, 'styles.md': 200 }
  expect(unread(matches, {}, modified).map(m => m.file)).toEqual(['always.md', 'styles.md'])
  const log = { 'always.md': 150, 'styles.md': 150 }
  expect(unread(matches, log, modified).map(m => m.file)).toEqual(['styles.md'])
  expect(unread(matches, { 'always.md': 100, 'styles.md': 200 }, modified)).toEqual([])
})

test('unread throws when a rule file cannot be found', async () => {
  const p = await pack()
  const matches = match(p, 'diff', { files: {} })
  expect(await codeOf(() => unread(matches, {}, {}))).toBe('missing-rule-file')
})

test('a missing pack and a bad manifest throw', async () => {
  expect(await codeOf(() => loadPack(reader({}), '/p'))).toBe('missing-pack')
  expect(await codeOf(() => loadPack(reader({ '/p/rules-pack.json': '{bad' }), '/p'))).toBe('bad-manifest')
  expect(await codeOf(() => loadPack(reader({ '/p/rules-pack.json': '{"format":1,"name":"x","indexes":[]}' }), '/p'))).toBe('bad-manifest')
  const escape = { ...MANIFEST, indexes: [{ kind: 'diff', path: '../DIFF.md', 'trigger-column': 'Triggers' }] }
  expect(await codeOf(() => loadPack(reader({ '/p/rules-pack.json': JSON.stringify(escape) }), '/p'))).toBe('bad-manifest')
})

test('a bad index throws', async () => {
  const load = (diff: string) => loadPack(reader({ ...FILES, '/p/rules/DIFF.md': diff }), '/p')
  const header = '| File | Triggers |\n|---|---|\n'
  expect(await codeOf(() => load('no table here'))).toBe('bad-index')
  expect(await codeOf(() => load('| File | Other |\n|---|---|\n| [a.md](a.md) | x |'))).toBe('bad-index')
  expect(await codeOf(() => load(header))).toBe('bad-index')
  expect(await codeOf(() => load(header + '| [a.md](a.md) | `$ git push` |'))).toBe('bad-index')
  expect(await codeOf(() => load(header + '| [a.md](a.md) | `/(unclosed/` |'))).toBe('bad-index')
  expect(await codeOf(() => load(header + '| a plain cell | `**` |'))).toBe('bad-index')
  expect(await codeOf(() => load(header + '| [a.md](a.md) | nothing in ticks |'))).toBe('bad-index')
  expect(await codeOf(() => load(header + '| [a.md](../a.md) | `**` |'))).toBe('bad-index')
  const missingIndex = { ...FILES } as Record<string, string>
  delete missingIndex['/p/rules/TICKET.md']
  expect(await codeOf(() => loadPack(reader(missingIndex), '/p'))).toBe('bad-index')
})

test('parseIndex reads escaped pipes and the named column', () => {
  const rows = parseIndex('| File | Triggers |\n|---|---|\n| [a.md](a.md) | `/x\\|y/` |', 'Triggers')
  expect(rows).toEqual([{ file: 'a.md', tokens: ['/x|y/'] }])
})

test('diffFiles reads a git diff, an API file list and a name-only list', () => {
  const git = 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n+added\n context\n-removed\n'
  expect(diffFiles(git)).toEqual({ 'a.ts': 'added' })
  expect(diffFiles(JSON.stringify([{ filename: 'b.rb', patch: '+x' }]))).toEqual({ 'b.rb': 'x' })
  expect(diffFiles('lib/a.rb\nlib/b.rb\n', true)).toEqual({ 'lib/a.rb': '', 'lib/b.rb': '' })
})

const INSTALLED = {
  version: 2,
  plugins: {
    'data-a@market': [{ scope: 'user', installPath: '/cache/market/data-a/1.0.0' }],
    'data-b@market': [{ scope: 'user', installPath: '/cache/market/data-b/1.0.0' }],
    'data-c@market': [{ scope: 'user', installPath: '/cache/market/data-c/2.0.0' }],
    'twin@one': [{ installPath: '/cache/one/twin/1.0.0' }],
    'twin@two': [{ installPath: '/cache/two/twin/1.0.0' }],
  },
}

test('discovery returns only declared, installed and enabled dependencies, by installPath', () => {
  const found = discover({
    installed: INSTALLED,
    enabled: { 'data-a@market': true, 'data-b@market': false },
    dependencies: ['data-a', { name: 'data-b' }, 'data-c', 'ghost'],
    marketplace: 'market',
  })
  expect(found.refs).toEqual([{ id: 'data-a@market', name: 'data-a', installPath: '/cache/market/data-a/1.0.0' }])
  expect(found.problems).toEqual([
    'data-b@market: installed but not enabled',
    'data-c@market: installed but not enabled',
    'ghost@market: not installed',
  ])
})

test('discovery never reaches a plugin the caller did not declare', () => {
  const found = discover({ installed: INSTALLED, enabled: { 'data-a@market': true, 'data-b@market': true }, dependencies: ['data-a'], marketplace: 'market' })
  expect(found.refs.map(r => r.name)).toEqual(['data-a'])
})

test('discovery honours name@marketplace, the names filter and ambiguity', () => {
  const enabled = { 'data-a@market': true, 'twin@one': true, 'twin@two': true }
  expect(discover({ installed: INSTALLED, enabled, dependencies: ['twin@two'] }).refs[0]?.id).toBe('twin@two')
  expect(discover({ installed: INSTALLED, enabled, dependencies: ['twin'] }).problems[0]).toContain('more than one marketplace')
  expect(discover({ installed: INSTALLED, enabled, dependencies: ['data-a', 'twin@one'], names: ['twin'] }).refs.map(r => r.name)).toEqual(['twin'])
  expect(discover({ installed: INSTALLED, enabled, dependencies: ['data-a'] }).refs.map(r => r.name)).toEqual(['data-a'])
})

test('discovery throws on an installed list with no plugins object', async () => {
  expect(await codeOf(() => discover({ installed: { version: 2 }, enabled: {}, dependencies: [] }))).toBe('bad-installed')
})

const MIXED_INDEX = [
  '| § | File | Read when | Triggers |',
  '|---|------|-----------|----------|',
  '| 1 | [agents/01-git.md](agents/01-git.md) | Pushing | `$ git push` `$ gh pr create` |',
  '| 2 | [agents/02-ts.md](agents/02-ts.md) | TypeScript | `**/*.ts` `/connect\\(/` |',
  '| 3 | [agents/03-both.md](agents/03-both.md) | Both | `$ git commit` `**/*.md` |',
  '| 4 | [agents/04-docs.md](agents/04-docs.md) | Docs | `none` |',
].join('\n')

const MIXED_FILES = {
  '/plugin/rules-pack.json': JSON.stringify({
    format: 1,
    name: 'mixed',
    indexes: [
      { kind: 'diff', path: 'AGENTS.md', 'trigger-column': 'Triggers', mixed: true },
      { kind: 'command', path: 'AGENTS.md', 'trigger-column': 'Triggers', mixed: true },
    ],
  }),
  '/repo/AGENTS.md': MIXED_INDEX,
}

test('a mixed index serves each kind from one table and ignores the other kind\'s tokens', async () => {
  const p = await loadPack(reader(MIXED_FILES), '/repo', '/plugin/rules-pack.json')
  expect(match(p, 'diff', { files: { 'a/b.ts': 'connect(x)', 'README.md': '' } }).map(m => [m.file, m.token])).toEqual([
    ['agents/02-ts.md', '**/*.ts'],
    ['agents/03-both.md', '**/*.md'],
  ])
  expect(match(p, 'command', { command: 'git commit -m x && git push' }).map(m => [m.file, m.token])).toEqual([
    ['agents/01-git.md', '$ git push'],
    ['agents/03-both.md', '$ git commit'],
  ])
})

test('a table that is not mixed still rejects another kind\'s token', async () => {
  const files = { ...MIXED_FILES, '/plugin/rules-pack.json': JSON.stringify({ format: 1, name: 'm', indexes: [{ kind: 'diff', path: 'AGENTS.md', 'trigger-column': 'Triggers' }] }) }
  expect(await codeOf(() => loadPack(reader(files), '/repo', '/plugin/rules-pack.json'))).toBe('bad-index')
  const bad = { ...MIXED_FILES, '/plugin/rules-pack.json': JSON.stringify({ format: 1, name: 'm', indexes: [{ kind: 'diff', path: 'AGENTS.md', 'trigger-column': 'Triggers', mixed: 'yes' }] }) }
  expect(await codeOf(() => loadPack(reader(bad), '/repo', '/plugin/rules-pack.json'))).toBe('bad-manifest')
})

test('a mixed index still rejects a token that is no kind at all', async () => {
  const files = { ...MIXED_FILES, '/repo/AGENTS.md': MIXED_INDEX + '\n| 5 | [agents/05-x.md](agents/05-x.md) | x | `two words` |' }
  expect(await codeOf(() => loadPack(reader(files), '/repo', '/plugin/rules-pack.json'))).toBe('bad-index')
})

test('none never matches and satisfies the token check in every kind', async () => {
  expect(tokenType('none')).toBe('none')
  const p = await loadPack(reader(MIXED_FILES), '/repo', '/plugin/rules-pack.json')
  expect(match(p, 'diff', { files: { none: '', 'agents/04-docs.md': '' } }).map(m => m.file)).not.toContain('agents/04-docs.md')
  expect(match(p, 'command', { command: 'none' })).toEqual([])
})

test('a missing manifest path is a missing pack', async () => {
  expect(await codeOf(() => loadPack(reader({}), '/repo', '/plugin/rules-pack.json'))).toBe('missing-pack')
})

test('git global flags are skipped before a command token matches', async () => {
  const p = await loadPack(reader(MIXED_FILES), '/repo', '/plugin/rules-pack.json')
  const files = (command: string) => match(p, 'command', { command }).map(m => m.file)
  for (const command of ['git -C x push', 'git -C "my dir" push', 'git -c a=b push', 'git --git-dir=/g --work-tree=/w push', 'git --no-pager --no-optional-locks push', 'git -C x -c a=b --no-pager push origin', 'FOO=1 git -C x push']) {
    expect(files(command)).toEqual(['agents/01-git.md'])
  }
  expect(files('git --git-dir /g push')).toEqual([])
  expect(files('git -C')).toEqual([])
  expect(files('echo git -C x push')).toEqual([])
  expect(files('gh -C x pr create')).toEqual([])
})

test('a diff subject can name its own code suffixes', async () => {
  const p = await loadPack(reader(MIXED_FILES), '/repo', '/plugin/rules-pack.json')
  expect(match(p, 'diff', { files: { 'a.txt': 'connect(' } }).map(m => m.file)).toEqual([])
  expect(match(p, 'diff', { files: { 'a.txt': 'connect(' }, codeSuffixes: ['.txt'] }).map(m => m.file)).toEqual(['agents/02-ts.md'])
})

test('a regex token tests added lines only, never unchanged context', () => {
  const git = 'diff --git a/a.rb b/a.rb\n--- a/a.rb\n+++ b/a.rb\n@@ -1,2 +1,2 @@\n find_by(id: 1)\n+x = 2\n'
  const pack = { name: 'p', indexes: { diff: [{ file: 'q.md', tokens: ['/find_by/'] }] } } as any
  expect(match(pack, 'diff', { files: diffFiles(git) })).toEqual([])
})
