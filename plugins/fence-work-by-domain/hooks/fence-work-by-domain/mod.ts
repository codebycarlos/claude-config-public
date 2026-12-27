// The domain guard mod: a call that writes outside the domain the session started in runs, and the
// agent that made it reads a warning after the result, so nothing waits on a prompt. The domains come from the `domain.json` files of the enabled plugins
// (domains.ts); the engine calls reach the machine through `$`, and the verdict itself lives in
// guard.ts, which knows nothing about the engine.

import type { Register } from 'claude-code'
import { UNOWNED, discover, pick } from './domains'
import { bashWrites, mcpWrite, verdict } from './guard'
import type { Io } from './guard'
import { hints } from './hints'
import { readOwnership, readPolicy } from './policy'
import { readForeignTerms } from './terms'
import { dirname, basename, isAbs, join, normpath } from './posix'

type Engine = any

const GIT_TIMEOUT_MS = 10000
const TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|Bash|mcp__.*)$/
const FILE_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/

let foldCasePromise: Promise<boolean> | undefined

function foldCase($: Engine): Promise<boolean> {
  const known = foldCasePromise ?? $.process
    .run(['uname'])
    .then((r: { stdout: string }) => r.stdout.trim() === 'Darwin')
    .catch(() => false)
  foldCasePromise = known
  return known
}

/** The environment as a map, read from `env` once a command needs it. */
async function readEnv($: Engine): Promise<Record<string, string>> {
  const env: Record<string, string> = {}
  try {
    const { stdout } = await $.process.run(['env'])
    for (const line of stdout.split('\n')) {
      const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line)
      if (match) env[match[1]!] = match[2]!
    }
  } catch {
    // A shell variable then stays literal in the command, as it does for an unset name.
  }
  return env
}

export async function ioFor($: Engine, cwd: string, withEnv: boolean): Promise<Io> {
  const cache = new Map<string, string>()
  const stat = (path: string) => $.fs.stat(path, { resolve: true }).catch(() => undefined)
  const realpath = async (path: string): Promise<string> => {
    const abs = normpath(isAbs(path) ? path : join(cwd, path))
    const hit = cache.get(abs)
    if (hit !== undefined) return hit
    const tail: string[] = []
    let current = abs
    for (;;) {
      const st = await stat(current)
      if (st?.realPath !== undefined) {
        const real = normpath(join(st.realPath, ...tail))
        cache.set(abs, real)
        return real
      }
      const parent = dirname(current)
      if (parent === current || basename(current) === '') return abs
      tail.unshift(basename(current))
      current = parent
    }
  }
  const env = withEnv ? await readEnv($) : {}
  return {
    cwd,
    home: (await $.env.get('HOME')) ?? '',
    env,
    foldCase: await foldCase($),
    realpath,
    isDir: async (path: string) => (await stat(path))?.kind === 'dir',
    git: async (path: string, args: string[]) => {
      try {
        const out = await $.process.run(['git', '-C', path, ...args], { timeoutMs: GIT_TIMEOUT_MS })
        return out.exitCode === 0 ? out.stdout : null
      } catch {
        return null
      }
    },
    readText: async (path: string) => {
      try {
        return await $.fs.read(path)
      } catch {
        return ''
      }
    },
  }
}

const told = new Set<string>()

/** Logs a notice the first time it is seen in this process, so a repeated write does not repeat it. */
export function noteOnce($: Engine, text: string): void {
  if (told.has(text)) return
  told.add(text)
  $.ui.log(text)
}

/** Stands for the domain's name when the declarations cannot say which domain applies. */
export const UNKNOWN = 'declared'

/** Whether the call writes anything at all, which needs no domain to answer. */
async function writes(io: Io, tool: string, input: Record<string, unknown>, cwd: string): Promise<boolean> {
  if (FILE_TOOLS.test(tool)) return true
  if (tool.startsWith('mcp__')) return mcpWrite(tool.split('__')[2] ?? '')
  if (tool !== 'Bash') return false
  const found = await bashWrites(io, String(input.command ?? ''), cwd)
  return found.some(([kind, path]) => !(kind === 'path' && path.startsWith('/dev/')))
}

/**
 * The domain name when the call crosses the fence, UNKNOWN when it writes and the declarations
 * cannot be used, or false when it stays inside. A call that writes nothing never crosses.
 */
export async function crosses($: Engine, e: Record<string, unknown>, notes?: string[]): Promise<string | false> {
  if ((await $.env.get('CLAUDE_DOMAIN_OVERRIDE')) === '1') return false
  const cwd: string = await $.session.cwd()
  const start: string = (await $.env.get('CLAUDE_PROJECT_DIR')) || (await $.session.root()) || cwd
  const tool = String(e.tool)
  const io = await ioFor($, cwd, tool === 'Bash')
  const { tool: _tool, tool_use_id: _id, ...input } = e
  const found = await discover($)
  for (const problem of found.problems) noteOnce($, `Domain guard leaves one declaration out: ${problem}`)
  const wantsNotes = notes !== undefined ? !found.failure : false
  if (wantsNotes) notes!.push(...(await hints(io, found.declarations, tool, input, cwd, start)))
  const chosen = found.failure ? { problem: found.failure } : await pick(io, found.declarations, start)
  if ('problem' in chosen) {
    if (!(await writes(io, tool, input, cwd))) return false
    $.ui.log(`Domain guard cannot tell which domain applies, so a call that writes is not let through: ${chosen.problem}`)
    return UNKNOWN
  }
  if (chosen.notice) noteOnce($, `Domain guard: ${chosen.notice}`)
  return (await verdict(chosen.domain, io, { tool, input, start, cwd })) ? chosen.name : false
}

export const BLOCKED = 'This call reaches outside the domain this session started in.'
export const MOD_CALL = `${BLOCKED} A plugin issued it, and a warning cannot be shown for a call a plugin issues, so it is refused. Run the call from the main session instead.`
const NOT_BLOCKED = 'Nothing was blocked.'
export const FAILED = 'The domain guard failed, so it refuses this call to be safe. Only this one call is blocked: carry on with your other work, and list this exact call (tool, and path or command) in your final report so the main session can run it.'

function target(input: Record<string, unknown>): string {
  const where = input.file_path ?? input.notebook_path ?? input.command ?? ''
  const text = String(where)
  return text.length > 200 ? `${text.slice(0, 200)}...` : text
}

/** What the agent reads after a call that crossed the fence: what was noticed, and what to do. */
export function warning(tool: string, name: string, input: Record<string, unknown>): string {
  const where = target(input)
  const at = where ? `: ${where}` : ''
  if (name === UNKNOWN) {
    return `Domain guard: the domain declarations cannot be read, so it cannot tell whether this ${tool} call stays inside the domain${at}. ${NOT_BLOCKED} Check that the target belongs to this session's domain, and say in your report that the declarations are unreadable.`
  }
  if (name === UNOWNED) {
    return `Domain guard: this session started in a folder no domain owns, and this ${tool} call writes outside the places such a session may write${at}. ${NOT_BLOCKED} If that was not intended, undo it; otherwise say so in your report.`
  }
  return `Domain guard: this ${tool} call writes outside the ${name} domain this session started in${at}. ${NOT_BLOCKED} If that was not intended, undo it and keep the work inside the domain; otherwise say so in your report.`
}

function withContext(ran: any, text: string): any {
  if (ran?.deny !== undefined) return ran
  return { ...ran, context: [...(ran.context ?? []), text] }
}

export const POLICY_TOOL = 'mcp__fence-work-by-domain__policy'

const POLICY_SPEC = {
  name: 'policy',
  description: "The policy of the domain that owns this session's start folder, as JSON: branch, commit, merge, push and workflow rules and the writing checker tool. An empty object means no rule.",
  inputSchema: { type: 'object', properties: {} },
  isDeferred: false,
}

export const OWNS_TOOL = 'mcp__fence-work-by-domain__owns'

const OWNS_SPEC = {
  name: 'owns',
  description: "Whether a plugin (name@marketplace) is listed by a domain declaration, and whether the domain that owns this session's start folder lists it, as JSON: {declared, owned}.",
  inputSchema: { type: 'object', properties: { plugin: { type: 'string' } }, required: ['plugin'] },
  isDeferred: false,
}

export const TERMS_TOOL = 'mcp__fence-work-by-domain__foreign_terms'

const TERMS_SPEC = {
  name: 'foreign_terms',
  description: "The words that stay out of a repo (owner/name): one case-insensitive pattern for each declared domain that does not own it, as JSON: {domains: [{name, pattern}], problems}.",
  inputSchema: { type: 'object', properties: { repo: { type: 'string' } }, required: ['repo'] },
  isDeferred: false,
}

export function domainGuard(on: Parameters<Register>[0]): void {
  // The call runs and the warning rides on its result. A call a plugin issues (`$.tool.call`) shows
  // its issuer no context, so a crossing one is refused outright.
  on('tool.call', { tool: TOOLS } as never, (async ($: Engine, e: Record<string, unknown>, next: any) => {
    const notes: string[] = []
    const name = await crosses($, e, notes)
    const origin = next?.origin?.plugin
    if (origin && origin !== 'engine') return name ? { deny: MOD_CALL } : next(e)
    let ran = await next(e)
    for (const note of notes) ran = withContext(ran, note)
    if (!name) return ran
    const { tool, tool_use_id: _id, ...input } = e
    return withContext(ran, warning(String(tool), name, input))
  }) as never,
  ).catch((async ($: Engine, e: Record<string, unknown>, next: any) => {
    if (next.called) return next(e)
    return { deny: FAILED }
  }) as never)
  on('session.start', (async ($: Engine, e: Record<string, unknown>, next: any) => {
    await $.tool.register(POLICY_SPEC)
    await $.tool.register(OWNS_SPEC)
    await $.tool.register(TERMS_SPEC)
    return next(e)
  }) as never)
  on('tool.run', { tool: POLICY_TOOL } as never, (async ($: Engine) => ({ result: JSON.stringify(await readPolicy($)) })) as never).catch((async () => ({ result: '{}' })) as never)
  on('tool.run', { tool: OWNS_TOOL } as never, (async ($: Engine, e: Record<string, unknown>) => ({ result: JSON.stringify(await readOwnership($, String(e.plugin ?? ''))) })) as never).catch((async () => ({ result: '{"declared":false,"owned":false}' })) as never)
  on('tool.run', { tool: TERMS_TOOL } as never, (async ($: Engine, e: Record<string, unknown>) => ({ result: JSON.stringify(await readForeignTerms($, String(e.repo ?? ''))) })) as never).catch((async () => ({ result: '{"domains":[],"problems":["the declarations could not be read"]}' })) as never)
}
