import { basename } from '../../bash-command-common/shell'
import type { Check, Ctx } from '../../bash-command-common/types'
import { killTargets, type Row, type Snapshot } from './kill-targets'

const OVERRIDE = /\bKILL_ANYWAY=1\b/
const MAX_NAMED = 5
const MAX_PIDS = 20
const SCRATCHPAD = /^\/private\/tmp\/claude-[^/]+(\/|$)/
const PROTECTED_PREFIXES = ['/Applications/', '/System/', '/usr/libexec/', '/usr/sbin/', '/sbin/', '/Library/']
const DEVELOPER_TOOLS = /^(?:\/Applications\/Xcode[^/]*\.app\/Contents\/Developer\/|\/Library\/(?:Developer|Frameworks|Java)\/)/
const BROWSER = /\/[^/]*(?:Chrom|Edge)[^/]*\.app\//
const TERMINAL = /^(?:-(?:zsh|bash|sh|fish)|login|tmux|tmux:)$/

async function readProcesses(ctx: Ctx): Promise<Snapshot | undefined> {
  const out = await ctx.run(['ps', '-axww', '-o', 'pid=,ppid=,pgid=,command='], { timeoutMs: 5000 })
  const rows: Snapshot = new Map()
  for (const line of (out?.stdout ?? '').split('\n')) {
    const found = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    if (found) {
      rows.set(Number(found[1]), { pid: Number(found[1]), ppid: Number(found[2]), group: Number(found[3]), command: found[4] })
    }
  }
  return rows.size ? rows : undefined
}

function lineage(rows: Snapshot, pid: number) {
  const line: Row[] = []
  let row = rows.get(pid)
  while (row && row.pid > 1 && !line.includes(row)) {
    line.push(row)
    row = rows.get(row.ppid)
  }
  return line
}

function isClaude(command: string) {
  const [first = '', second = ''] = command.split(/\s+/)
  return (
    basename(first) === 'claude' ||
    /\/claude\/versions\/[^/]+$/.test(first) ||
    (basename(first) === 'node' && /\/claude-code\/cli\.js$|\/bin\/claude$/.test(second))
  )
}

const isClaudeHelper = (command: string) => command.startsWith('/private/tmp/') || /\s(?:--chrome-native-host|-p|--print)(?:\s|$)/.test(command)

/** The name to show for a process an agent should not close by accident, or undefined when it is fair game. */
function protectedName(rows: Snapshot, row: Row, caller: number, home: string) {
  const { command } = row
  const first = basename(command.split(/\s+/)[0] ?? '')
  if (row.pid === caller) {
    return 'this Claude session itself'
  }
  if (isClaude(command)) {
    return isClaudeHelper(command) && !lineage(rows, caller).includes(row) ? undefined : 'another Claude session'
  }
  const app = /\/([^/]+)\.app(?:\/|$)/.exec(command)?.[1]
  const isAppOrSystem = [...PROTECTED_PREFIXES, `${home}/Applications/`].some(prefix => command.startsWith(prefix))
  if (lineage(rows, caller).includes(row) || TERMINAL.test(first)) {
    return isAppOrSystem && app ? app : `the user's terminal (${first})`
  }
  const isHeadless = BROWSER.test(command) && lineage(rows, row.pid).some(r => BROWSER.test(r.command) && /\s--headless/.test(r.command))
  if (!isAppOrSystem || DEVELOPER_TOOLS.test(command) || isHeadless) {
    return undefined
  }
  return app ?? first
}

async function orphanFailure(ctx: Ctx, row: Row) {
  const base = `PID ${row.pid} was not started by this session`
  if (row.ppid !== 1) {
    return base
  }
  const out = await ctx.run(['lsof', '-a', '-p', String(row.pid), '-d', 'cwd', '-Fn'], { timeoutMs: 3000 })
  const folder = (out?.stdout ?? '').split('\n').find(l => l.startsWith('n'))?.slice(1)
  if (folder === undefined) {
    return `${base}: its working folder could not be read`
  }
  if (SCRATCHPAD.test(folder)) {
    return undefined
  }
  if (folder.startsWith(`${ctx.home}/Code/`) && (await ctx.git(folder, 'rev-parse', '--show-toplevel'))) {
    return undefined
  }
  return `${base}: its working folder ${folder} is not inside a git worktree under ${ctx.home}/Code/ or a Claude scratchpad`
}

function refusal(hits: { row: Row; name: string }[], mine: Row[]) {
  const names = [...new Set(hits.map(hit => hit.name))]
  const shown = names.slice(0, MAX_NAMED).map(name => {
    const pids = hits.filter(hit => hit.name === name).map(hit => hit.row.pid)
    return `${name} (${pids.length === 1 ? `PID ${pids[0]}` : `${pids.length} processes, first PID ${pids[0]}`})`
  })
  const more = names.length > MAX_NAMED ? ` and ${names.length - MAX_NAMED} more` : ''
  const target = hits.length === 1 ? String(hits[0].row.pid) : '<its PID>'
  const own = mine.length
    ? `To stop only your own: \`kill ${mine.slice(0, MAX_PIDS).map(row => row.pid).join(' ')}\` (${[...new Set(mine.map(row => basename(row.command.split(/\s+/)[0] ?? '')))].slice(0, MAX_NAMED).join(', ')}).`
    : "None of the matches is yours. If you meant your own process, find its PID and kill only that."
  return [
    `Nothing in this command ran. It would close ${shown.join(', ')}${more}.`,
    own,
    `If you do mean ${hits.length === 1 ? hits[0].name : 'one of the others'}: \`KILL_ANYWAY=1 kill ${target}\`, then say in your reply what you closed and why.`,
    "Choose one yourself. Don't ask the user.",
  ].join(' ')
}

export const killScopeGuard: Check = async ctx => {
  if (!ctx.command.includes('kill')) {
    return undefined
  }
  let reading: Promise<Snapshot | undefined> | undefined
  const snapshot = () => (reading ??= readProcesses(ctx))
  const targets = await killTargets(ctx, snapshot)
  if (targets.length === 0) {
    return undefined
  }
  const caller = await ctx.callerPid()
  if (caller === undefined) {
    return undefined
  }
  const rows = await snapshot()
  if (!rows) {
    return { note: 'The process list could not be read, so nothing checked what this kill hit.' }
  }
  const mine: Row[] = []
  const others: Row[] = []
  const hits: { row: Row; name: string }[] = []
  for (const pid of targets) {
    const row = rows.get(pid)
    if (!row) {
      continue
    }
    const name = protectedName(rows, row, caller, ctx.home)
    if (pid !== caller && lineage(rows, pid).some(r => r.pid === caller)) {
      mine.push(row)
    } else if (name !== undefined) {
      hits.push({ row, name })
    } else {
      others.push(row)
    }
  }
  if (hits.length && !OVERRIDE.test(ctx.command)) {
    for (const row of others.filter(r => r.ppid === 1).slice(0, MAX_NAMED)) {
      if ((await orphanFailure(ctx, row)) === undefined) {
        mine.push(row)
      }
    }
    return { deny: refusal(hits, mine) }
  }
  if (hits.length) {
    return { note: `KILL_ANYWAY=1 let this close ${[...new Set(hits.map(hit => hit.name))].slice(0, MAX_NAMED).join(', ')}. Say in the reply what was killed and why.` }
  }
  for (const row of others) {
    const failed = await orphanFailure(ctx, row)
    if (failed !== undefined) {
      return { note: `${failed}. The kill went ahead: say in the reply what was killed and why.` }
    }
  }
  return undefined
}
