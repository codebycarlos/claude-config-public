import type {
  Rules,
  RulesCommandSubject,
  RulesDiffSubject,
  RulesDiscoverArgs,
  RulesErrorCode,
  RulesIndexRow,
  RulesKind,
  RulesMatch,
  RulesPack,
  RulesPackRef,
  RulesSubject,
  RulesTicketSubject,
  RulesTokenType,
} from '../types'

const CODE_SUFFIXES = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.rb', '.erb', '.rake', '.scss', '.css', '.html', '.vue', '.cs', '.ps1', '.py'])
const KINDS: readonly RulesKind[] = ['diff', 'command', 'ticket']
const ALLOWED: Record<RulesKind, readonly RulesTokenType[]> = {
  diff: ['glob', 'diff-regex', 'always', 'none'],
  command: ['cmd', 'always', 'none'],
  ticket: ['ticket-label', 'ticket-project', 'ticket-area', 'ticket-type', 'always', 'none'],
}
const MANIFEST = 'rules-pack.json'

export class RulesError extends Error {
  code: RulesErrorCode
  constructor(code: RulesErrorCode, message: string) {
    super(`[${code}] ${message}`)
    this.name = 'RulesError'
    this.code = code
  }
}

// A regex token is written between slashes, and its body has no bare slash outside a character class: `/etc/x/` has one, so it stays a glob.
const REGEX_TOKEN = /^\/(?:\[(?:[^\]\\]|\\[\s\S])*\]|[^/\\[]|\\[\s\S])+\/m?$/

export function tokenType(token: string): RulesTokenType | undefined {
  if (token === 'always') return 'always'
  if (token === 'none') return 'none'
  if (REGEX_TOKEN.test(token)) return 'diff-regex'
  if (token.startsWith('$ ')) return token.slice(2).trim() ? 'cmd' : undefined
  const ticket = /^(label|project|area|type):\s*\S/.exec(token)
  if (ticket) return `ticket-${ticket[1]}` as RulesTokenType
  return /^\S+$/.test(token) ? 'glob' : undefined
}

export function globRegex(pattern: string): RegExp {
  let out = ''
  for (let i = 0; i < pattern.length; ) {
    if (pattern.startsWith('**/', i)) (out += '(?:.*/)?'), (i += 3)
    else if (pattern.startsWith('**', i)) (out += '.*'), (i += 2)
    else if (pattern[i] === '*') (out += '[^/]*'), (i += 1)
    else if (pattern[i] === '?') (out += '[^/]'), (i += 1)
    else (out += pattern[i]!.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')), (i += 1)
  }
  return new RegExp(`^${out}$`, 's')
}

function diffRegex(token: string): RegExp {
  const parts = /^\/([\s\S]+)\/(m?)$/.exec(token)!
  return new RegExp(parts[1]!, parts[2])
}

export function parseIndex(text: string, triggerColumn: string): RulesIndexRow[] {
  const rows: RulesIndexRow[] = []
  let column: number | undefined
  let sawColumn = false
  for (const line of text.split('\n')) {
    if (!line.trimStart().startsWith('|')) {
      column = undefined
      continue
    }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'))
    if (column === undefined) {
      if (cells.includes(triggerColumn)) {
        column = cells.indexOf(triggerColumn)
        sawColumn = true
      }
      continue
    }
    if ([...line.trim()].every(ch => '|-: '.includes(ch))) continue
    let file: string | undefined
    for (const c of cells) {
      file = /\(([\w./-]+\.md)\)/.exec(c)?.[1]
      if (file) break
    }
    if (file === undefined) throw new RulesError('bad-index', `a row has no link to a rule file: ${line.trim()}`)
    const cell = cells[column] ?? ''
    rows.push({ file, tokens: [...cell.matchAll(/`([^`]+)`/g)].map(m => m[1]!) })
  }
  if (!sawColumn) throw new RulesError('bad-index', `no table has a "${triggerColumn}" column`)
  return rows
}

function checkRows(kind: RulesKind, path: string, rows: RulesIndexRow[], mixed: boolean): RulesIndexRow[] {
  if (rows.length === 0) throw new RulesError('bad-index', `${path} has no rows`)
  return rows.map(row => {
    if (row.file.split('/').includes('..')) throw new RulesError('bad-index', `${path}: ${row.file} leaves the pack folder`)
    if (row.tokens.length === 0) throw new RulesError('bad-index', `${path}: ${row.file} has no trigger token`)
    const kept: string[] = []
    for (const token of row.tokens) {
      const type = tokenType(token)
      const accepted = type !== undefined && ALLOWED[kind].includes(type)
      if (!accepted && !(mixed && type !== undefined)) {
        throw new RulesError('bad-index', `${path}: ${row.file} has the token \`${token}\`, which a ${kind} index does not accept`)
      }
      if (!accepted || type === 'none') continue
      if (type === 'diff-regex') {
        try {
          diffRegex(token)
        } catch {
          throw new RulesError('bad-index', `${path}: ${row.file} has a regex token that does not compile: \`${token}\``)
        }
      }
      kept.push(token)
    }
    return { file: row.file, tokens: kept }
  })
}

export async function loadPack(read: (path: string) => Promise<string>, root: string, manifestPath?: string): Promise<RulesPack> {
  const manifestAt = manifestPath ?? `${root}/${MANIFEST}`
  let manifestText: string
  try {
    manifestText = String(await read(manifestAt))
  } catch {
    throw new RulesError('missing-pack', `no ${MANIFEST} at ${manifestAt}`)
  }
  let manifest: any
  try {
    manifest = JSON.parse(manifestText)
  } catch {
    throw new RulesError('bad-manifest', `${manifestAt} is not valid JSON`)
  }
  if (manifest?.format !== 1 || typeof manifest.name !== 'string' || !Array.isArray(manifest.indexes) || manifest.indexes.length === 0) {
    throw new RulesError('bad-manifest', `${manifestAt} needs "format": 1, a "name" and a non-empty "indexes" list`)
  }
  const pack: RulesPack = { name: manifest.name, root, indexes: {} }
  for (const entry of manifest.indexes) {
    const { kind, path } = entry ?? {}
    const column = entry?.['trigger-column']
    if (!KINDS.includes(kind) || typeof path !== 'string' || typeof column !== 'string' || !column) {
      throw new RulesError('bad-manifest', `an index entry needs a "kind" (${KINDS.join(', ')}), a "path" and a "trigger-column"`)
    }
    if (entry?.mixed !== undefined && typeof entry.mixed !== 'boolean') throw new RulesError('bad-manifest', `"mixed" on the ${kind} index must be true or false`)
    if (pack.indexes[kind as RulesKind]) throw new RulesError('bad-manifest', `the kind "${kind}" has two indexes`)
    if (path.startsWith('/') || path.split('/').includes('..')) throw new RulesError('bad-manifest', `the index path ${path} leaves the pack folder`)
    let text: string
    try {
      text = String(await read(`${root}/${path}`))
    } catch {
      throw new RulesError('bad-index', `the index ${path} cannot be read`)
    }
    const rows = parseIndex(text, column)
    pack.indexes[kind as RulesKind] = checkRows(kind, path, rows, entry.mixed === true)
  }
  return pack
}

const isAddedLine = (l: string) => l.startsWith('+') && !l.startsWith('+++ ')
const fileLines = (patch: string) => patch.split('\n').filter(isAddedLine).map(l => l.slice(1))
const looksLikePath = (line: string) => line !== '' && !line.includes(' ') && /[./]/.test(line)
const isFileEntry = (item: unknown): item is { filename: string; patch?: string } => typeof item === 'object' && item !== null && 'filename' in item

export function diffFiles(output: string, nameOnly = false): Record<string, string> {
  const files: Record<string, string[]> = {}
  let current: string | undefined
  for (const line of output.split('\n')) {
    const header = /^diff --git a\/(\S+) b\/(\S+)/.exec(line)
    if (header) {
      current = header[2]!
      files[current] ??= []
    } else if (current !== undefined) files[current]!.push(...fileLines(line))
  }
  let data: unknown
  try {
    data = JSON.parse(output)
  } catch {
    data = undefined
  }
  if (Array.isArray(data)) {
    for (const item of data) if (isFileEntry(item)) (files[item.filename] ??= []).push(...fileLines(String(item.patch ?? '')))
  }
  const wantsNames = nameOnly && Object.keys(files).length === 0
  if (wantsNames) {
    for (const raw of output.split('\n')) if (looksLikePath(raw.trim())) files[raw.trim()] ??= []
  }
  return Object.fromEntries(Object.entries(files).map(([path, lines]) => [path, lines.join('\n')]))
}

function diffTokenMatches(token: string, path: string, added: string, suffixes: ReadonlySet<string>, pathsOnly = false): boolean {
  if (tokenType(token) !== 'diff-regex') return globRegex(token).test(path)
  const dot = path.lastIndexOf('.')
  if (!suffixes.has(dot < 0 ? '' : path.slice(dot))) return false
  if (pathsOnly) return true
  return diffRegex(token).test(added)
}

function matchDiff(rows: RulesIndexRow[], subject: RulesDiffSubject): RulesMatch[] {
  const found = new Map<string, RulesMatch>()
  const pathsOnly = subject.pathsOnly === true
  const suffixes = subject.codeSuffixes ? new Set(subject.codeSuffixes) : CODE_SUFFIXES
  for (const row of rows) {
    if (row.tokens.includes('always')) found.set(row.file, { kind: 'diff', file: row.file, token: 'always' })
  }
  for (const [path, added] of Object.entries(subject.files)) {
    for (const row of rows) {
      const token = row.tokens.find(t => t !== 'always' && diffTokenMatches(t, path, added, suffixes))
      if (token !== undefined) {
        found.set(row.file, { kind: 'diff', file: row.file, token })
        continue
      }
      if (!pathsOnly || found.has(row.file)) continue
      const marked = row.tokens.find(t => t !== 'always' && diffTokenMatches(t, path, added, suffixes, true))
      if (marked !== undefined) found.set(row.file, { kind: 'diff', file: row.file, token: marked, unchecked: true })
    }
  }
  return [...found.values()]
}

export function commandWords(command: string): string[] {
  const words: string[] = []
  let word = ''
  let quote = ''
  const flush = () => {
    if (word) words.push(word)
    word = ''
  }
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]!
    const escapes = ch === '\\' && i + 1 < command.length
    const escapesInDouble = escapes && quote === '"'
    const opensQuote = ch === '"' || ch === "'"
    if (quote) {
      if (ch === quote) quote = ''
      else if (escapesInDouble) word += command[++i]
      else word += ch
    } else if (opensQuote) quote = ch
    else if (escapes) word += command[++i]
    else if (/\s/.test(ch)) flush()
    else if ('&|;'.includes(ch)) {
      flush()
      words.push(ch)
    } else word += ch
  }
  flush()
  return words
}

const isSeparator = (w: string) => /^[&|;]+$/.test(w)
const isAssignment = (w: string) => /^[A-Za-z_]\w*=/.test(w)

// `git -C dir -c k=v --no-pager push` is `git push`: every leading dash word goes, and -C and -c take the next word with them.
function skipGitFlags(words: string[]): string[] {
  if (words[0] !== 'git') return words
  let i = 1
  while (i < words.length && words[i]!.startsWith('-')) i += (words[i] === '-C' || words[i] === '-c') && i + 1 < words.length ? 2 : 1
  return ['git', ...words.slice(i)]
}

function commandSegments(command: string): string[][] {
  const segments: string[][] = [[]]
  for (const w of commandWords(command.replaceAll('\n', ' ; '))) {
    if (isSeparator(w)) segments.push([])
    else segments[segments.length - 1]!.push(w)
  }
  return segments.map(words => {
    let start = 0
    while (start < words.length && isAssignment(words[start]!)) start++
    return skipGitFlags(words.slice(start))
  }).filter(words => words.length > 0)
}

function matchCommand(rows: RulesIndexRow[], subject: RulesCommandSubject): RulesMatch[] {
  const segments = commandSegments(subject.command)
  const found: RulesMatch[] = []
  for (const row of rows) {
    const token = row.tokens.find(t => {
      if (t === 'always') return true
      const want = t.slice(2).trim().split(/\s+/)
      return segments.some(words => want.every((w, i) => w === '*' || words[i] === w))
    })
    if (token !== undefined) found.push({ kind: 'command', file: row.file, token })
  }
  return found
}

function matchTicket(rows: RulesIndexRow[], subject: RulesTicketSubject): RulesMatch[] {
  const labels = (subject.labels ?? []).map(l => l.toLowerCase())
  const same = (a: string, b: string | undefined) => b !== undefined && a.toLowerCase() === b.toLowerCase()
  const found: RulesMatch[] = []
  for (const row of rows) {
    const token = row.tokens.find(t => {
      if (t === 'always') return true
      const [key, ...rest] = t.split(':')
      const value = rest.join(':').trim()
      if (key === 'label') return labels.includes(value.toLowerCase())
      if (key === 'project') return same(value, subject.project)
      if (key === 'area') return same(value, subject.area)
      return same(value, subject.type)
    })
    if (token !== undefined) found.push({ kind: 'ticket', file: row.file, token })
  }
  return found
}

export function match(pack: RulesPack, kind: RulesKind, subject: RulesSubject): RulesMatch[] {
  const rows = pack.indexes[kind]
  if (!rows) throw new RulesError('unknown-kind', `the pack ${pack.name} has no ${kind} index`)
  if (kind === 'diff') return matchDiff(rows, subject as RulesDiffSubject)
  if (kind === 'command') return matchCommand(rows, subject as RulesCommandSubject)
  return matchTicket(rows, subject as RulesTicketSubject)
}

export function unread(matches: RulesMatch[], readLog: Record<string, number>, modified: Record<string, number | undefined>): RulesMatch[] {
  return matches.filter(m => {
    const changedAt = modified[m.file]
    if (changedAt === undefined) throw new RulesError('missing-rule-file', `the rule file ${m.file} has no modification time`)
    const readAt = readLog[m.file]
    return readAt === undefined || readAt < changedAt
  })
}

export function discover(args: RulesDiscoverArgs): { refs: RulesPackRef[]; problems: string[] } {
  const plugins = (args.installed as { plugins?: Record<string, { installPath?: unknown }[]> } | null | undefined)?.plugins
  if (typeof plugins !== 'object' || plugins === null) throw new RulesError('bad-installed', 'installed_plugins.json has no "plugins" object')
  const refs: RulesPackRef[] = []
  const problems: string[] = []
  for (const dependency of args.dependencies) {
    const text = typeof dependency === 'string' ? dependency : (dependency as { name?: unknown } | null)?.name
    if (typeof text !== 'string') continue
    const [name, market] = text.split('@') as [string, string | undefined]
    if (args.names && !args.names.includes(name)) continue
    const wanted = market ?? args.marketplace
    const keys = wanted ? [`${name}@${wanted}`] : Object.keys(plugins).filter(k => k.startsWith(`${name}@`))
    if (keys.length > 1) {
      problems.push(`${name}: installed from more than one marketplace (${keys.join(', ')}); name the marketplace in the dependency`)
      continue
    }
    const id = keys[0] ?? `${name}@?`
    const entry = (plugins[id] ?? []).find(e => typeof e?.installPath === 'string' && e.installPath !== '')
    if (!entry) {
      problems.push(`${id}: not installed`)
      continue
    }
    if (args.enabled[id] !== true) {
      problems.push(`${id}: installed but not enabled`)
      continue
    }
    refs.push({ id, name, installPath: entry.installPath as string })
  }
  return { refs, problems }
}

export const rulesOf = (read: (path: string) => Promise<string>): Rules => ({
  diffFiles: async ({ output, nameOnly }) => diffFiles(output, nameOnly),
  loadPack: async ({ root, manifest }) => loadPack(read, root, manifest),
  match: async ({ pack, kind, subject }) => match(pack, kind, subject),
  unread: async ({ matches, readLog, modified }) => unread(matches, readLog, modified),
  discover: async args => discover(args),
})
