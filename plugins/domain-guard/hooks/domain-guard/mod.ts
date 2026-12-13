// The domain-guard mod: asks the user before a main-session call that writes outside the domain the
// session started in, and refuses one from a subagent, which cannot ask. The domains come from the
// `domain.json` files of the enabled plugins (domains.ts); the engine calls reach the machine through
// `$`, and the verdict itself lives in guard.ts, which knows nothing about the engine.

import type { Register } from 'claude-code'
import { discover, pick } from './domains'
import { MESSAGE, verdict } from './guard'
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

export const ALLOW = 'Allow this call'
export const SUBAGENT = `${MESSAGE} A subagent cannot ask the user, so the call is refused. Ask the user in the main session, which can approve it.`

function target(e: Record<string, unknown>): string {
  const where = e.file_path ?? e.notebook_path ?? e.command ?? ''
  const text = String(where)
  return text.length > 200 ? `${text.slice(0, 200)}...` : text
}

async function approved($: Engine, e: Record<string, unknown>, name: string): Promise<boolean> {
  const where = target(e)
  const question = `${e.tool} reaches outside the ${name} domain${where ? `: ${where}` : ''}. Let it run?`
  try {
    return (await $.ui.ask(question, { header: 'Domain', options: [ALLOW, 'Refuse'] })) === ALLOW
  } catch {
    return false
  }
}

export function domainGuard(on: Parameters<Register>[0]): void {
  on('tool.call', { tool: TOOLS } as never, (async ($: Engine, e: Record<string, unknown>, next: any) => {
    const name = await crosses($, e)
    if (!name) return next(e)
    if (e.agentId) return { deny: SUBAGENT }
    return (await approved($, e, name)) ? next(e) : { deny: `${MESSAGE} The user refused it.` }
  }) as never,
  ).catch((($: Engine, e: Record<string, unknown>, next: any) =>
    next.called ? next(e) : { deny: `${MESSAGE} The domain guard failed, so the call is refused.` }) as never)
}
