// The domain guard mod: puts a call that writes outside the domain the session started in to the
// person, in the engine's own permission dialog, whether the main session or a subagent made it. The domains come from the
// `domain.json` files of the enabled plugins (domains.ts); the engine calls reach the machine through
// `$`, and the verdict itself lives in guard.ts, which knows nothing about the engine.

import type { Register } from 'claude-code'
import { discover, pick } from './domains'
import { verdict } from './guard'
import type { Io } from './guard'
import { dirname, basename, isAbs, join, normpath } from './posix'

type Engine = any

const GIT_TIMEOUT_MS = 10000
const TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|Bash|mcp__.*)$/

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

/** The domain name when the call crosses the fence, or false when it stays inside. */
export async function crosses($: Engine, e: Record<string, unknown>): Promise<string | false> {
  if ((await $.env.get('CLAUDE_DOMAIN_OVERRIDE')) === '1') return false
  const cwd: string = await $.session.cwd()
  const start: string = (await $.env.get('CLAUDE_PROJECT_DIR')) || (await $.session.root()) || cwd
  const tool = String(e.tool)
  const io = await ioFor($, cwd, tool === 'Bash')
  const found = await discover($)
  if (found.problems.length > 0) {
    $.ui.log(`Domain guard cannot use the domain declarations, so the call is refused: ${found.problems.join('; ')}`)
    return 'declared'
  }
  const chosen = await pick(io, found.declarations, start)
  if ('problem' in chosen) {
    $.ui.log(`Domain guard cannot pick a domain, so the call is refused: ${chosen.problem}`)
    return 'declared'
  }
  const { tool: _tool, tool_use_id: _id, ...input } = e
  return (await verdict(chosen.domain, io, { tool, input, start, cwd })) ? chosen.name : false
}

const ONE_CALL = 'This refuses one call, not the task: carry on with everything else, and list this call (tool, path or command, and what it would change) in your final report so the main session can run it or approve it.'

export const BLOCKED = 'This call reaches outside the domain this session started in.'
export const UNREADABLE = `The domain guard could not read the domain declarations, so it cannot tell whether this call stays inside the domain. A person has to approve it. ${ONE_CALL}`
export const FAILED = `The domain guard failed, so it refuses the call to be safe. ${ONE_CALL}`
export const MOD_CALL = `${BLOCKED} A plugin issued it, and nobody can be asked about a call a plugin issues. ${ONE_CALL}`

function target(input: Record<string, unknown>): string {
  const where = input.file_path ?? input.notebook_path ?? input.command ?? ''
  const text = String(where)
  return text.length > 200 ? `${text.slice(0, 200)}...` : text
}

/** What the permission dialog shows, and what the model reads when nobody can be asked. */
export function askReason(tool: string, name: string, input: Record<string, unknown>): string {
  const where = target(input)
  return `${BLOCKED} ${tool} reaches outside the ${name} domain${where ? `: ${where}` : ''}. A person has to approve it. ${ONE_CALL}`
}

export function domainGuard(on: Parameters<Register>[0]): void {
  // A person answers the ask below, in the engine's own permission dialog, for the main session and
  // for a subagent alike. A call a plugin issues (`$.tool.call`) turns every ask into an allow, so
  // the first hook refuses those outright.
  on('tool.call', { tool: TOOLS } as never, (async ($: Engine, e: Record<string, unknown>, next: any) => {
    const origin = next?.origin?.plugin
    if (!origin || origin === 'engine') return next(e)
    return (await crosses($, e)) ? { deny: MOD_CALL } : next(e)
  }) as never,
  ).catch((($: Engine, e: Record<string, unknown>, next: any) =>
    next.called ? next(e) : { deny: FAILED }) as never)

  on('tool.check', { tool: TOOLS } as never, (async ($: Engine, e: { tool: string; input?: unknown }, next: any) => {
    const input = (e.input ?? {}) as Record<string, unknown>
    const name = await crosses($, { tool: e.tool, ...input })
    if (!name) return next(e)
    if (name === 'declared') return { decision: 'ask', reason: UNREADABLE }
    return { decision: 'ask', reason: askReason(e.tool, name, input) }
  }) as never,
  ).catch((() => ({ decision: 'deny', reason: FAILED })) as never)
}
