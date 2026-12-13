import { expect, test } from 'claude-code/testing'
import { SPEC } from './cases'
import { HOME, ROOT, withRoot } from './fixture'

// The mod end to end over mocked engine calls: the folders below exist, the session starts in
// acme, and `domain.json` is the spec the cases use.
const DOMAIN = withRoot(JSON.stringify({ ...SPEC, terms: ['\\bacme\\b'] }))
const FOLDERS = new Set(['/', ROOT, HOME, `${ROOT}/acme`, `${ROOT}/other`, `${ROOT}/scratch`, `${ROOT}/setup`])

const PLUGIN = '/plugins/acme'
const ZETA_PLUGIN = '/plugins/zeta'
const INSTALLED = JSON.stringify({ plugins: { 'acme-data@m': [{ installPath: PLUGIN }], 'zeta-data@m': [{ installPath: ZETA_PLUGIN }] } })

function machine(on: any, vars: Record<string, string> = {}, failCwd = false, domainText: string | null = DOMAIN, zetaText: string | null = null, enabled: Record<string, boolean> = { 'acme-data@m': true, 'zeta-data@m': true }) {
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
  on('tool.check', () => ({ decision: 'allow' }))
}

const OUT = `${ROOT}/other/a.txt`

function check($: any, tool: string, input: Record<string, unknown>) {
  return $.tool.check({ tool, input })
}

/** The same question as a subagent's loop raises it: with the loop's id. */
function agentCheck($: any, tool: string, input: Record<string, unknown>) {
  return $.tool.check({ tool, input, agentId: 'a1' })
}

test('a write outside the domain is put to a person', async ($, on) => {
  machine(on)
  const out = await check($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('ask')
  expect(out.reason).toContain('outside the acme-data domain')
  expect(out.reason).toContain(OUT)
})

test('the reason says one call is refused, not the task', async ($, on) => {
  machine(on)
  const out = await check($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.reason).toContain('one call, not the task')
  expect(out.reason).toContain('final report')
  expect(out.reason).not.toContain('specified domains')
})

test('a call the model makes is left to the permission check, which asks', async ($, on) => {
  // The harness plays the engine, so its calls carry the engine as their origin. The refusal of a
  // call another plugin issues (origin is that plugin) cannot be raised here.
  machine(on)
  const out = await $.tool.call({ tool: 'Write', file_path: OUT, content: 'hello' })
  expect(out.deny).toBeUndefined()
})

test('a write inside the domain and one into scratch pass', async ($, on) => {
  machine(on)
  const inside = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  const scratch = await check($, 'Bash', { command: `touch ${ROOT}/scratch/a` })
  expect(inside.decision).toBe('allow')
  expect(scratch.decision).toBe('allow')
})

test('a shell write outside the domain is put to a person', async ($, on) => {
  machine(on)
  const out = await check($, 'Bash', { command: `echo hi > ${OUT}` })
  expect(out.decision).toBe('ask')
})

test('a write to a foreign connector is put to a person, a read passes', async ($, on) => {
  machine(on)
  const write = await check($, 'mcp__mail__send_message', { body: 'x' })
  const read = await check($, 'mcp__mail__search_threads', { q: 'x' })
  expect(write.decision).toBe('ask')
  expect(read.decision).toBe('allow')
})

test('the override variable lets everything through', async ($, on) => {
  machine(on, { CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await check($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('allow')
})

test('a guard that fails denies the call', async ($, on) => {
  // No session folder: the verdict throws, and the catch refuses.
  machine(on, {}, true)
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('one call, not the task')
})

test('a missing domain.json puts a write to a person instead of letting it through', async ($, on) => {
  machine(on, {}, false, null)
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('ask')
  expect(out.reason).toContain('could not read the domain declarations')
  expect(out.reason).toContain('one call, not the task')
})

test('a domain.json that does not parse puts a write to a person', async ($, on) => {
  machine(on, {}, false, '{ not json')
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('ask')
})

test('a domain.json that owns no folder puts a write to a person', async ($, on) => {
  machine(on, {}, false, JSON.stringify({ folders: [] }))
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('ask')
})

const STRICT = withRoot(JSON.stringify({ ...SPEC, deny_unowned_start: true, neutral_starts: [`@ROOT@/setup`] }))

test('with deny_unowned_start a write from a session started in no domain is put to a person', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, STRICT)
  const out = await check($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('ask')
})

test('with deny_unowned_start a neutral start folder and a scratch write still run', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/setup` }, false, STRICT)
  const neutral = await check($, 'Write', { file_path: `${ROOT}/setup/a.txt`, content: 'hello' })
  expect(neutral.decision).toBe('allow')
  const scratch = await check($, 'Write', { file_path: `${ROOT}/scratch/a.txt`, content: 'hello' })
  expect(scratch.decision).toBe('allow')
})

test('without deny_unowned_start a session started in no domain is not guarded', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` })
  const out = await check($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('allow')
})

const ZETA = withRoot(JSON.stringify({ name: 'zeta', folders: ['@ROOT@/zeta'], repos: ['zeta-org/*'], terms: ['\\bzeta\\b'] }))

test('a commit carrying a term another installed plugin declares is put to a person', async ($, on) => {
  machine(on, {}, false, DOMAIN, ZETA)
  const out = await check($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(out.decision).toBe('ask')
})

test('the same commit goes through when no other plugin declares that term', async ($, on) => {
  machine(on)
  const out = await check($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(out.decision).toBe('allow')
})

test('a declaration of a plugin that is not enabled is not read', async ($, on) => {
  machine(on, {}, false, DOMAIN, ZETA, { 'acme-data@m': true })
  const out = await check($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(out.decision).toBe('allow')
})

test('a declaration that cannot be parsed puts the call to a person', async ($, on) => {
  machine(on, {}, false, DOMAIN, '{ not json')
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('ask')
})

// A subagent's call is never asked about: an asked call waits for a person with no time limit.

test("a subagent's write outside the domain is refused at once, never asked", async ($, on) => {
  machine(on)
  const out = await agentCheck($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('writes outside the acme-data domain')
  expect(out.reason).toContain(OUT)
})

test("a subagent's refusal says one call is blocked, who can run it, and to report it", async ($, on) => {
  machine(on)
  const out = await agentCheck($, 'Bash', { command: `echo hi > ${OUT}` })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('Only this one call is blocked')
  expect(out.reason).toContain('The main session can run it or approve it')
  expect(out.reason).toContain('Carry on with your other work')
  expect(out.reason).toContain('list this exact call')
  expect(out.reason).toContain('final report')
  expect(out.reason).not.toContain('A person has to approve it')
})

test("a subagent's refused call does not run", async ($, on) => {
  machine(on)
  const out = await $.tool.call({ tool: 'Write', file_path: OUT, content: 'hello', agentId: 'a1' })
  expect(out.isError).toBe(true)
  expect(out.text).toContain('Only this one call is blocked')
})

test("a subagent's write inside the domain, into scratch, and a read all pass", async ($, on) => {
  machine(on)
  const inside = await agentCheck($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  const scratch = await agentCheck($, 'Bash', { command: `touch ${ROOT}/scratch/a` })
  const read = await agentCheck($, 'Bash', { command: `cd ${ROOT}/other && find . -type f | head -5; cat a.txt 2>/dev/null` })
  expect(inside.decision).toBe('allow')
  expect(scratch.decision).toBe('allow')
  expect(read.decision).toBe('allow')
})

test("a subagent's write to a foreign connector is refused at once", async ($, on) => {
  machine(on)
  const out = await agentCheck($, 'mcp__mail__send_message', { body: 'x' })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('Only this one call is blocked')
})

test("a subagent's commit carrying another domain's term is refused at once", async ($, on) => {
  machine(on, {}, false, DOMAIN, ZETA)
  const out = await agentCheck($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(out.decision).toBe('deny')
})

test('the override variable lets a subagent through too', async ($, on) => {
  machine(on, { CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await agentCheck($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.decision).toBe('allow')
})

// What fails closed follows the same rule: the main session is asked, a subagent is refused.

test('with a declaration that cannot be read a subagent is refused at once, with the reason', async ($, on) => {
  machine(on, {}, false, '{ not json')
  const out = await agentCheck($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('The domain declarations cannot be read')
  expect(out.reason).toContain('Only this one call is blocked')
})

test('with no declared domain a subagent is refused at once', async ($, on) => {
  machine(on, {}, false, null)
  const out = await agentCheck($, 'Bash', { command: `echo hi > ${ROOT}/acme/a.txt` })
  expect(out.decision).toBe('deny')
})

const RIVAL = withRoot(JSON.stringify({ name: 'rival', folders: ['@ROOT@/acme'] }))

test('when two domains own the start folder at one precedence the main session is asked', async ($, on) => {
  machine(on, {}, false, DOMAIN, RIVAL)
  const out = await check($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('ask')
  expect(out.reason).toContain('could not read the domain declarations')
})

test('when two domains own the start folder at one precedence a subagent is refused at once', async ($, on) => {
  machine(on, {}, false, DOMAIN, RIVAL)
  const out = await agentCheck($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.decision).toBe('deny')
  expect(out.reason).toContain('Only this one call is blocked')
})

test('a guard that fails denies a subagent as it denies the main session', async ($, on) => {
  machine(on, {}, true)
  const out = await agentCheck($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  expect(out.decision).toBe('deny')
})

// A call that writes nothing cannot cross any fence, so it passes even with no usable declaration.

test('with a declaration that cannot be read a command that only reads still passes', async ($, on) => {
  machine(on, {}, false, '{ not json')
  const command = `cd ${ROOT}/other && find . -type f | head -50; grep -rn acme . | cut -c1-170; cat a.json 2>/dev/null`
  const main = await check($, 'Bash', { command })
  const agent = await agentCheck($, 'Bash', { command })
  const connector = await agentCheck($, 'mcp__mail__search_threads', { q: 'x' })
  expect(main.decision).toBe('allow')
  expect(agent.decision).toBe('allow')
  expect(connector.decision).toBe('allow')
})

test('with a declaration that cannot be read a command that writes is still held back', async ($, on) => {
  machine(on, {}, false, '{ not json')
  const main = await check($, 'Bash', { command: `echo hi > ${ROOT}/acme/a.txt` })
  const commit = await check($, 'Bash', { command: 'git commit -m "anything"' })
  const connector = await check($, 'mcp__mail__send_message', { body: 'x' })
  expect(main.decision).toBe('ask')
  expect(commit.decision).toBe('ask')
  expect(connector.decision).toBe('ask')
})
