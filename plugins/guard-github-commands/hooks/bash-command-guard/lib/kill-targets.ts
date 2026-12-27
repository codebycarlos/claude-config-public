import { basename, isAssignment, stripHeredocs } from '../../bash-command-common/shell'
import type { Ctx } from '../../bash-command-common/types'

export type Row = { pid: number; ppid: number; group: number; command: string }
export type Snapshot = Map<number, Row>

type Part = { text: string } | { run: string; quoted: boolean } | { name: string; quoted: boolean }
type Token = { op: string } | { parts: Part[] }
type Output = { pids: number[]; from: 'ps' | 'list' } | undefined

const UNKNOWN = '\0'
const SIGNAL_NAMES = 'HUP|INT|QUIT|ILL|TRAP|ABRT|EMT|FPE|KILL|BUS|SEGV|SYS|PIPE|ALRM|TERM|URG|STOP|TSTP|CONT|CHLD|TTIN|TTOU|XCPU|XFSZ|VTALRM|PROF|WINCH|INFO|USR1|USR2'
const SIGNAL = new RegExp(`^-(?:\\d+|(?:SIG)?(?:${SIGNAL_NAMES}))$`, 'i')
const HARMLESS_SIGNAL = /^-?(?:0|(?:SIG)?CONT)$/i
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', 'time', 'command', 'builtin', 'exec', 'nohup'])
const WRAPPER_VALUE_FLAGS: Record<string, string[]> = {
  sudo: ['-u', '-g', '-h', '-p'],
  env: ['-u', '-C', '-S'],
  timeout: ['-s', '-k'],
  gtimeout: ['-s', '-k'],
  nice: ['-n'],
}
const XARGS_VALUE_FLAGS = new Set(['-n', '-P', '-L', '-s', '-d', '-E', '-J', '-R'])
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash'])
const FILTERS = new Set(['cut', 'tr', 'sort', 'uniq', 'sed', 'tee'])
const LIST_ALL = /^(?:-?a[a-z]*x[a-z]*|-[a-z]*[eA][a-z]*)$/

function closing(src: string, open: number) {
  let depth = 0
  for (let i = open; i < src.length; i += 1) {
    const c = src[i]
    if (c === '\\') {
      i += 1
    } else if (c === "'" || c === '"') {
      i += 1
      while (i < src.length && src[i] !== c) {
        i += src[i] === '\\' && c === '"' ? 2 : 1
      }
    } else if (c === '(') {
      depth += 1
    } else if (c === ')') {
      depth -= 1
      if (depth === 0) {
        return i
      }
    }
  }
  return src.length
}

function lex(src: string): Token[] {
  const out: Token[] = []
  let parts: Part[] | undefined
  let redirect = false
  let quoted = false
  let i = 0
  const add = (part: Part) => {
    parts ??= []
    const last = parts[parts.length - 1]
    if ('text' in part && last && 'text' in last) {
      last.text += part.text
    } else {
      parts.push(part)
    }
  }
  const flush = () => {
    if (parts && !redirect) {
      out.push({ parts })
    }
    if (parts) {
      redirect = false
    }
    parts = undefined
  }
  while (i < src.length) {
    const c = src[i]
    if (c === '\\') {
      if (quoted && !'"\\$`\n'.includes(src[i + 1] ?? '')) {
        add({ text: c })
        i += 1
      } else {
        if (src[i + 1] !== '\n') {
          add({ text: src[i + 1] ?? '' })
        }
        i += 2
      }
    } else if (c === '"') {
      quoted = !quoted
      add({ text: '' })
      i += 1
    } else if (c === '$' && src[i + 1] === '(') {
      const end = closing(src, i + 1)
      add({ run: src.slice(i + 2, end), quoted })
      i = end + 1
    } else if (c === '`') {
      const end = src.indexOf('`', i + 1)
      add({ run: src.slice(i + 1, end < 0 ? undefined : end), quoted })
      i = end < 0 ? src.length : end + 1
    } else if (c === '$') {
      const found = /^\$(?:\{([A-Za-z_]\w*)[^}]*\}|([A-Za-z_]\w*)|\{[^}]*\}|[!$#?@*\d-])/.exec(src.slice(i))
      add(found ? { name: found[1] ?? found[2] ?? '', quoted } : { text: c })
      i += found ? found[0].length : 1
    } else if (quoted) {
      add({ text: c })
      i += 1
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1)
      add({ text: src.slice(i + 1, end < 0 ? undefined : end) })
      i = end < 0 ? src.length : end + 1
    } else if (c === '#' && !parts) {
      const end = src.indexOf('\n', i)
      i = end < 0 ? src.length : end
    } else if (c === '>' || c === '<' || (c === '&' && src[i + 1] === '>')) {
      const only = parts?.length === 1 ? parts[0] : undefined
      if (only && 'text' in only && /^\d+$/.test(only.text)) {
        parts = undefined
      }
      flush()
      i += /^[<>&|]+/.exec(src.slice(i))?.[0].length ?? 1
      redirect = true
    } else if (c === '(' && parts) {
      const last: Part = parts[parts.length - 1]
      if ('text' in last && last.text.endsWith('=')) {
        const end = closing(src, i)
        add({ run: `echo ${src.slice(i + 1, end)}`, quoted: true })
        i = end + 1
      } else {
        flush()
        out.push({ op: c })
        i += 1
      }
    } else if (';&|()\n'.includes(c)) {
      flush()
      redirect = false
      const op = /^(?:&&|\|\||\|&|;+|[&|()\n])/.exec(src.slice(i))?.[0] ?? c
      out.push({ op: op === '|&' ? '|' : op })
      i += op.length
    } else if (/\s/.test(c)) {
      flush()
      i += 1
    } else {
      add({ text: c })
      i += 1
    }
  }
  flush()
  return out
}

const numbers = (text: string) => text.split(/\s+/).filter(s => /^\d+$/.test(s)).map(Number)

function grepPattern(args: string[]) {
  let invert = false
  let insensitive = false
  let extended = false
  let fixed = false
  let pattern: string | undefined
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '-e') {
      pattern = args[i + 1]
      i += 1
    } else if (/^-[a-zA-Z]+$/.test(arg)) {
      invert ||= arg.includes('v')
      insensitive ||= arg.includes('i')
      extended ||= arg.includes('E') || arg.includes('P')
      fixed ||= arg.includes('F')
    } else {
      pattern ??= arg
    }
  }
  if (pattern === undefined || pattern.includes(UNKNOWN)) {
    return undefined
  }
  const source = fixed
    ? pattern.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
    : extended
      ? pattern
      : pattern.replace(/\\?[|+?(){}]/g, found => (found.length === 2 ? found[1] : `\\${found}`))
  return { invert, regex: new RegExp(source, insensitive ? 'i' : '') }
}

/** Every PID the command would signal, found without running any of it but its pgrep and lsof lookups. */
export async function killTargets(ctx: Ctx, snapshot: () => Promise<Snapshot | undefined>) {
  const targets = new Set<number>()
  const vars = new Map<string, string>([['HOME', ctx.home], ['PWD', ctx.cwd]])

  async function lookup(argv: string[]): Promise<Output> {
    if (argv.some(arg => arg.includes(UNKNOWN))) {
      return undefined
    }
    const out = await ctx.run(argv, { timeoutMs: 3000 })
    return { pids: [...(out?.stdout ?? '').matchAll(/^\s*(\d+)\b/gm)].map(m => Number(m[1])), from: 'list' }
  }

  function pgrep(args: string[]) {
    const kept: string[] = []
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === '-d') {
        i += 1
      } else if (!SIGNAL.test(args[i])) {
        kept.push(args[i])
      }
    }
    return kept.length ? lookup(['pgrep', ...kept]) : undefined
  }

  const addAll = (found: Output) => found?.pids.forEach(pid => targets.add(pid))

  async function kill(words: string[]) {
    const args = words.flatMap(word => word.split(/\s+/))
    let signalled = false
    const groups: number[] = []
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i]
      if (arg === '-l' || arg === '-L') {
        return
      }
      if (!signalled && (arg === '-s' || arg === '-n')) {
        if (HARMLESS_SIGNAL.test(args[i + 1] ?? '')) {
          return
        }
        signalled = true
        i += 1
      } else if (arg === '--') {
        signalled = true
      } else if (!signalled && SIGNAL.test(arg)) {
        if (HARMLESS_SIGNAL.test(arg)) {
          return
        }
        signalled = true
      } else if (/^-\d+$/.test(arg)) {
        groups.push(Number(arg.slice(1)))
      } else if (/^\d+$/.test(arg)) {
        signalled = true
        targets.add(Number(arg))
      }
    }
    if (groups.length) {
      for (const row of (await snapshot())?.values() ?? []) {
        if (groups.includes(1) || groups.includes(row.group)) {
          targets.add(row.pid)
        }
      }
    }
  }

  async function killall(args: string[]) {
    if (args.some(arg => arg === '-s' || arg === '-l' || HARMLESS_SIGNAL.test(arg))) {
      return
    }
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === '-u' || args[i] === '-t' || args[i] === '-c') {
        i += 1
      } else if (!args[i].startsWith('-')) {
        const name = args[i].replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
        addAll(await lookup(['pgrep', '-a', '-x', args.includes('-m') ? args[i] : name]))
      }
    }
  }

  async function matching(pids: number[], tests: { invert: boolean; regex: RegExp }[]): Promise<Output> {
    const rows = await snapshot()
    return {
      from: 'ps',
      pids: pids.filter(pid => {
        const row = rows?.get(pid)
        return row && tests.every(t => t.regex.test(`${row.pid} ${row.ppid} ${row.command}`) !== t.invert)
      }),
    }
  }

  async function filter(name: string, args: string[], stdin: Output): Promise<Output> {
    if (!stdin) {
      return undefined
    }
    if (name === 'awk') {
      const program = args.find(arg => !arg.startsWith('-')) ?? ''
      const found = /^\s*((?:!?\/[^/]+\/\s*(?:&&)?\s*)*)\{[^}]*\}\s*$/.exec(program)
      if (!found) {
        return undefined
      }
      const tests = [...found[1].matchAll(/(!?)\/([^/]+)\//g)].map(m => ({ invert: m[1] === '!', regex: new RegExp(m[2]) }))
      return tests.length === 0 ? stdin : stdin.from === 'ps' ? matching(stdin.pids, tests) : undefined
    }
    if (name === 'head' || name === 'tail') {
      const count = Number(/\d+/.exec(args.join(' '))?.[0] ?? 10)
      return stdin.from === 'ps' ? undefined : { ...stdin, pids: name === 'head' ? stdin.pids.slice(0, count) : stdin.pids.slice(-count) }
    }
    const pattern = grepPattern(args)
    return stdin.from === 'ps' && pattern ? matching(stdin.pids, [pattern]) : undefined
  }

  async function xargs(args: string[], stdin: Output): Promise<Output> {
    let i = 0
    let placeholder: string | undefined
    while (i < args.length && args[i].startsWith('-')) {
      if (args[i].startsWith('-I')) {
        placeholder = args[i].slice(2) || args[i + 1]
        i += args[i] === '-I' ? 2 : 1
      } else {
        i += XARGS_VALUE_FLAGS.has(args[i]) ? 2 : 1
      }
    }
    const pids = stdin?.pids ?? []
    if (pids.length === 0) {
      return undefined
    }
    const rest = args.slice(i)
    const mark = placeholder
    return command(mark ? rest.flatMap(arg => (arg === mark ? pids.map(String) : [arg.split(mark).join(pids.join(' '))])) : [...rest, ...pids.map(String)], undefined)
  }

  async function command(words: string[], stdin: Output): Promise<Output> {
    let at = 0
    while (at < words.length) {
      const word = words[at]
      const flags = WRAPPER_VALUE_FLAGS[basename(word)]
      if (KEYWORDS.has(word)) {
        at += 1
      } else if (isAssignment(word)) {
        const split = word.indexOf('=')
        vars.set(word.slice(0, split), word.slice(split + 1))
        at += 1
      } else if (flags) {
        at += 1
        while (at < words.length && words[at].startsWith('-')) {
          at += flags.includes(words[at]) ? 2 : 1
        }
        if (basename(word).endsWith('timeout')) {
          at += 1
        }
      } else {
        break
      }
    }
    const name = basename(words[at] ?? '')
    const args = words.slice(at + 1)
    if (['export', 'local', 'declare', 'readonly', 'typeset'].includes(name)) {
      return command(args.filter(isAssignment), stdin)
    }
    if (name === 'kill') {
      await kill(args)
    } else if (name === 'pkill') {
      if (!args.some(arg => /^-/.test(arg) && HARMLESS_SIGNAL.test(arg))) {
        addAll(await pgrep(args))
      }
    } else if (name === 'killall') {
      await killall(args)
    } else if (name === 'pgrep') {
      return pgrep(args)
    } else if (name === 'lsof') {
      return lookup(['lsof', '-t', ...args])
    } else if (name === 'ps') {
      return LIST_ALL.test(args[0] ?? '') ? { pids: [...((await snapshot())?.keys() ?? [])], from: 'ps' } : undefined
    } else if (name === 'echo' || name === 'printf') {
      return args.some(arg => arg.includes(UNKNOWN)) ? undefined : { pids: numbers(args.join(' ')), from: 'list' }
    } else if (['grep', 'egrep', 'awk', 'head', 'tail'].includes(name)) {
      try {
        return await filter(name === 'egrep' ? 'grep' : name, name === 'egrep' ? ['-E', ...args] : args, stdin)
      } catch {
        return undefined
      }
    } else if (FILTERS.has(name)) {
      return stdin
    } else if (name === 'xargs') {
      return xargs(args, stdin)
    } else if (name === 'read') {
      args.filter(arg => !arg.startsWith('-')).forEach(arg => vars.set(arg, stdin ? stdin.pids.join(' ') : UNKNOWN))
    } else if (name === 'for' && args[1] === 'in') {
      vars.set(args[0], args.slice(2).join(' '))
    } else if (name === 'eval') {
      return list(args.join(' '))
    } else if (SHELLS.has(name)) {
      const flag = args.findIndex(arg => /^-[a-z]*c$/.test(arg))
      return flag < 0 ? undefined : list(args[flag + 1] ?? '')
    }
    return undefined
  }

  async function resolve(parts: Part[]): Promise<string[]> {
    let text = ''
    let splits = false
    for (const part of parts) {
      if ('text' in part) {
        text += part.text
        continue
      }
      splits ||= !part.quoted
      if ('run' in part) {
        const out = await list(part.run)
        text += out ? out.pids.join(' ') : UNKNOWN
      } else {
        text += vars.get(part.name) ?? UNKNOWN
      }
    }
    return splits && !isAssignment(text) ? text.split(/\s+/).filter(Boolean) : [text]
  }

  async function list(src: string): Promise<Output> {
    let words: string[] = []
    let stdin: Output
    let last: Output
    let printed: Output
    for (const token of [...lex(src), { op: ';' }]) {
      if ('parts' in token) {
        words.push(...(await resolve(token.parts)))
        continue
      }
      if (words.length) {
        last = await command(words, stdin)
        words = []
        if (last && token.op !== '|') {
          printed = { from: last.from, pids: [...(printed?.pids ?? []), ...last.pids] }
        }
      }
      if (token.op === '|') {
        stdin = last
      } else if (token.op !== '(' && token.op !== ')') {
        stdin = undefined
        last = undefined
      }
    }
    return printed
  }

  await list(stripHeredocs(ctx.command))
  return [...targets]
}
