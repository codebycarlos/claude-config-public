import { expect, test } from 'claude-code/testing'
import { forbiddenOf, guideOf, hints } from './hints'
import { fixtureIo, ROOT } from './fixture'

const ACME = `${ROOT}/acme`
const OTHER = `${ROOT}/other`
const REASON = 'Branches reach main through the merger.'

function declaration(name: string, extra: Record<string, unknown>) {
  return { plugin: name, name, precedence: 0, data: { name, folders: [ACME], ...extra } }
}

const run = (declarations: ReturnType<typeof declaration>[], tool: string, input: Record<string, unknown>, cwd: string, start: string) =>
  hints({ ...fixtureIo(), cwd }, declarations, tool, input, cwd, start)

test('a declaration with no guide and no forbidden commands says nothing', async () => {
  const notes = await run([declaration('plain', {})], 'Bash', { command: 'gh pr create' }, ACME, OTHER)
  expect(notes).toEqual([])
})

test('a session that started outside the domain is pointed at the guide once', async () => {
  const d = declaration('pointed', { guide: '~/guide/AGENTS.md' })
  const first = await run([d], 'Bash', { command: 'ls' }, ACME, OTHER)
  expect(first).toHaveLength(1)
  expect(first[0]).toContain('/home/tester/guide/AGENTS.md')
  expect(first[0]).toContain('pointed domain')
  expect(await run([d], 'Bash', { command: 'ls' }, ACME, OTHER)).toEqual([])
})

test('a file path in the domain counts as working there', async () => {
  const d = declaration('filed', { guide: '/g/AGENTS.md' })
  const notes = await run([d], 'Edit', { file_path: `${ACME}/a.txt` }, OTHER, OTHER)
  expect(notes).toHaveLength(1)
})

test('a session that started in the domain, or never works in it, is not pointed anywhere', async () => {
  const d = declaration('inside', { guide: '/g/AGENTS.md' })
  expect(await run([d], 'Bash', { command: 'ls' }, ACME, ACME)).toEqual([])
  const away = declaration('away', { guide: '/g/AGENTS.md' })
  expect(await run([away], 'Bash', { command: 'ls' }, OTHER, OTHER)).toEqual([])
})

test('a forbidden command warns with the reason in the domain, from a session started there or elsewhere', async () => {
  const d = declaration('forbids', { forbidden_commands: [{ pattern: '\\bgh\\s+pr\\s+create\\b', reason: REASON }] })
  const there = await run([d], 'Bash', { command: 'gh pr create --fill' }, ACME, ACME)
  expect(there).toHaveLength(1)
  expect(there[0]).toContain(REASON)
  expect(there[0]).toContain('Nothing was blocked')
  expect(await run([d], 'Bash', { command: 'gh pr create' }, ACME, OTHER)).toHaveLength(1)
})

test('a forbidden command outside the domain, or a command that does not match, says nothing', async () => {
  const d = declaration('quiet', { forbidden_commands: [{ pattern: '\\bgit\\s+push\\b[^;&|]*\\bmain\\b', reason: REASON }] })
  expect(await run([d], 'Bash', { command: 'git push origin main' }, OTHER, OTHER)).toEqual([])
  expect(await run([d], 'Bash', { command: 'git push origin hey-1-branch' }, ACME, ACME)).toEqual([])
  expect(await run([d], 'Edit', { file_path: `${ACME}/a.txt` }, ACME, ACME)).toEqual([])
})

test('a pattern that is not a regex and an entry with no reason add no rule', async () => {
  expect(forbiddenOf({ forbidden_commands: [{ pattern: 'x' }, { reason: 'y' }, 'z', { pattern: '', reason: 'r' }] })).toEqual([])
  expect(forbiddenOf({ forbidden_commands: 'git push' })).toEqual([])
  const d = declaration('broken', { forbidden_commands: [{ pattern: '(', reason: REASON }] })
  expect(await run([d], 'Bash', { command: 'git push' }, ACME, ACME)).toEqual([])
})

test('the guide is read only as a non-empty string', () => {
  expect(guideOf({ guide: 'a' })).toBe('a')
  expect(guideOf({ guide: '' })).toBeUndefined()
  expect(guideOf({ guide: 4 })).toBeUndefined()
  expect(guideOf({})).toBeUndefined()
})

test('a shared declaration is skipped', async () => {
  const d = { ...declaration('shared', { guide: '/g' }), shared: true }
  expect(await run([d], 'Bash', { command: 'ls' }, ACME, OTHER)).toEqual([])
})
