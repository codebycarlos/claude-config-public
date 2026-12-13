import { expect, test } from 'claude-code/testing'
import { SPEC } from './cases'
import { HOME, ROOT, withRoot } from './fixture'
import { ALLOW } from './mod'

// The mod end to end over mocked engine calls: the folders below exist, the session starts in
// acme, and `domain.json` is the spec the cases use.
const DOMAIN = withRoot(JSON.stringify({ ...SPEC, terms: ['\\bacme\\b'] }))
const FOLDERS = new Set(['/', ROOT, HOME, `${ROOT}/acme`, `${ROOT}/other`, `${ROOT}/scratch`, `${ROOT}/setup`])

const PLUGIN = '/plugins/acme'
const ZETA_PLUGIN = '/plugins/zeta'
const INSTALLED = JSON.stringify({ plugins: { 'acme-data@m': [{ installPath: PLUGIN }], 'zeta-data@m': [{ installPath: ZETA_PLUGIN }] } })

const asked: string[] = []

function machine(on: any, vars: Record<string, string> = {}, failCwd = false, answer = 'Refuse', domainText: string | null = DOMAIN, zetaText: string | null = null, enabled: Record<string, boolean> = { 'acme-data@m': true, 'zeta-data@m': true }) {
  on('tool.call', { tool: 'AskUserQuestion' }, (_: unknown, e: any) => {
    asked.push(e.questions[0].question)
    return { result: { questions: e.questions, answers: { [e.questions[0].question]: answer } } }
  })
  on('env.get', (_: unknown, e: { name: string }) => ({ value: { HOME, ...vars }[e.name] }))
  on('session.cwd', () => {
    if (failCwd) throw new Error('no folder')
    return { value: `${ROOT}/acme` }
  })
  on('session.root', () => ({ value: `${ROOT}/acme` }))
  on('settings.read', () => ({ value: { enabledPlugins: enabled } }))
  const files: Record<string, string | null> = {
    [`${HOME}/.claude/plugins/installed_plugins.json`]: INSTALLED,
    [`${PLUGIN}/domain.json`]: domainText,
    [`${ZETA_PLUGIN}/domain.json`]: zetaText,
  }
  on('fs.read', (_: unknown, e: { path: string }) => (files[e.path] != null ? { value: files[e.path] } : { deny: 'ENOENT' }))
  on('fs.stat', (_: unknown, e: { path: string }) => {
    if (files[e.path] != null) return { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false, realPath: e.path } }
    return FOLDERS.has(e.path) ? { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: e.path } } : { deny: 'ENOENT' }
  })
  on('process.run', (_: unknown, e: { argv: string[] }) => ({
    value: { exitCode: e.argv[0] === 'git' ? 128 : 0, stdout: e.argv[0] === 'uname' ? 'Linux\n' : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('tool.call', () => ({ result: {} }))
}

test('a write outside the domain the user refuses is denied', async ($, on) => {
  machine(on)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('a write outside the domain the user allows runs', async ($, on) => {
  machine(on, {}, false, ALLOW)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toBeUndefined()
})

test('a subagent write outside the domain is denied without asking', async ($, on) => {
  machine(on, {}, false, ALLOW)
  const out = await $.tool.call({ tool: 'Write', agentId: 'a1', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toContain('Ask the user in the main session')
})

test('a write inside the domain and one into scratch pass', async ($, on) => {
  machine(on)
  const inside = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  const scratch = await $.tool.call({ tool: 'Bash', command: `touch ${ROOT}/scratch/a` })
  expect(inside.deny).toBeUndefined()
  expect(scratch.deny).toBeUndefined()
})

test('a shell write outside the domain is denied', async ($, on) => {
  machine(on)
  const out = await $.tool.call({ tool: 'Bash', command: `echo hi > ${ROOT}/other/a.txt` })
  expect(out.deny).toBeDefined()
})

test('a write to a foreign connector is denied, a read passes', async ($, on) => {
  machine(on)
  const write = await $.tool.call({ tool: 'mcp__mail__send_message', body: 'x' })
  const read = await $.tool.call({ tool: 'mcp__mail__search_threads', q: 'x' })
  expect(write.deny).toBeDefined()
  expect(read.deny).toBeUndefined()
})

test('the override variable lets everything through', async ($, on) => {
  machine(on, { CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toBeUndefined()
})

test('a guard that fails denies the call', async ($, on) => {
  // No session folder: the verdict throws, and the catch refuses.
  machine(on, {}, true)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  expect(out.deny).toBeDefined()
})

test('a missing domain.json refuses a write instead of letting it through', async ($, on) => {
  machine(on, {}, false, 'Refuse', null)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('a domain.json that does not parse refuses a write', async ($, on) => {
  machine(on, {}, false, 'Refuse', '{ not json')
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('a domain.json that owns no folder refuses a write', async ($, on) => {
  machine(on, {}, false, 'Refuse', JSON.stringify({ folders: [] }))
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

const STRICT = withRoot(JSON.stringify({ ...SPEC, deny_unowned_start: true, neutral_starts: [`@ROOT@/setup`] }))

test('with deny_unowned_start a write from a session started in no domain is refused', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, 'Refuse', STRICT)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('with deny_unowned_start a neutral start folder and a scratch write still run', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/setup` }, false, 'Refuse', STRICT)
  const neutral = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/setup/a.txt`, content: 'hello' })
  expect(neutral.deny).toBeUndefined()
  const scratch = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/scratch/a.txt`, content: 'hello' })
  expect(scratch.deny).toBeUndefined()
})

test('without deny_unowned_start a session started in no domain is not guarded', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` })
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toBeUndefined()
})

const ZETA = withRoot(JSON.stringify({ name: 'zeta', folders: ['@ROOT@/zeta'], repos: ['zeta-org/*'], terms: ['\\bzeta\\b'] }))

test('a commit carrying a term another installed plugin declares is refused', async ($, on) => {
  machine(on, {}, false, 'Refuse', DOMAIN, ZETA)
  const out = await $.tool.call({ tool: 'Bash', command: 'git commit -m "zeta rollout"' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('the same commit goes through when no other plugin declares that term', async ($, on) => {
  machine(on)
  const out = await $.tool.call({ tool: 'Bash', command: 'git commit -m "zeta rollout"' })
  expect(out.deny).toBeUndefined()
})

test('a declaration of a plugin that is not enabled is not read', async ($, on) => {
  machine(on, {}, false, 'Refuse', DOMAIN, ZETA, { 'acme-data@m': true })
  const out = await $.tool.call({ tool: 'Bash', command: 'git commit -m "zeta rollout"' })
  expect(out.deny).toBeUndefined()
})

test('a declaration that cannot be parsed refuses the call', async ($, on) => {
  machine(on, {}, false, 'Refuse', DOMAIN, '{ not json')
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.deny).toContain('You are doing work outside of the specified domains.')
})

test('the question names the domain the session started in', async ($, on) => {
  asked.length = 0
  machine(on, {}, false, ALLOW)
  const out = await $.tool.call({ tool: 'Write', file_path: `${ROOT}/other/a.txt`, content: 'hello' })
  expect(out.deny).toBeUndefined()
  expect(asked[0]).toContain('outside the acme-data domain')
})
