import { expect, test } from 'claude-code/testing'
import { SPEC } from './cases'
import { HOME, ROOT, withRoot } from './fixture'
import { MOD_CALL, POLICY_TOOL, domainGuard } from './mod'

// The mod end to end over mocked engine calls: the folders below exist, the session starts in
// acme, and `domain.json` is the spec the cases use.
const DOMAIN = withRoot(JSON.stringify({ ...SPEC, terms: ['\\bacme\\b'] }))
const FOLDERS = new Set(['/', ROOT, HOME, `${ROOT}/acme`, `${ROOT}/other`, `${ROOT}/scratch`, `${ROOT}/setup`])

const PLUGIN = '/plugins/acme'
const ZETA_PLUGIN = '/plugins/zeta'
const INSTALLED = JSON.stringify({ plugins: { 'acme-data@m': [{ installPath: PLUGIN }], 'zeta-data@m': [{ installPath: ZETA_PLUGIN }] } })

function machine(on: any, vars: Record<string, string> = {}, failCwd = false, domainText: string | null = DOMAIN, zetaText: string | null = null, enabled: Record<string, boolean> = { 'acme-data@m': true, 'zeta-data@m': true }, installed = INSTALLED) {
  on('env.get', (_: unknown, e: { name: string }) => ({ value: { HOME, ...vars }[e.name] }))
  on('session.cwd', () => {
    if (failCwd) throw new Error('no folder')
    return { value: `${ROOT}/acme` }
  })
  on('session.root', () => ({ value: `${ROOT}/acme` }))
  on('settings.read', () => ({ value: { enabledPlugins: enabled } }))
  const files: Record<string, string | null> = {
    [`${HOME}/.claude/plugins/installed_plugins.json`]: installed,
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

/** The call as the model makes it; the agent id is set when a subagent makes it. */
function run($: any, tool: string, input: Record<string, unknown>, agentId?: string) {
  return $.tool.call({ tool, ...input, ...(agentId ? { agentId } : {}) })
}

const warnings = (out: any): string[] => (out.context ?? []).filter((c: string) => c.startsWith('Domain guard:'))
const warned = (out: any): boolean => warnings(out).length > 0

test('a write outside the domain runs and the agent reads a warning', async ($, on) => {
  machine(on)
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(out.deny).toBeUndefined()
  expect(out.result).toEqual({})
  expect(warnings(out)[0]).toContain('outside the acme-data domain')
  expect(warnings(out)[0]).toContain(OUT)
})

test('the warning says nothing was blocked and what to do', async ($, on) => {
  machine(on)
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(warnings(out)[0]).toContain('Nothing was blocked')
  expect(warnings(out)[0]).toContain('undo it and keep the work inside the domain')
  expect(warnings(out)[0]).not.toContain('specified domains')
})

test('a write inside the domain and one into scratch carry no warning', async ($, on) => {
  machine(on)
  const inside = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  const scratch = await run($, 'Bash', { command: `touch ${ROOT}/scratch/a` })
  expect(warned(inside)).toBe(false)
  expect(warned(scratch)).toBe(false)
})

test('a shell write outside the domain runs with a warning', async ($, on) => {
  machine(on)
  const out = await run($, 'Bash', { command: `echo hi > ${OUT}` })
  expect(out.deny).toBeUndefined()
  expect(warned(out)).toBe(true)
})

test('a write to a foreign connector warns, a read does not', async ($, on) => {
  machine(on)
  const write = await run($, 'mcp__mail__send_message', { body: 'x' })
  const read = await run($, 'mcp__mail__search_threads', { q: 'x' })
  expect(warned(write)).toBe(true)
  expect(warned(read)).toBe(false)
})

test('the override variable lets everything through without a warning', async ($, on) => {
  machine(on, { CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(warned(out)).toBe(false)
})

test('a guard that fails refuses the call and says how to carry on', async ($, on) => {
  // No session folder: the verdict throws, and the catch refuses this one call.
  machine(on, {}, true)
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' })
  expect(out.deny).toContain('Only this one call is blocked')
  expect(out.deny).toContain('final report')
})

test('a missing domain.json leaves the session unguarded', async ($, on) => {
  machine(on, {}, false, null)
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(out.deny).toBeUndefined()
  expect(warned(out)).toBe(false)
})

test('a domain.json that does not parse is left out, so the guard has nothing to apply', async ($, on) => {
  machine(on, {}, false, '{ not json')
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(warned(out)).toBe(false)
})

test('a domain.json that owns no folder is left out, so the guard has nothing to apply', async ($, on) => {
  machine(on, {}, false, JSON.stringify({ folders: [] }))
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(warned(out)).toBe(false)
})

test('an installed plugins list that cannot be read warns on a write', async ($, on) => {
  machine(on, {}, false, DOMAIN, null, undefined, '{ not json')
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  expect(warnings(out)[0]).toContain('cannot be read')
  expect(warnings(out)[0]).toContain('Nothing was blocked')
})

const STRICT = withRoot(JSON.stringify({ ...SPEC, neutral_starts: [`@ROOT@/setup`], deny_unowned_start: true }))
const QUIET = withRoot(JSON.stringify({ ...SPEC }))

test('a write from a session started in no domain warns once a declaration opts in', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, STRICT)
  const out = await run($, 'Write', { file_path: `${ROOT}/elsewhere/a.txt`, content: 'hello' })
  expect(warned(out)).toBe(true)
  expect(out.deny).toBeUndefined()
  expect(warnings(out)[0]).toContain('a folder no domain owns')
  expect(warnings(out)[0]).toContain('Nothing was blocked')
  expect(warnings(out)[0]).not.toContain('no declared domain domain')
})

const SETUP = JSON.stringify({ shared: true, neutral_starts: [`${ROOT}/setup`] })

test('a shared neutral start folder and a write into the start folder carry no warning', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/setup` }, false, STRICT, SETUP)
  const neutral = await run($, 'Write', { file_path: `${ROOT}/elsewhere/a.txt`, content: 'hello' })
  expect(warned(neutral)).toBe(false)
})

test('a neutral start folder a domain lists for itself does not reach a session in no domain', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/setup` }, false, STRICT)
  const out = await run($, 'Write', { file_path: `${ROOT}/elsewhere/a.txt`, content: 'hello' })
  expect(warned(out)).toBe(true)
})

test('by default a session started in no domain is not guarded', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, QUIET)
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(warned(out)).toBe(false)
})

const ZETA = withRoot(JSON.stringify({ name: 'zeta', folders: ['@ROOT@/zeta'], repos: ['zeta-org/*'], terms: ['\\bzeta\\b'] }))

test('a commit carrying a term another installed plugin declares warns', async ($, on) => {
  machine(on, {}, false, DOMAIN, ZETA)
  const out = await run($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(warned(out)).toBe(true)
})

test('the same commit carries no warning when no other plugin declares that term', async ($, on) => {
  machine(on)
  const out = await run($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(warned(out)).toBe(false)
})

test('a declaration of a plugin that is not enabled is not read', async ($, on) => {
  machine(on, {}, false, DOMAIN, ZETA, { 'acme-data@m': true })
  const out = await run($, 'Bash', { command: 'git commit -m "zeta rollout"' })
  expect(warned(out)).toBe(false)
})

test('a declaration that cannot be parsed leaves the others in force', async ($, on) => {
  machine(on, {}, false, DOMAIN, '{ not json')
  const inside = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  const outside = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(warned(inside)).toBe(false)
  expect(warnings(outside)[0]).toContain('outside the acme-data domain')
})

// A subagent reads the same warning as the main session: nothing is asked, so nothing can wait.

test("a subagent's write outside the domain runs and carries the warning", async ($, on) => {
  machine(on)
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' }, 'a1')
  expect(out.deny).toBeUndefined()
  expect(out.isError).toBeUndefined()
  expect(warnings(out)[0]).toContain('outside the acme-data domain')
  expect(warnings(out)[0]).toContain(OUT)
})

test("a subagent's write inside the domain, into scratch, and a read carry no warning", async ($, on) => {
  machine(on)
  const inside = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' }, 'a1')
  const scratch = await run($, 'Bash', { command: `touch ${ROOT}/scratch/a` }, 'a1')
  const read = await run($, 'Bash', { command: `cd ${ROOT}/other && find . -type f | head -5; cat a.txt 2>/dev/null` }, 'a1')
  expect(warned(inside)).toBe(false)
  expect(warned(scratch)).toBe(false)
  expect(warned(read)).toBe(false)
})

test("a subagent's write to a foreign connector warns", async ($, on) => {
  machine(on)
  const out = await run($, 'mcp__mail__send_message', { body: 'x' }, 'a1')
  expect(warned(out)).toBe(true)
})

test('the override variable lets a subagent through without a warning', async ($, on) => {
  machine(on, { CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await run($, 'Write', { file_path: OUT, content: 'hello' }, 'a1')
  expect(warned(out)).toBe(false)
})

test('when two domains own the start folder at one precedence the first declared applies and the tie is logged once', async ($, on) => {
  const RIVAL = withRoot(JSON.stringify({ name: 'rival', folders: ['@ROOT@/acme'] }))
  const logs: string[] = []
  on('ui.log', (_: unknown, e: any) => {
    logs.push(JSON.stringify(e))
    return { value: undefined }
  })
  machine(on, {}, false, DOMAIN, RIVAL)
  const first = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'hello' })
  const second = await run($, 'Write', { file_path: OUT, content: 'hello' })
  expect(warned(first)).toBe(false)
  expect(warnings(second)[0]).toContain('outside the acme-data domain')
  expect(logs.filter(l => l.includes('same precedence'))).toHaveLength(1)
})

test('a guard that fails refuses a subagent call the same way', async ($, on) => {
  machine(on, {}, true)
  const out = await run($, 'Write', { file_path: `${ROOT}/acme/a.txt`, content: 'x' }, 'a1')
  expect(out.deny).toContain('Only this one call is blocked')
})

// A call that writes nothing cannot cross any fence, so it carries no warning even with no usable declaration.

test('with an installed plugins list that cannot be read a command that only reads carries no warning', async ($, on) => {
  machine(on, {}, false, DOMAIN, null, undefined, '{ not json')
  const command = `cd ${ROOT}/other && find . -type f | head -50; grep -rn acme . | cut -c1-170; cat a.json 2>/dev/null`
  const main = await run($, 'Bash', { command })
  const agent = await run($, 'Bash', { command }, 'a1')
  const connector = await run($, 'mcp__mail__search_threads', { q: 'x' }, 'a1')
  expect(warned(main)).toBe(false)
  expect(warned(agent)).toBe(false)
  expect(warned(connector)).toBe(false)
})

test('with an installed plugins list that cannot be read a command that writes carries a warning', async ($, on) => {
  machine(on, {}, false, DOMAIN, null, undefined, '{ not json')
  const main = await run($, 'Bash', { command: `echo hi > ${ROOT}/acme/a.txt` })
  const commit = await run($, 'Bash', { command: 'git commit -m "anything"' })
  const connector = await run($, 'mcp__mail__send_message', { body: 'x' })
  expect(warned(main)).toBe(true)
  expect(warned(commit)).toBe(true)
  expect(warned(connector)).toBe(true)
})

test('nothing is asked or denied: the permission check is never involved', async ($, on) => {
  machine(on)
  const check = await $.tool.check({ tool: 'Write', input: { file_path: OUT, content: 'hello' }, agentId: 'a1' })
  expect(check.decision).toBe('allow')
})

// A call another plugin issues through `$.tool.call` shows its issuer no context, so a crossing one is refused.
// The test kit's `$` carries no `env` or `fs`, so the guard's own hook runs here over a stub built from the same mocks.
function hooked(vars: Record<string, string> = {}, domainText: string | null = DOMAIN, installed = INSTALLED) {
  const handlers: Array<(...a: any[]) => any> = []
  domainGuard(((_event: string, _matcher: unknown, fn: (...a: any[]) => any) => {
    handlers.push(fn)
    return { catch: () => undefined }
  }) as never)
  const mocks: Record<string, (...a: any[]) => any> = {}
  machine((event: string, fn: (...a: any[]) => any) => { mocks[event] = fn }, vars, false, domainText, null, undefined, installed)
  const settle = (r: any) => {
    if (r && 'deny' in r) throw new Error(r.deny)
    return r?.value
  }
  const engine = {
    env: { get: async (name: string) => mocks['env.get']!(null, { name }).value },
    session: { cwd: async () => mocks['session.cwd']!().value, root: async () => mocks['session.root']!().value },
    settings: { read: async ({ key }: { key: string }) => mocks['settings.read']!().value[key] },
    fs: {
      read: async (path: string) => settle(mocks['fs.read']!(null, { path })),
      stat: async (path: string) => settle(mocks['fs.stat']!(null, { path })),
    },
    process: { run: async (argv: string[]) => mocks['process.run']!(null, { argv }).value },
    ui: { log: () => undefined },
  }
  return (e: Record<string, unknown>, next: unknown) => handlers[0]!(engine, e, next)
}

const fromPlugin = (plugin: string) => Object.assign(async () => ({ ran: true }), { origin: { plugin } })

test('a crossing call issued by another plugin is refused with the plugin message', async () => {
  const guard = hooked()
  const out = await guard({ tool: 'Write', file_path: OUT, content: 'x' }, fromPlugin('other-plugin'))
  expect(out.deny).toBe(MOD_CALL)
})

test('a call issued by another plugin that stays inside the domain runs', async () => {
  const guard = hooked()
  const out = await guard({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'x' }, fromPlugin('other-plugin'))
  expect(out.ran).toBe(true)
})

test('a crossing call issued by the engine runs with a warning', async () => {
  const guard = hooked()
  const out = await guard({ tool: 'Write', file_path: OUT, content: 'x' }, fromPlugin('engine'))
  expect(out.ran).toBe(true)
  expect(warned(out)).toBe(true)
})

test('a call issued by another plugin is refused when the installed plugins list cannot be read and it writes', async () => {
  const guard = hooked({}, DOMAIN, '{ not json')
  const out = await guard({ tool: 'Write', file_path: `${ROOT}/acme/a.txt`, content: 'x' }, fromPlugin('other-plugin'))
  expect(out.deny).toBe(MOD_CALL)
})

test('a call issued by another plugin that only reads runs when the installed plugins list cannot be read', async () => {
  const guard = hooked({}, DOMAIN, '{ not json')
  const out = await guard({ tool: 'Bash', command: `cd ${ROOT}/other && cat a.json` }, fromPlugin('other-plugin'))
  expect(out.ran).toBe(true)
})

test('a write issued by another plugin from an opted-in session started in no domain is refused, and a write into its start folder runs', async () => {
  const guard = hooked({ CLAUDE_PROJECT_DIR: `${ROOT}/other` }, STRICT)
  const refused = await guard({ tool: 'Write', file_path: `${ROOT}/elsewhere/a.txt`, content: 'x' }, fromPlugin('other-plugin'))
  const inside = await guard({ tool: 'Write', file_path: OUT, content: 'x' }, fromPlugin('other-plugin'))
  expect(refused.deny).toBe(MOD_CALL)
  expect(inside.ran).toBe(true)
})

test('a connector write issued by another plugin is refused and a read runs', async () => {
  const guard = hooked()
  const write = await guard({ tool: 'mcp__mail__send_message', body: 'x' }, fromPlugin('other-plugin'))
  const read = await guard({ tool: 'mcp__mail__search_threads', q: 'x' }, fromPlugin('other-plugin'))
  expect(write.deny).toBe(MOD_CALL)
  expect(read.ran).toBe(true)
})

test('a shell write issued by another plugin is refused outside the domain and runs inside it', async () => {
  const guard = hooked()
  const outside = await guard({ tool: 'Bash', command: `echo hi > ${OUT}` }, fromPlugin('other-plugin'))
  const inside = await guard({ tool: 'Bash', command: `echo hi > ${ROOT}/acme/a.txt` }, fromPlugin('other-plugin'))
  const read = await guard({ tool: 'Bash', command: `cat ${OUT}` }, fromPlugin('other-plugin'))
  expect(outside.deny).toBe(MOD_CALL)
  expect(inside.ran).toBe(true)
  expect(read.ran).toBe(true)
})

test('the override variable lets a call issued by another plugin through', async () => {
  const guard = hooked({ CLAUDE_DOMAIN_OVERRIDE: '1' })
  const out = await guard({ tool: 'Write', file_path: OUT, content: 'x' }, fromPlugin('other-plugin'))
  expect(out.ran).toBe(true)
})

// The policy tool: another installed plugin reads the owning domain's policy through `$.tool.call`.
const POLICIED = withRoot(JSON.stringify({ ...SPEC, terms: ['\\bacme\\b'], policy: { merge: { deny_gh_merge: true, reason: 'Use the queue.' }, checker_tool: 'mcp__acme__check' } }))

test('the policy tool returns the policy of the domain that owns the start folder', async ($, on) => {
  machine(on, {}, false, POLICIED)
  const out = await $.tool.call({ tool: POLICY_TOOL })
  expect(JSON.parse(out.result)).toEqual({ merge: { deny_gh_merge: true, reason: 'Use the queue.' }, checker_tool: 'mcp__acme__check' })
})

test('the policy tool returns an empty policy for a session started in no domain', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, POLICIED)
  const out = await $.tool.call({ tool: POLICY_TOOL })
  expect(JSON.parse(out.result)).toEqual({})
})

test('the policy tool is registered when the session starts', async ($, on) => {
  const registered: string[] = []
  on('tool.register', (_: unknown, e: { name: string }) => {
    registered.push(e.name)
    return { value: { tool: POLICY_TOOL } }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  machine(on)
  await $.session.start({ cwd: `${ROOT}/acme` })
  expect(registered).toContain('policy')
})

const FORBIDS = withRoot(JSON.stringify({ ...SPEC, terms: ['\\bacme\\b'], guide: `@ROOT@/acme/GUIDE.md`, forbidden_commands: [{ pattern: '\\bgh\\s+pr\\s+create\\b', reason: 'No pull requests here.' }] }))

test('a command the domain forbids runs and the agent reads the reason', async ($, on) => {
  machine(on, {}, false, FORBIDS)
  const out = await run($, 'Bash', { command: 'gh pr create --fill' })
  expect(out.deny).toBeUndefined()
  expect(warnings(out).some((w: string) => w.includes('No pull requests here.'))).toBe(true)
})

test('a command that is not forbidden carries no forbidden-command warning', async ($, on) => {
  machine(on, {}, false, FORBIDS)
  const out = await run($, 'Bash', { command: 'git status' })
  expect(warnings(out).some((w: string) => w.includes('No pull requests here.'))).toBe(false)
})

// The model can send a payload the guard cannot read. The call runs, with no warning and no refusal.
test('a payload the guard cannot read passes without a warning or a refusal', async ($, on) => {
  machine(on)
  const odd: Array<[string, Record<string, unknown>]> = [
    ['Write', { file_path: 42, content: 'x' }],
    ['Write', { file_path: ['a', 'b'], content: 'x' }],
    ['Write', {}],
    ['Bash', { command: ['touch', 'x'] }],
    ['Bash', { command: 7 }],
    ['Bash', {}],
  ]
  for (const [tool, input] of odd) {
    const out = await run($, tool, input)
    expect(out.deny).toBeUndefined()
    expect(warned(out)).toBe(false)
  }
})

test('a payload with no readable path passes in a session started in no domain, and a string path beside a wrong-typed field is still checked', async ($, on) => {
  machine(on, { CLAUDE_PROJECT_DIR: `${ROOT}/other` }, false, STRICT)
  for (const input of [{ file_path: 42, content: 'x' }, {}, { file_path: ['a'], content: 'x' }]) {
    const out = await run($, 'Write', input)
    expect(out.deny).toBeUndefined()
    expect(warned(out)).toBe(false)
  }
  expect(warned(await run($, 'Write', { file_path: `${ROOT}/elsewhere/a.txt`, content: 42 }))).toBe(true)
  expect(warned(await run($, 'Bash', { command: 7 }))).toBe(false)
})

test('in a domain session a string path beside a wrong-typed field is still checked', async ($, on) => {
  machine(on)
  expect(warned(await run($, 'Write', { file_path: OUT, content: 42 }))).toBe(true)
  expect(warned(await run($, 'Write', { file_path: 42, content: 'x' }))).toBe(false)
})

// The guard asks the engine for the real path, and `ioFor` folds a `..` first: take that away and a write can leave the domain unseen.
test('a dot-dot path that leaves the domain warns, and one that stays inside does not', async ($, on) => {
  machine(on)
  expect(warned(await run($, 'Write', { file_path: `${ROOT}/acme/../other/a.txt`, content: 'x' }))).toBe(true)
  expect(warned(await run($, 'Write', { file_path: `${ROOT}/acme/sub/../a.txt`, content: 'x' }))).toBe(false)
  expect(warned(await run($, 'Bash', { command: `touch ${ROOT}/acme/../other/a.txt` }))).toBe(true)
})
