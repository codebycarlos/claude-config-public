import { expect, test } from 'claude-code/testing'
import { SPEC } from './cases'
import { discover, pick, sharedProblem } from './domains'
import type { Declaration } from './domains'
import { HOME, ROOT, fixtureIo, withRoot } from './fixture'
import { verdict } from './guard'

// Two made-up domains. acme owns ${ROOT}/acme and acme-org repos; zeta owns ${ROOT}/zeta and
// zeta-org repos. Each lists its own terms, and the engine makes the other's terms its fence.
const acmeData = { ...JSON.parse(withRoot(JSON.stringify(SPEC))), name: 'acme', terms: ['\\bacme\\b', '\\bAC-\\d+'] }
const zetaData = { name: 'zeta', folders: [`${ROOT}/zeta`], scratch: [`${ROOT}/scratch`], repos: ['zeta-org/*'], terms: ['\\bzeta\\b', '\\bZ-\\d+'] }
const decl = (plugin: string, data: Record<string, unknown>, precedence = 0): Declaration => ({ plugin, name: String(data.name ?? plugin), precedence, data })
const ACME = decl('acme-data', acmeData)
const ZETA = decl('zeta-data', zetaData)

async function run(declarations: Declaration[], start: string, command: string, where = start) {
  const io = fixtureIo()
  const chosen = await pick(io, declarations, `${ROOT}/${start}`)
  if ('problem' in chosen) throw new Error(chosen.problem)
  return verdict(chosen.domain, io, { tool: 'Bash', input: { command }, start: `${ROOT}/${start}`, cwd: `${ROOT}/${where}` })
}

test('a session in acme fences zeta words, from the union of declarations', async () => {
  expect(await run([ACME, ZETA], 'acme', 'git commit -m "zeta rollout"')).toBe(true)
  expect(await run([ACME, ZETA], 'acme', 'git commit -m "fix the login redirect"')).toBe(false)
})

test('a session in zeta fences acme words, with no change to the zeta declaration', async () => {
  expect(await run([ACME, ZETA], 'zeta', 'git commit -m "AC-4 follow-up"')).toBe(true)
  expect(await run([ACME, ZETA], 'zeta', 'git commit -m "zeta rollout"')).toBe(false)
})

test('either domain warns on a write into the other domain repo', async () => {
  expect(await run([ACME, ZETA], 'acme', 'touch x', 'zeta')).toBe(true)
  expect(await run([ACME, ZETA], 'zeta', 'touch x', 'acme')).toBe(true)
})

test('either domain warns on branch names, tags and pull request text with the other words', async () => {
  for (const start of ['acme', 'zeta']) {
    const word = start === 'acme' ? 'zeta' : 'acme'
    expect(await run([ACME, ZETA], start, `git checkout -b ${word}-fix`)).toBe(true)
    expect(await run([ACME, ZETA], start, `git tag ${word}-1.0`)).toBe(true)
    expect(await run([ACME, ZETA], start, `gh pr create --title "${word} export" --repo ${start}-org/app`)).toBe(true)
  }
})

test('a single declared domain fences nothing extra', async () => {
  expect(await run([ACME], 'acme', 'git commit -m "zeta rollout"')).toBe(false)
})

test('the other domain terms reach a domain no matter which plugin declares them', async () => {
  const third = decl('third-data', { name: 'third', folders: [`${ROOT}/setup`], terms: ['\\bthird\\b'] })
  expect(await run([ACME, ZETA, third], 'acme', 'git commit -m "third rollout"')).toBe(true)
  expect(await run([third, ZETA, ACME], 'zeta', 'git commit -m "third rollout"')).toBe(true)
})

test('the domain with the higher precedence applies when two own the start folder', async () => {
  const wide = decl('wide-data', { name: 'wide', folders: [`${ROOT}`], terms: ['\\bwide\\b'] }, 5)
  const io = fixtureIo()
  const chosen = await pick(io, [ACME, wide], `${ROOT}/acme`)
  expect('name' in chosen && chosen.name).toBe('wide')
})

test('two domains owning the start folder at the same precedence is a problem', async () => {
  const twin = decl('twin-data', { name: 'twin', folders: [`${ROOT}/acme`], terms: ['\\btwin\\b'] })
  const chosen = await pick(fixtureIo(), [ACME, twin], `${ROOT}/acme`)
  expect('problem' in chosen && chosen.problem).toMatch(/both acme and twin at the same precedence/)
})

test('no declaration at all is a problem, never a pass', async () => {
  const chosen = await pick(fixtureIo(), [], `${ROOT}/acme`)
  expect('problem' in chosen && chosen.problem).toMatch(/no plugin declares a domain/)
})

test('a declaration that owns no folder is a problem naming its plugin', async () => {
  const chosen = await pick(fixtureIo(), [ACME, decl('empty-data', { folders: [] })], `${ROOT}/acme`)
  expect('problem' in chosen && chosen.problem).toMatch(/^empty-data: it lists no folder/)
})

test('a write from a start folder no domain owns carries a warning by default, with neutral starts from all', async () => {
  const withSetup = decl('setup-data', { ...zetaData, neutral_starts: [`${ROOT}/setup`] })
  const write = (start: string) => run([ACME, withSetup], start.replace(`${ROOT}/`, ''), 'touch x', start.replace(`${ROOT}/`, ''))
  expect(await write(`${ROOT}/other`)).toBe(true)
  expect(await write(`${ROOT}/setup`)).toBe(false)
  expect(await run([ACME, ZETA], 'other', 'touch x')).toBe(true)
})

test('deny_unowned_start false in any declaration turns the unowned-start warning off', async () => {
  const quiet = decl('quiet-data', { ...zetaData, deny_unowned_start: false })
  expect(await run([ACME, quiet], 'other', 'touch x')).toBe(false)
  expect(await run([ACME, ZETA], 'other', 'touch x')).toBe(true)
})

test('a session started in an owned folder is unaffected by the unowned-start setting', async () => {
  const quiet = decl('quiet-data', { ...zetaData, deny_unowned_start: false })
  expect(await run([ACME, quiet], 'acme', `touch ${ROOT}/other/x`, 'acme')).toBe(true)
  expect(await run([ACME, ZETA], 'acme', 'touch x', 'acme')).toBe(false)
})

// A stand-in for the engine's `$`: discover reads only the environment, files and settings.
function machine(files: Record<string, string | null>, enabled: Record<string, boolean>) {
  return {
    env: { get: async (name: string) => (name === 'HOME' ? HOME : undefined) },
    settings: { read: async () => enabled },
    fs: {
      read: async (path: string) => {
        if (files[path] == null) throw new Error('ENOENT')
        return files[path]
      },
      stat: async (path: string) => {
        if (files[path] == null) throw new Error('ENOENT')
        return { kind: 'file' }
      },
    },
  }
}

const LIST = `${HOME}/.claude/plugins/installed_plugins.json`
const installed = (...keys: string[]) => JSON.stringify({ plugins: Object.fromEntries(keys.map(k => [k, [{ installPath: `/p/${k.split('@')[0]}` }]])) })

test('discover reads the domain.json of each enabled plugin and names a domain after its plugin by default', async () => {
  const $ = machine({ [LIST]: installed('a@m', 'b@m', 'c@m'), '/p/a/domain.json': JSON.stringify({ name: 'alpha', folders: ['/x'], precedence: 3 }), '/p/b/domain.json': JSON.stringify({ folders: ['/y'] }) }, { 'a@m': true, 'b@m': true, 'c@m': true })
  const found = await discover($)
  expect(found.problems).toEqual([])
  expect(found.declarations.map(d => [d.plugin, d.name, d.precedence])).toEqual([['a', 'alpha', 3], ['b', 'b', 0]])
})

test('discover skips a plugin that is installed and not enabled', async () => {
  const $ = machine({ [LIST]: installed('a@m', 'b@m'), '/p/a/domain.json': JSON.stringify({ folders: ['/x'] }), '/p/b/domain.json': JSON.stringify({ folders: ['/y'] }) }, { 'a@m': true, 'b@m': false })
  expect((await discover($)).declarations.map(d => d.plugin)).toEqual(['a'])
})

test('discover reports a domain.json that is there and cannot be used', async () => {
  const $ = machine({ [LIST]: installed('a@m', 'b@m'), '/p/a/domain.json': '{ nope', '/p/b/domain.json': JSON.stringify({ folders: [] }) }, { 'a@m': true, 'b@m': true })
  const found = await discover($)
  expect(found.declarations).toEqual([])
  expect(found.problems).toHaveLength(2)
  expect(found.problems[0]).toMatch(/^a@m: domain.json cannot be read/)
  expect(found.problems[1]).toMatch(/^b@m: domain.json cannot be used: it lists no folder/)
})

test('discover reports an installed plugins list it cannot read', async () => {
  expect((await discover(machine({}, {}))).problems[0]).toMatch(/the installed plugins cannot be read/)
  expect((await discover(machine({ [LIST]: '{"plugins": []}' }, {}))).problems[0]).toMatch(/no plugins object/)
})

// A shared declaration owns nothing and adds neutral entries to whichever domain the session is in.
const bare = { ...acmeData, neutral_folders: [], neutral_repos: [], neutral_servers: [], neutral_starts: [] }
const BARE = decl('bare-data', bare)
const SHARED = decl('shared-data', { name: 'shared', shared: true, neutral_folders: [`${ROOT}/other`], neutral_repos: ['me/tools'], neutral_starts: [`${ROOT}/setup`] }, 0)
const shared = { ...SHARED, shared: true }

test('without a shared declaration a write into a folder only it lists carries a warning', async () => {
  expect(await run([BARE], 'acme', 'touch x', 'other')).toBe(true)
})

test('a shared declaration makes its neutral folders neutral for every domain', async () => {
  expect(await run([BARE, shared], 'acme', 'touch x', 'other')).toBe(false)
  expect(await run([BARE, ZETA, shared], 'zeta', 'touch x', 'other')).toBe(false)
})

test('a neutral folder from a shared declaration still warns on the domain terms', async () => {
  expect(await run([BARE, shared], 'acme', 'echo AC-12 >> @ROOT@/other/a'.replaceAll('@ROOT@', ROOT), 'acme')).toBe(true)
  expect(await run([BARE, shared], 'acme', 'echo hello >> @ROOT@/other/a'.replaceAll('@ROOT@', ROOT), 'acme')).toBe(false)
})

// The shape a personal layer ships: home-relative folders, repo globs and start folders, and nothing that owns anything.
const CONFIG_SHARED = {
  ...decl('config-shared', {
    name: 'config-shared',
    shared: true,
    neutral_folders: ['~/.claude/settings.json', '~/.claude/plugins'],
    neutral_repos: ['*/core-config'],
    neutral_starts: ['~/core-config'],
  }, 0),
  shared: true,
}

test('a shared declaration in the shipped shape makes home-relative folders neutral for every domain', async () => {
  const target = `${HOME}/.claude/settings.json`
  expect(await run([BARE], 'acme', `touch ${target}`)).toBe(true)
  expect(await run([BARE, CONFIG_SHARED], 'acme', `touch ${target}`)).toBe(false)
  expect(await run([BARE, ZETA, CONFIG_SHARED], 'zeta', `touch ${HOME}/.claude/plugins/x`)).toBe(false)
})

test('a shared declaration in the shipped shape is accepted without problems', () => {
  expect(sharedProblem(CONFIG_SHARED.data)).toBe(undefined)
})

test('a shared declaration alone is not a domain', async () => {
  const chosen = await pick(fixtureIo(), [shared], `${ROOT}/acme`)
  expect('problem' in chosen && chosen.problem).toMatch(/no plugin declares a domain/)
})

test('a shared declaration that lists folders, repos, servers or terms is a problem', async () => {
  for (const extra of [{ folders: ['/x'] }, { repos: ['a/b'] }, { servers: ['s'] }, { terms: ['x'] }, { deny_unowned_start: true }]) {
    const bad = { ...shared, data: { ...shared.data, ...extra } }
    const chosen = await pick(fixtureIo(), [BARE, bad], `${ROOT}/acme`)
    expect('problem' in chosen && chosen.problem).toMatch(/^shared-data: a shared declaration may only list neutral entries/)
  }
})

test('discover reads a shared declaration with no folders, and rejects one that owns something', async () => {
  const $ = machine({ [LIST]: installed('s@m', 'o@m'), '/p/s/domain.json': JSON.stringify({ shared: true, neutral_folders: ['/n'] }), '/p/o/domain.json': JSON.stringify({ shared: true, folders: ['/x'] }) }, { 's@m': true, 'o@m': true })
  const found = await discover($)
  expect(found.declarations.map(d => [d.plugin, d.shared])).toEqual([['s', true]])
  expect(found.problems[0]).toMatch(/^o@m: domain.json cannot be used: a shared declaration may only list neutral entries/)
})

test('an unreadable shared declaration is a problem, so the call warns', async () => {
  const $ = machine({ [LIST]: installed('s@m'), '/p/s/domain.json': '{ nope' }, { 's@m': true })
  expect((await discover($)).problems[0]).toMatch(/^s@m: domain.json cannot be read/)
})

test('neutral starts from a shared declaration apply when no domain owns the start folder', async () => {
  const strict = decl('strict-data', { ...zetaData })
  const at = (start: string) => run([ACME, strict, shared], start, 'touch x', start)
  expect(await at('setup')).toBe(false)
  expect(await at('other')).toBe(true)
})
