// Keep one domain's work inside that domain.
//
// Inside a domain the engine warns about every write that leaves it. A session started in a folder
// no domain owns is unguarded, unless a declaration opts in to the same warnings. Inside a domain it checks:
//
// 1. Files, repos and connectors are written only when the domain owns them, they are scratch, or
//    the domain lists them as neutral.
// 2. A neutral folder or repo never receives text carrying the domain's terms.
// 3. Text carrying another domain's terms is warned about for any target that domain does not own.
//
// A declaration is a `domain.json` at the root of a plugin. Its fields, every one optional except
// `folders`:
//
//   name             the domain's name, for messages; the plugin name when absent
//   precedence       a whole number, 0 when absent; when two domains own the start folder, the
//                    higher one applies and a tie leaves the guard unable to tell, so it warns
//   folders          paths and globs the domain owns; a git worktree whose common dir sits in one
//                    belongs to it too
//   scratch          paths its sessions may write anything into
//   repos            GitHub owner/name globs; a checkout whose origin matches one belongs to the
//                    domain wherever it sits on disk
//   servers          MCP server names the domain owns
//   neutral_servers  MCP servers its sessions may also write to
//   neutral_folders  paths its sessions may write into without the terms
//   neutral_repos    GitHub owner/name globs, the same
//   neutral_starts   start folders no domain owns that the engine leaves alone
//   deny_unowned_start  `true` makes a session started in a folder no domain owns warn on a write,
//                    except into its own start folder, a neutral start folder and shared scratch;
//                    absent or `false` leaves such a session unguarded. Nothing is blocked either way
//   policy           other plugins' rules for the domain, read by policy.ts and ignored by the guard
//   terms            case-insensitive regexes, matched as whole words
//
// A declaration with `"shared": true` is another kind: it lists only the four neutral_* fields, owns
// nothing, and domains.ts adds its entries to whichever domain the session started in.
//
// A path both owned and neutral is neutral: the domain's terms stay out of it. The terms, folders
// and repos of every other declared domain are that domain's fence: text carrying one of its terms
// is warned about for any target it does not own, and for a target whose owner cannot be told.
// Other fields in a declaration belong to the plugin that ships it and are ignored here.
//
// The library has no engine calls: every read of the machine goes through `Io`, so the mod binds it
// to `$` and a test or a script binds it to something else. This file and its neighbours hold no
// product name; the declarations are the only product-specific input.

import { basename, dirname, expanduser, fnmatch, isAbs, join, normpath } from './posix'
import { SEPARATOR_OPS, tokens } from './shell-words'
import type { Tok } from './shell-words'

/** What the guard reads from the machine. */
export type Io = {
  /** The session's folder, for a relative path. */
  cwd: string
  home: string
  /** The process environment, for `$NAME` in a command and `GH_REPO`. */
  env: Record<string, string | undefined>
  /** True where paths compare case-insensitively (macOS). */
  foldCase: boolean
  /** Where a path lands, links followed; a path not there yet keeps its missing tail. */
  realpath: (path: string) => Promise<string>
  isDir: (path: string) => Promise<boolean>
  /** Output of `git -C <path> <args>`, or null when git fails. */
  git: (path: string, args: string[]) => Promise<string | null>
  /** A file's text, or '' when it cannot be read. */
  readText: (path: string) => Promise<string>
}

export type Domain = {
  folders: string[]
  scratch: string[]
  repos: string[]
  servers: Set<string>
  neutral: Set<string>
  neutralFolders: string[]
  neutralRepos: string[]
  terms: RegExp | null
  plugins: string[]
  denyUnownedStart: boolean
  neutralStarts: string[]
  others: Other[]
}

/** Another domain's terms and what it owns, so its words stay out of every repo it does not own. */
export type Other = { name: string; folders: string[]; repos: string[]; terms: RegExp | null }

export type Payload = {
  tool: string
  input: Record<string, unknown>
  /** The project folder the session started in. */
  start: string
  /** The folder the tool runs in. */
  cwd: string
}

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const FILE_TEXT_KEYS = ['content', 'new_string', 'new_source', 'edits']
const WRITE_VERBS = new Set([
  'add', 'apply', 'archive', 'assign', 'batch', 'cancel', 'certify', 'complete', 'convert',
  'create', 'delete', 'draft', 'duplicate', 'edit', 'forward', 'import', 'invoke', 'label',
  'link', 'mark', 'merge', 'modify', 'move', 'post', 'publish', 'react', 'reaction', 'remove',
  'rename', 'reply', 'resolve', 'respond', 'restore', 'retire', 'save', 'schedule', 'send',
  'set', 'share', 'spawn', 'stop', 'submit', 'trash', 'uncertify', 'unlabel', 'unmark',
  'unshare', 'untrash', 'update', 'upload', 'write',
])
const READ_VERBS = new Set([
  'ask', 'check', 'checks', 'describe', 'discover', 'download', 'explain', 'export', 'extract',
  'fetch', 'find', 'get', 'guide', 'list', 'query', 'read', 'recall', 'retrieve', 'search',
  'suggest', 'view', 'whoami',
])
const GH_WRITES: Record<string, Set<string>> = {
  pr: new Set(['create', 'edit', 'comment', 'merge', 'review', 'close', 'reopen', 'ready']),
  issue: new Set(['create', 'edit', 'comment', 'close', 'reopen', 'delete', 'transfer']),
  release: new Set(['create', 'edit', 'delete', 'delete-asset', 'upload']),
  repo: new Set(['create', 'edit', 'delete', 'rename', 'fork', 'archive', 'unarchive', 'sync']),
  gist: new Set(['create', 'edit']),
  run: new Set(['rerun', 'cancel', 'delete']),
  workflow: new Set(['run', 'enable', 'disable']),
  label: new Set(['create', 'edit', 'delete', 'clone']),
  secret: new Set(['set', 'delete', 'remove']),
  variable: new Set(['set', 'delete']),
  cache: new Set(['delete']),
}
const BRANCH_MAKERS = new Set(['-b', '-B', '-c', '-C'])
const GH_TEXT_FLAGS = new Set(['--body', '-b', '--title', '-t', '--notes', '-n', '--message', '-m'])
const GH_TEXT_PREFIXES = ['--body=', '--title=', '--notes=', '--message=']
const GH_FILE_FLAGS = new Set(['--body-file', '-F', '--notes-file'])
const GH_FIELD_FLAGS = new Set(['-f', '-F', '--field', '--raw-field', '--input'])
const GH_FIELD_PREFIXES = ['--field=', '--raw-field=', '--input=']
const GH_DOWNLOAD_FLAGS = new Set(['-D', '--dir', '-O'])
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/
const VARIABLE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g
const GITHUB_SLUG = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/
const API_PATH = /^\/?repos\/([^/\s]+\/[^/\s]+)/
const URL_SLUG = /github\.com\/([^/\s]+\/[^/\s#?]+)\/(?:pull|issues|releases|actions|discussions|commit)\b/
const CAMEL = /(?<=[a-z0-9])(?=[A-Z])/g

// ---------------------------------------------------------------------------------------------
// Python string behaviour the guard relied on

const startsWithAny = (text: string, prefixes: readonly string[]) => prefixes.some(p => text.startsWith(p))

function partition(text: string, sep: string): [string, string, string] {
  const at = text.indexOf(sep)
  return at < 0 ? [text, '', ''] : [text.slice(0, at), sep, text.slice(at + sep.length)]
}

const LINE_BREAK = new RegExp('\\r\\n|[\\n\\r\\v\\f\\x1c-\\x1e\\x85\\u2028\\u2029]')

/** str.splitlines(): the text split at every line boundary Python knows. */
export function splitlines(text: string): string[] {
  const lines = text.split(LINE_BREAK)
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** json.dumps with its defaults: `", "` and `": "` separators, every non-ASCII character escaped. */
export function pyDumps(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string') {
    let out = '"'
    for (const ch of value) {
      const code = ch.codePointAt(0) as number
      if (ch === '"') out += '\\"'
      else if (ch === '\\') out += '\\\\'
      else if (ch === '\n') out += '\\n'
      else if (ch === '\r') out += '\\r'
      else if (ch === '\t') out += '\\t'
      else if (ch === '\b') out += '\\b'
      else if (ch === '\f') out += '\\f'
      else if (code < 0x20 || code > 0x7e) {
        if (code > 0xffff) {
          const v = code - 0x10000
          out += '\\u' + (0xd800 + (v >> 10)).toString(16).padStart(4, '0')
          out += '\\u' + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0')
        } else out += '\\u' + code.toString(16).padStart(4, '0')
      } else out += ch
    }
    return out + '"'
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return '[' + value.map(pyDumps).join(', ') + ']'
  const entries = Object.entries(value as Record<string, unknown>)
  return '{' + entries.map(([k, v]) => pyDumps(k) + ': ' + pyDumps(v)).join(', ') + '}'
}

/** repr() of a string: single quotes, backslashes and control characters escaped. */
function pyRepr(value: string): string {
  const quote = value.includes("'") && !value.includes('"') ? '"' : "'"
  let out = quote
  for (const ch of value) {
    const code = ch.codePointAt(0) as number
    if (ch === quote || ch === '\\') out += '\\' + ch
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (code < 0x20 || code === 0x7f) out += '\\x' + code.toString(16).padStart(2, '0')
    else out += ch
  }
  return out + quote
}

/** shlex.quote */
function shQuote(text: string): string {
  if (text === '') return "''"
  if (!/[^A-Za-z0-9_@%+=:,./-]/.test(text)) return text
  return "'" + text.replace(/'/g, `'"'"'`) + "'"
}

// ---------------------------------------------------------------------------------------------
// Paths and git

async function expand(io: Io, path: string): Promise<string> {
  return io.realpath(expanduser(path, io.home))
}

export async function load(io: Io, data: Record<string, unknown>, others: Other[] = []): Promise<Domain> {
  const list = (key: string): string[] => (Array.isArray(data[key]) ? (data[key] as unknown[]) : []).filter((v): v is string => typeof v === 'string')
  const rawList = (key: string): unknown[] => (Array.isArray(data[key]) ? (data[key] as unknown[]) : [])
  const terms = list('terms')
  const pattern = terms.filter(t => t).map(t => `(?<![A-Za-z0-9])(?:${t})(?![A-Za-z0-9])`).join('|')
  return {
    folders: await Promise.all(rawList('folders').map(p => expand(io, p as string))),
    scratch: await Promise.all(rawList('scratch').map(p => expand(io, p as string))),
    repos: rawList('repos').map(r => (r as string).toLowerCase()),
    servers: new Set(rawList('servers') as string[]),
    neutral: new Set(rawList('neutral_servers') as string[]),
    neutralFolders: await Promise.all(rawList('neutral_folders').map(p => expand(io, p as string))),
    neutralRepos: rawList('neutral_repos').map(r => (r as string).toLowerCase()),
    terms: pattern ? new RegExp(pattern, 'i') : null,
    others,
    plugins: list('plugins'),
    denyUnownedStart: data.deny_unowned_start === true,
    neutralStarts: await Promise.all(rawList('neutral_starts').map(p => expand(io, p as string))),
  }
}

export function termPattern(terms: unknown): RegExp | null {
  const list = (Array.isArray(terms) ? terms : []).filter((t): t is string => typeof t === 'string' && t !== '')
  const pattern = list.map(t => `(?<![A-Za-z0-9])(?:${t})(?![A-Za-z0-9])`).join('|')
  return pattern ? new RegExp(pattern, 'i') : null
}

/** A declaration seen from another domain: its terms and what it owns. */
export async function otherOf(io: Io, name: string, data: Record<string, unknown>): Promise<Other> {
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string')
  return {
    name,
    folders: await Promise.all(strings(data.folders).map(p => expand(io, p))),
    repos: strings(data.repos).map(r => r.toLowerCase()),
    terms: termPattern(data.terms),
  }
}

/** Whether the domain owns a path, by folder, by the common dir of a worktree, or by origin. */
export function ownsStart(d: Domain, io: Io, path: string): Promise<boolean> {
  return ownsPath(d, io, path)
}

/** How long the longest folder of the domain holding the path is, 0 when it owns the path by worktree or origin only. */
export async function matchLength(d: Domain, io: Io, path: string): Promise<number> {
  const real = await expand(io, path)
  let best = 0
  for (const folder of d.folders) if (under(io, real, [folder])) best = Math.max(best, folder.length)
  return best
}

/** Why a declaration cannot be trusted to name a domain, or undefined when it can. */
export function dataProblem(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'it is not an object'
  const folders = (data as Record<string, unknown>).folders
  if (!Array.isArray(folders) || !folders.some(f => typeof f === 'string' && f !== '')) return 'it lists no folder the domain owns'
  return undefined
}

function under(io: Io, path: string, roots: string[]): boolean {
  const p = io.foldCase ? path.toLowerCase() : path
  for (const r of roots) {
    const root = io.foldCase ? r.toLowerCase() : r
    if (fnmatch(p, root)) return true
    if (fnmatch(p, root.replace(/\/+$/, '') + '/*')) return true
  }
  return false
}

async function runGit(io: Io, path: string, ...args: string[]): Promise<string | null> {
  return io.git(path, args)
}

async function existingDir(io: Io, path: string): Promise<string> {
  let start = (await io.isDir(path)) ? path : dirname(path)
  while (start) {
    if (await io.isDir(start)) return start
    start = dirname(start)
  }
  return start
}

async function remoteSlug(io: Io, path: string): Promise<string | null> {
  const match = GITHUB_SLUG.exec((await runGit(io, path, 'remote', 'get-url', 'origin')) || '')
  return match ? match[1]! : null
}

export function repoIn(slug: string | null, globs: string[]): boolean {
  if (!slug) return false
  return globs.some(r => fnmatch(slug.toLowerCase(), r))
}

function ownsRepo(d: { repos: string[] }, slug: string | null): boolean {
  return repoIn(slug, d.repos)
}

async function ownsPath(d: { folders: string[]; repos: string[] }, io: Io, path: string | undefined): Promise<boolean> {
  if (!path) return false
  const real = await expand(io, path)
  if (under(io, real, d.folders)) return true
  const where = await existingDir(io, real)
  const common = await runGit(io, where, 'rev-parse', '--path-format=absolute', '--git-common-dir')
  if (!common) return false
  if (under(io, dirname(await io.realpath(common.trim())), d.folders)) return true
  return ownsRepo(d, await remoteSlug(io, where))
}

/** Text that carries another domain's terms, headed for a target that domain does not own. */
async function foreignTerms(d: Domain, io: Io, write: Write): Promise<boolean> {
  const [, path, slug, text] = write
  if (!text) return false
  for (const other of d.others) {
    if (!other.terms || !other.terms.test(text)) continue
    if (slug ? repoIn(slug, other.repos) : await ownsPath(other, io, path)) continue
    return true
  }
  return false
}

function hasTerms(d: Domain, text: string): boolean {
  if (!text) return false
  if (!d.terms) return false
  return d.terms.test(text)
}

async function isScratch(d: Domain, io: Io, path: string | undefined): Promise<boolean> {
  if (!path) return false
  return under(io, await expand(io, path), d.scratch)
}

export function mcpWrite(action: string): boolean {
  const words = action.replace(CAMEL, '_').toLowerCase().split(/[-_]+/).filter(w => w)
  if (words.some(w => w.startsWith('authenticat'))) return false
  for (const word of words) {
    if (WRITE_VERBS.has(word)) return true
    if (READ_VERBS.has(word)) return false
  }
  return true
}

async function stagedAdded(io: Io, path: string): Promise<string> {
  const lines = splitlines((await runGit(io, path, 'diff', '--cached', '-U0')) || '')
  return lines.filter(l => !l.startsWith('+++') && l.startsWith('+')).map(l => l.slice(1)).join('\n')
}

const wordAt = (seg: string[], i: number): string => (i < seg.length ? seg[i]! : '')

function resolve(io: Io, here: string, word: string): string {
  const w = word.replace('${HOME}', '~').replace('$HOME', '~')
  return normpath(join(here, expanduser(w, io.home)))
}

const usable = (path: string): boolean => path !== '' && path !== '-'

function positionals(words: string[], takes: Set<string>): string[] {
  const found: string[] = []
  let k = 0
  while (k < words.length) {
    const word = words[k]! as string
    k++
    if (word === '--') {
      found.push(...words.slice(k))
      break
    }
    if (word.startsWith('-')) {
      if (takes.has(word)) k++
      continue
    }
    found.push(word)
  }
  return found
}

function flagValues(words: string[], flags: Set<string>): string[] {
  const found: string[] = []
  words.forEach((word, k) => {
    const [key, eq, value] = partition(word, '=')
    if (flags.has(word)) found.push(wordAt(words, k + 1))
    else if (eq) {
      if (flags.has(key)) found.push(value)
    }
  })
  return found
}

// ---------------------------------------------------------------------------------------------
// What a command line has done so far

export type Write = [kind: string, path: string, slug: string | null, text: string]

export class Shell {
  here: string
  prev: string
  dirs: string[] = []
  names: Map<string, string>
  loops: Map<string, string[]>
  found: Write[]
  made: Map<string, [string, string | null]>
  io: Io

  constructor(io: Io, here: string, names?: Map<string, string>, found?: Write[], made?: Map<string, [string, string | null]>, loops?: Map<string, string[]>) {
    this.io = io
    this.here = here
    this.prev = here
    this.names = new Map(names)
    this.loops = new Map(loops)
    this.found = found ?? []
    this.made = made ?? new Map()
  }

  child(): Shell {
    return new Shell(this.io, this.here, this.names, this.found, this.made, this.loops)
  }

  value(name: string): string | undefined {
    if (this.loops.has(name)) return undefined
    if (this.names.has(name)) return this.names.get(name)
    if (name === 'PWD') return this.here
    if (name === '_') return undefined
    return this.io.env[name]
  }

  expand(word: string): string {
    return word.replace(VARIABLE, (m, a?: string, b?: string) => this.value((a || b) as string) || m)
  }

  write(path: string): void {
    if (usable(path)) this.found.push(['path', resolve(this.io, this.here, path), null, ''])
  }
}

const TREE_VERBS = new Set([
  'pull', 'checkout', 'switch', 'reset', 'stash', 'merge', 'rebase', 'restore', 'clean', 'am',
  'cherry-pick', 'rm', 'mv', 'add',
])
const STASH_READS = new Set(['list', 'show'])
const CLONE_VALUE_FLAGS = new Set([
  '-b', '--branch', '-o', '--origin', '--depth', '-c', '--config', '--reference',
  '--reference-if-able', '--template', '-u', '--upload-pack', '--separate-git-dir', '-j',
  '--jobs', '--shallow-since', '--shallow-exclude', '--filter', '--bundle-uri', '--server-option',
])
const WORKTREE_VALUE_FLAGS = new Set(['-b', '-B', '--reason'])

function treeWrite(verb: string, rest: string[], where: string): Write[] {
  if (verb === 'stash' && STASH_READS.has(wordAt(rest, 0))) return []
  return [['path', where, null, '']]
}

function cloneWrite(sh: Shell, rest: string[], where: string): Write[] {
  const args = positionals(rest, CLONE_VALUE_FLAGS)
  if (args.length === 0) return []
  const parts = args[0]!.replace(/\/+$/, '').split(/[/:]/)
  const fallback = (parts[parts.length - 1]! as string).replace(/\.git$/, '')
  const dest = resolve(sh.io, where, args.length > 1 ? args[1]! : fallback)
  const match = GITHUB_SLUG.exec(args[0]!)
  sh.made.set(dest, [dest, match ? match[1]! : null])
  return [['path', dest, null, '']]
}

async function worktreeWrite(sh: Shell, rest: string[], where: string): Promise<Write[]> {
  if (wordAt(rest, 0) !== 'add') return []
  const args = positionals(rest.slice(1), WORKTREE_VALUE_FLAGS)
  if (args.length === 0) return []
  const dest = resolve(sh.io, where, args[0]!)
  sh.made.set(dest, [where, await remoteSlug(sh.io, where)])
  return [['path', dest, null, '']]
}

/** The branch or tag names a git command creates or pushes, joined, or '' when it names none. */
function refNames(verb: string, rest: string[]): string {
  if (verb === 'checkout' || verb === 'switch') {
    const at = rest.findIndex(w => BRANCH_MAKERS.has(w))
    return at >= 0 ? wordAt(rest, at + 1) : ''
  }
  if (verb === 'branch' || verb === 'tag') return positionals(rest, new Set(['-m', '-M', '-c', '-C', '-u', '--set-upstream-to', '-F', '--file'])).join(' ')
  return ''
}

async function gitWrites(seg: string[], sh: Shell): Promise<Write[]> {
  let where = sh.here
  let i = 1
  while (wordAt(seg, i).startsWith('-')) {
    if (seg[i]! === '-C') where = resolve(sh.io, where, wordAt(seg, i + 1))
    const takesValue = seg[i]! === '-C' || seg[i]! === '-c'
    i += takesValue ? 2 : 1
  }
  const verb = wordAt(seg, i)
  const rest = seg.slice(i + 1)
  if (verb === 'clone') return cloneWrite(sh, rest, where)
  if (verb === 'worktree') return worktreeWrite(sh, rest, where)
  if (TREE_VERBS.has(verb)) {
    const named = refNames(verb, rest)
    const writes = treeWrite(verb, rest, where)
    return named ? [...writes, ['ref', where, null, named]] : writes
  }
  if (verb === 'push') {
    const target = rest.find(w => GITHUB_SLUG.test(w))
    if (target) return [[verb, where, (GITHUB_SLUG.exec(target) as RegExpExecArray)[1]!, '']]
  }
  const named = refNames(verb, rest)
  if (named) return [['ref', where, null, named]]
  if (verb !== 'commit' && verb !== 'push') return []
  const pushed = positionals(rest, new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec'])).slice(1).join(' ')
  const message = verb === 'commit' ? rest.join(' ') : pushed
  const made = sh.made.get(where)
  if (made) return [[verb, made[0], made[1], message]]
  const staged = verb === 'commit' ? '\n' + (await stagedAdded(sh.io, where)) : ''
  return [[verb, where, await remoteSlug(sh.io, where), message + staged]]
}

function ghApiWrites(seg: string[]): boolean {
  let method: string | null = null
  let fields = false
  seg.forEach((word, k) => {
    if (word === '-X' || word === '--method') method = wordAt(seg, k + 1)
    else if (word.startsWith('--method=')) method = partition(word, '=')[2]
    else if (word.startsWith('-X')) method = word.slice(2)
    else if (GH_FIELD_FLAGS.has(word)) fields = true
    else if (startsWithAny(word, GH_FIELD_PREFIXES)) fields = true
  })
  if (method) return (method as string).toUpperCase() !== 'GET'
  if (seg.includes('graphql')) return seg.some(word => word.includes('mutation'))
  return fields
}

async function readFile(io: Io, here: string, name: string): Promise<string> {
  if (!name) return ''
  return io.readText(join(here, expanduser(name, io.home)))
}

function ghSlug(text: string | undefined | null): string | null {
  if (!text) return null
  const trimmed = text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/, '')
  let parts = trimmed.replace(/\.git$/, '').split('/').filter(p => p)
  const hostFirst = parts.length > 2 && parts[0]!.includes('.')
  if (hostFirst) parts = parts.slice(1)
  if (parts.length < 2) return null
  return parts.slice(0, 2).join('/')
}

function apiSlug(seg: string[]): string | null {
  for (const word of seg) {
    const match = API_PATH.exec(word)
    if (!match) continue
    if (match[1]!.includes('{')) return null
    return match[1]!
  }
  return null
}

function urlSlug(word: string): string | null {
  const match = URL_SLUG.exec(word)
  return match ? match[1]! : null
}

/** [repo, words consumed after this one] for a --repo or -R flag, or null. */
function ghRepoFlag(word: string, next: string): [string, number] | null {
  if (word === '--repo' || word === '-R') return [next, 1]
  if (word.startsWith('--repo=')) return [partition(word, '=')[2], 0]
  if (word.slice(0, 2) === '-R' && word.length > 2) return [word.slice(2).replace(/^=+/, ''), 0]
  return null
}

async function ghWrites(seg: string[], sh: Shell, env: Record<string, string>): Promise<Write[]> {
  const group = wordAt(seg, 1)
  const action = wordAt(seg, 2)
  if (group === 'repo' && action === 'clone') {
    const args = positionals(seg.slice(3), new Set())
    if (args.length === 0) return []
    const segments = args[0]!.replace(/\/+$/, '').split('/')
    const fallback = segments[segments.length - 1] as string
    const dest = resolve(sh.io, sh.here, args.length > 1 ? args[1]! : fallback)
    sh.made.set(dest, [dest, ghSlug(args[0]!)])
    return [['path', dest, null, '']]
  }
  if (action === 'download') {
    const targets = flagValues(seg, GH_DOWNLOAD_FLAGS).filter(usable)
    return targets.map((p): Write => ['path', resolve(sh.io, sh.here, p), null, ''])
  }
  const api = group === 'api'
  const writes = api ? ghApiWrites(seg) : (GH_WRITES[group] ?? new Set<string>()).has(action)
  if (!writes) return []
  let repo: string | null = null
  let url: string | null = null
  const texts: string[] = []
  let k = 1
  while (k < seg.length) {
    const word = seg[k]! as string
    const next = wordAt(seg, k + 1)
    k++
    const flagged = ghRepoFlag(word, next)
    if (flagged) {
      repo = flagged[0]
      k += flagged[1]
    } else if (GH_TEXT_FLAGS.has(word)) {
      texts.push(next)
      k++
    } else if (startsWithAny(word, GH_TEXT_PREFIXES)) {
      texts.push(partition(word, '=')[2])
    } else if (GH_FILE_FLAGS.has(word)) {
      texts.push(await readFile(sh.io, sh.here, next))
      k++
    } else if (url === null) {
      url = urlSlug(word)
    }
  }
  const named = ghSlug(env.GH_REPO || sh.names.get('GH_REPO') || sh.io.env.GH_REPO)
  const fallback = api ? apiSlug(seg) : url
  const slug = ghSlug(repo) || fallback || named || (await remoteSlug(sh.io, sh.here))
  if (api) texts.push(seg.join(' '))
  return [['gh', sh.here, slug, texts.join('\n')]]
}

async function commandWrites(seg: string[], sh: Shell, env: Record<string, string>): Promise<Write[]> {
  const name = basename(seg[0]!)
  if (name === 'git') return gitWrites(seg, sh)
  if (name !== 'gh') return []
  return ghWrites(seg, sh, env)
}

// ---------------------------------------------------------------------------------------------
// Files a command writes

const LAST_ARG_WRITERS = new Set(['cp', 'mv', 'install', 'ln', 'rsync', 'scp', 'ditto'])
const ALL_ARG_WRITERS = new Set(['mkdir', 'touch', 'tee', 'rm', 'rmdir', 'unlink', 'shred', 'truncate'])
const MODE_FIRST_WRITERS = new Set(['chmod', 'chown', 'chgrp', 'chflags'])
const OUTPUT_LONG = new Set([
  '--output', '--out', '--output-dir', '--out-dir', '--outdir', '--outfile', '--out-file',
  '--output-file', '--output-document', '--pack-destination', '--target-directory',
  '--directory-prefix',
])
const set = (...items: string[]) => new Set(items)
const WRITE_FLAGS: Record<string, Set<string>> = {
  curl: set('-o'), sort: set('-o'), gcc: set('-o'), 'g++': set('-o'), cc: set('-o'), clang: set('-o'),
  'clang++': set('-o'), ld: set('-o'), go: set('-o'), pandoc: set('-o'), docker: set('-o'),
  podman: set('-o'), rustc: set('-o'), swiftc: set('-o'), 'yt-dlp': set('-o', '-P'),
  wget: set('-O', '-P', '-o', '-a'), openssl: set('-out', '-keyout'), unzip: set('-d'),
  cp: set('-t'), mv: set('-t'), install: set('-t'), ln: set('-t'),
}
const VALUE_FLAGS: Record<string, Set<string>> = {
  cp: set('-S'), mv: set('-S'), ln: set('-S'), install: set('-m', '-o', '-g', '-S'),
  rsync: set('-e', '-f', '--exclude', '--include', '--filter', '--rsh', '-T', '--temp-dir'),
  scp: set('-P', '-i', '-o', '-F', '-c', '-l', '-S', '-J'),
  mkdir: set('-m', '--mode'), touch: set('-r', '-d', '-t', '-A', '--reference', '--date'),
  truncate: set('-s', '-r', '--size', '--reference'), shred: set('-n', '-s', '--iterations', '--size'),
  zip: set('-b', '-n', '-t', '-tt', '-P', '-x', '-i'),
}
const CLUSTER = /^-[A-Za-z]+$/
const IN_PLACE_CLUSTER = /^-[A-Za-z]*[iI]/
const TAR_MODES = new Set('xcruA')
const TAR_CREATE = new Set('cruA')
const TAR_LONG_MODES: Record<string, string[]> = { '--extract': ['x'], '--get': ['x'], '--create': ['c'], '--append': ['r'], '--update': ['u'] }
const INTERPRETER = /^(?:python[0-9.]*|node|ruby|perl|deno|bun)$/
const CODE_FLAGS = new Set(['-c', '-e', '-E', '--eval', '-p', '--print', 'eval'])
const CODE_WRITES = [
  String.raw`\bopen\(\s*[rfbu]*(['"])(?<p>[^'"]+)\1\s*,\s*(?:mode\s*=\s*)?(['"])[^'"]*[wax+][^'"]*\3`,
  String.raw`\bPath\(\s*[rfbu]*(['"])(?<p>[^'"]+)\1\s*\)\s*\.\s*(?:write_text|write_bytes|touch|mkdir|unlink|rmdir|rename|replace|symlink_to|hardlink_to)\b`,
  String.raw`\b(?:os\.(?:remove|unlink|mkdir|makedirs|rmdir|removedirs|rename|replace)|shutil\.rmtree)\(\s*[rfbu]*(['"])(?<p>[^'"]+)\1`,
  String.raw`\bshutil\.(?:copy|copy2|copyfile|copytree|move)\([^,]+,\s*[rfbu]*(['"])(?<p>[^'"]+)\1`,
  String.raw`\b(?:writeFileSync|appendFileSync|writeFile|appendFile|mkdirSync|rmSync|rmdirSync|unlinkSync|createWriteStream|writeTextFile|Bun\.write|fs\.(?:mkdir|rm|rmdir|unlink|rename))\(\s*(['"\x60])(?<p>[^'"\x60]+)\1`,
  String.raw`\bFile\.(?:write|binwrite|delete|unlink)\(\s*(['"])(?<p>[^'"]+)\1`,
  String.raw`\bopen\s*\(?\s*[^,()'"]+,\s*(['"])\+?>>?\1\s*,\s*(['"])(?<p>[^'"]+)\2`,
  String.raw`\bopen\s*\(?\s*[^,()'"]+,\s*(['"])\+?>>?\s*(?<p>[^'"\s]+)\1`,
].map(source => new RegExp(source, 'g'))
const ASSIGN_PY = /(?:^|;)\s*(?<n>[A-Za-z_]\w*)\s*=\s*(?:Path\(\s*)?(?:os\.path\.expanduser\(\s*)?[rfbu]*(['"])(?<v>[^'"]+)\2\s*\)*\s*(?=;|$)/gm
const ASSIGN_JS = new RegExp(String.raw`\b(?:const|let|var)\s+(?<n>[A-Za-z_]\w*)\s*=\s*(?:path\.\w+\(\s*)?(['"\x60])(?<v>[^'"\x60]+)\2\s*\)?`, 'g')
const SHELL_CALL = new RegExp(String.raw`\b(?:os\.(?:system|popen)|subprocess\.(?:run|call|check_call|check_output|Popen)|execSync|spawnSync|execFileSync)\(\s*(?<a>\[[^\]]*\]|(['"\x60])(?:(?!\2).)+\2)`, 'g')
const NEXT = Symbol('next')

function longOutput(word: string): string | null {
  const key = partition(word, '=')[0].toLowerCase()
  return OUTPUT_LONG.has(key) ? key : null
}

/** For a short write flag: the path joined to it, NEXT when the next word holds it, else null. */
function shortWrite(word: string, flags: Set<string>): string | typeof NEXT | null {
  if (flags.has(word)) return NEXT
  for (const flag of flags) {
    if (flag.length !== 2) continue
    if (word.length > 2 && word.startsWith(flag)) return word.slice(2)
    if (CLUSTER.test(word) && word.endsWith(flag[1]!)) return NEXT
  }
  return null
}

type TarState = { modes: Set<string>; archive: string; folder: string }

function tarLong(word: string, args: string[], k: number, state: TarState): number {
  const [key, eq, inline] = partition(word, '=')
  let value = inline
  let next = k
  if ((key === '--file' || key === '--directory') && !eq) {
    value = wordAt(args, k)
    next = k + 1
  }
  if (key === '--file') state.archive = value
  if (key === '--directory') state.folder = value
  for (const mode of TAR_LONG_MODES[key] ?? []) state.modes.add(mode)
  return next
}

function tarWrites(args: string[]): string[] {
  const state: TarState = { modes: new Set(), archive: '', folder: '' }
  let k = 0
  while (k < args.length) {
    const word = args[k]! as string
    k++
    if (word.startsWith('--')) {
      k = tarLong(word, args, k, state)
      continue
    }
    const bareFirst = k === 1 && /^\p{L}+$/u.test(word)
    if (!(word.startsWith('-') || bareFirst)) continue
    for (const letter of word.replace(/^-+/, '')) {
      if (TAR_MODES.has(letter)) state.modes.add(letter)
      if (letter === 'f') {
        state.archive = wordAt(args, k)
        k++
      } else if (letter === 'C') {
        state.folder = wordAt(args, k)
        k++
      }
    }
  }
  const found = state.modes.has('x') ? [state.folder] : []
  const creates = [...state.modes].some(m => TAR_CREATE.has(m))
  return found.concat(creates ? [state.archive] : [])
}

function isOption(word: string): boolean {
  if (word === '-') return false
  return word.startsWith('-')
}

function sedFiles(args: string[]): string[] {
  let inPlace = false
  let scripted = false
  const files: string[] = []
  let k = 0
  while (k < args.length) {
    const word = args[k]! as string
    k++
    if (['-e', '--expression', '-f', '--file'].includes(word)) {
      scripted = true
      k++
      continue
    }
    if (word.startsWith('--expression=') || word.startsWith('--file=')) {
      scripted = true
      continue
    }
    if (word === '-i' || word === '-I') {
      const suffix = wordAt(args, k)
      inPlace = true
      if (suffix === '' || suffix.startsWith('.')) k++
      continue
    }
    inPlace = inPlace || word.startsWith('--in-place') || IN_PLACE_CLUSTER.test(word)
    if (!isOption(word)) files.push(word)
  }
  if (!inPlace) return []
  return scripted ? files : files.slice(1)
}

function perlFiles(args: string[]): string[] {
  let inPlace = false
  let coded = false
  const files: string[] = []
  let k = 0
  while (k < args.length) {
    const word = args[k]! as string
    k++
    if (!isOption(word)) {
      files.push(word)
      continue
    }
    const letters = word.slice(1).split('.')[0] as string
    inPlace = inPlace || letters.includes('i')
    if (letters.slice(-1) === 'e' || letters.slice(-1) === 'E') {
      coded = true
      k++
    }
  }
  if (!inPlace) return []
  return coded ? files : files.slice(1)
}

function ffmpegOutput(args: string[]): string[] {
  if (args.length === 0) return []
  const last = args[args.length - 1]! as string
  if (last.startsWith('-')) return []
  if (args.length > 1 && args[args.length - 2]! === '-i') return []
  return [last]
}

/** The code with each variable set once to a string literal replaced by that literal. */
function withLiterals(code: string): string {
  const names = new Map<string, string>()
  for (const pattern of [ASSIGN_PY, ASSIGN_JS]) {
    for (const m of code.matchAll(pattern)) names.set(m.groups!.n!, m.groups!.v!)
  }
  let text = code
  for (const [name, value] of names) {
    text = text.replace(new RegExp('(?<![\\w.\'"\x60])' + name + '(?![\\w\'"\x60(=])', 'g'), () => pyRepr(value))
  }
  return text
}

function codeWrites(texts: string[]): string[] {
  const literal = texts.map(withLiterals)
  const found: string[] = []
  for (const text of literal) {
    for (const pattern of CODE_WRITES) {
      for (const m of text.matchAll(pattern)) found.push(m.groups!.p!)
    }
  }
  return found
}

/** The commands code runs through os.system, subprocess or child_process with a literal argument. */
function codeCommands(text: string): string[] {
  const found: string[] = []
  for (const m of text.matchAll(SHELL_CALL)) {
    const arg = m.groups!.a!
    if (arg[0] === '[') {
      const parts = [...arg.matchAll(/(['"])((?:(?!\1).)*)\1/g)]
      found.push(parts.map(p => shQuote(p[2]!)).join(' '))
    } else {
      found.push(arg.slice(1, -1))
    }
  }
  return found
}

function flagWrites(args: string[], name: string): [string[], string[], boolean] {
  const writesTo = WRITE_FLAGS[name] ?? new Set<string>()
  const takes = VALUE_FLAGS[name] ?? new Set<string>()
  const found: string[] = []
  const positional: string[] = []
  let targeted = false
  let k = 0
  while (k < args.length) {
    const word = args[k]! as string
    const next = wordAt(args, k + 1)
    k++
    const flag = longOutput(word)
    if (flag) {
      const joined = word.includes('=')
      found.push(joined ? partition(word, '=')[2] : next)
      if (!joined) k++
      targeted = targeted || flag === '--target-directory'
      continue
    }
    const short = shortWrite(word, writesTo)
    if (short === NEXT) {
      found.push(next)
      k++
    } else if (short !== null) {
      found.push(short)
    }
    if (short !== null) {
      targeted = targeted || word.startsWith('-t')
      continue
    }
    if (word === '--') {
      positional.push(...args.slice(k))
      break
    }
    if (isOption(word)) {
      if (takes.has(word)) k++
      continue
    }
    positional.push(word)
  }
  return [found, positional, targeted]
}

/** Paths a command writes: copies, moves, removals, -o style flags, in-place edits, extracts. */
function fileWrites(io: Io, seg: string[], here: string, bodies: string[]): Write[] {
  const name = basename(seg[0]!)
  const args = seg.slice(1)
  const [found, positional, targeted] = flagWrites(args, name)
  if (LAST_ARG_WRITERS.has(name) && positional.length > 1 && !targeted) found.push(positional[positional.length - 1]!)
  if (ALL_ARG_WRITERS.has(name)) found.push(...positional)
  if (MODE_FIRST_WRITERS.has(name)) found.push(...positional.slice(1))
  if (name === 'dd') found.push(...args.filter(a => a.startsWith('of=')).map(a => a.slice(3)))
  if (name === 'tar') found.push(...tarWrites(args))
  if (name === 'zip') found.push(...positional.slice(0, 1))
  if (name === 'ffmpeg') found.push(...ffmpegOutput(args))
  if (name === 'sed') found.push(...sedFiles(args))
  if (name === 'perl') found.push(...perlFiles(args))
  if (INTERPRETER.test(name)) {
    const code = args.flatMap((word, k) => (CODE_FLAGS.has(word) ? [wordAt(args, k + 1)] : []))
    found.push(...codeWrites([...code, ...bodies]))
  }
  return found.filter(usable).map((f): Write => ['path', resolve(io, here, f), null, ''])
}

// ---------------------------------------------------------------------------------------------
// Walking a command line

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', 'esac', '!', '{', '}', 'time', 'coproc'])
const SKIPPED = new Set(['select', 'case', '[[', '[', 'test', 'function'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh'])
const SHELL_VALUE_FLAGS = new Set(['-o', '+o', '-O', '+O', '--rcfile', '--init-file'])
const DECLARERS = new Set(['export', 'local', 'declare', 'typeset', 'readonly'])
const WRAPPERS: Record<string, Set<string>> = {
  sudo: set('-u', '-g', '-C', '-D', '-h', '-p', '-r', '-t', '-U'),
  doas: set('-u', '-C'),
  env: set('-u', '-C', '-S', '--unset', '--chdir', '--split-string'),
  nohup: set(), command: set(), builtin: set(), exec: set('-a'),
  nice: set('-n'), timeout: set('-s', '-k', '--signal', '--kill-after'),
  stdbuf: set('-i', '-o', '-e'), caffeinate: set('-t', '-w'),
  xargs: set(
    '-I', '-n', '-P', '-L', '-d', '-E', '-s', '-a', '--max-args', '--max-procs',
    '--delimiter', '--arg-file', '--max-lines', '--eof',
  ),
}
const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir'])
const FIND_OUTPUTS = new Set(['-fprint', '-fprint0', '-fprintf', '-fls'])
const WRITE_REDIRECTS = new Set(['>', '>>', '>|', '&>', '&>>', '<>'])
const DUPLICATE = /^(?:\d+-?|-)$/

/** The command's words, and the files its redirections write. */
function splitRedirects(seg: Tok[]): [string[], string[]] {
  const words: string[] = []
  const targets: string[] = []
  let k = 0
  while (k < seg.length) {
    const tok = seg[k]!
    k++
    if (tok.kind !== 'op') {
      words.push(tok.text)
      continue
    }
    let target = ''
    if (k < seg.length && seg[k]!.kind !== 'op') {
      target = seg[k]!.text
      k++
    }
    let kind = tok.text.replace(/^[0-9]+/, '')
    if (kind === '>&') kind = DUPLICATE.test(target) ? '<&' : '>'
    if (WRITE_REDIRECTS.has(kind)) targets.push(target)
  }
  return [words, targets]
}

function dropKeywords(words: string[]): string[] {
  const k = words.findIndex(w => !KEYWORDS.has(w))
  return k < 0 ? [] : words.slice(k)
}

function assign(sh: Shell, words: string[]): void {
  for (const word of words) {
    if (ASSIGNMENT.test(word)) {
      const [name, , value] = partition(word, '=')
      sh.names.set(name, sh.expand(value))
    }
  }
}

function wrapperEnd(words: string[], takes: Set<string>): number {
  let k = 1
  while (k < words.length) {
    const flag = words[k]! as string
    if (flag === '--') return k + 1
    if (!isOption(flag)) return k
    k += takes.has(flag) ? 2 : 1
  }
  return k
}

/** Strip keywords, assignments and wrappers such as sudo or xargs from a command. */
function unwrap(input: string[], env: Record<string, string>): string[] {
  let words = input
  while (words.length > 0) {
    const head = basename(words[0]!)
    if (KEYWORDS.has(words[0]!)) {
      words = words.slice(1)
      continue
    }
    if (ASSIGNMENT.test(words[0]!)) {
      const [name, , value] = partition(words[0]!, '=')
      env[name] = value
      words = words.slice(1)
      continue
    }
    if (!Object.hasOwn(WRAPPERS, head)) return words
    let k = wrapperEnd(words, WRAPPERS[head] as Set<string>)
    if (head === 'timeout') k++
    words = words.slice(k)
  }
  return words
}

function shellCode(words: string[]): string | null {
  let wantsCode = false
  let k = 1
  while (k < words.length) {
    const word = words[k]! as string
    if (!(word.startsWith('-') || word.startsWith('+'))) return wantsCode ? word : null
    if (SHELL_VALUE_FLAGS.has(word)) {
      k += 2
      continue
    }
    if (!word.startsWith('--')) wantsCode = wantsCode || word.slice(1).includes('c')
    k++
  }
  return null
}

function changeDir(sh: Shell, input: string[]): void {
  let args = input
  while (['-P', '-L', '-e', '-@'].includes(args[0]!)) args = args.slice(1)
  if (args[0]! === '--') args = args.slice(1)
  const target = args.length > 0 ? args[0]! : '~'
  const next = target === '-' ? sh.prev : resolve(sh.io, sh.here, target)
  sh.prev = sh.here
  sh.here = next
}

async function findWrites(sh: Shell, words: string[], depth: number): Promise<void> {
  let k = 1
  const roots: string[] = []
  while (k < words.length) {
    if (startsWithAny(words[k]!, ['-', '(', '!'])) break
    roots.push(words[k]!)
    k++
  }
  while (k < words.length) {
    const word = words[k]! as string
    k++
    if (FIND_EXEC.has(word)) {
      let end = k
      while (end < words.length) {
        if (words[end]! === ';' || words[end]! === '+') break
        end++
      }
      for (const root of roots.length > 0 ? roots : ['.']) {
        await runWords(sh, words.slice(k, end).map(w => (w === '{}' ? root : w)), [], depth + 1)
      }
      k = end + 1
    } else if (word === '-delete') {
      for (const root of roots.length > 0 ? roots : ['.']) sh.write(root)
    } else if (FIND_OUTPUTS.has(word)) {
      sh.write(wordAt(words, k))
    }
  }
}

function pushDir(sh: Shell, words: string[]): void {
  const target = words.slice(1).find(w => !(w.startsWith('-') || w.startsWith('+')))
  if (target !== undefined) {
    sh.dirs.push(sh.here)
    sh.prev = sh.here
    sh.here = resolve(sh.io, sh.here, target)
  }
}

function popDir(sh: Shell): void {
  if (sh.dirs.length > 0) {
    sh.prev = sh.here
    sh.here = sh.dirs.pop() as string
  }
}

async function runShell(sh: Shell, words: string[], bodies: string[], depth: number): Promise<void> {
  const code = shellCode(words)
  const texts = code !== null ? [code] : bodies
  for (const text of texts) await walk(sh.child(), text, depth + 1)
}

function startLoop(sh: Shell, words: string[]): void {
  if (wordAt(words, 2) !== 'in') return
  const values = words.slice(3).filter(w => !w.includes('$'))
  if (values.length > 0) sh.loops.set(words[1]!, values)
}

async function runCommand(sh: Shell, words: string[], env: Record<string, string>, bodies: string[], depth: number): Promise<void> {
  const name = basename(words[0]!)
  if (SKIPPED.has(name)) return
  if (words[0]!.startsWith('((')) return
  if (name === 'for') startLoop(sh, words)
  else if (name === 'cd') changeDir(sh, words.slice(1))
  else if (name === 'pushd') pushDir(sh, words)
  else if (name === 'popd') popDir(sh)
  else if (DECLARERS.has(name)) assign(sh, words.slice(1))
  else if (SHELLS.has(name)) await runShell(sh, words, bodies, depth)
  else if (name === 'eval') await walk(sh.child(), words.slice(1).join(' '), depth + 1)
  else if (name === 'find') await findWrites(sh, words, depth)
  else {
    sh.found.push(...(await commandWrites(words, sh, env)))
    sh.found.push(...fileWrites(sh.io, words, sh.here, bodies))
    if (INTERPRETER.test(name)) await runCodeCommands(sh, words, bodies, depth)
  }
}

async function runCodeCommands(sh: Shell, words: string[], bodies: string[], depth: number): Promise<void> {
  const code = words.flatMap((word, k) => (CODE_FLAGS.has(word) ? [wordAt(words, k + 1)] : []))
  for (const text of [...code, ...bodies]) {
    for (const command of codeCommands(text)) await walk(sh.child(), command, depth + 1)
  }
}

async function runWords(sh: Shell, input: string[], bodies: string[], depth: number): Promise<void> {
  const env: Record<string, string> = {}
  const words = unwrap(input, env)
  if (words.length > 0) {
    await runCommand(sh, words, env, bodies, depth)
    sh.names.set('_', words[words.length - 1]!)
  }
}

function loopNames(sh: Shell, words: string[]): string[] {
  const named = new Set<string>()
  for (const w of words) for (const m of w.matchAll(VARIABLE)) named.add((m[1] || m[2]) as string)
  return [...named].filter(n => sh.loops.has(n)).sort()
}

/** Run a command once per value of each loop variable it uses. */
async function runExpanded(sh: Shell, input: string[], inputTargets: string[], bodies: string[], depth: number): Promise<void> {
  const words = input.map(w => sh.expand(w))
  const targets = inputTargets.map(t => sh.expand(t))
  const looped = loopNames(sh, [...words, ...targets])
  if (looped.length > 0) {
    const name = looped[0] as string
    const values = sh.loops.get(name)!
    sh.loops.delete(name)
    for (const value of values) {
      sh.names.set(name, value)
      await runExpanded(sh, words, targets, bodies, depth)
    }
    sh.loops.set(name, values)
    return
  }
  const start = sh.found.length
  for (const target of targets) sh.write(target)
  if (words.length > 0) await runWords(sh, words, bodies, depth)
  carryText(sh, start, words, bodies)
}

const TEXT_WRITERS = new Set(['echo', 'printf', 'sed'])

/** The text a command writes: its heredoc bodies, plus echo, printf or sed's own words. */
function writtenText(sh: Shell, words: string[], bodies: string[], written: Set<string>): string {
  const body = bodies.join(' ')
  if (!TEXT_WRITERS.has(basename(wordAt(words, 0)))) return body
  const args = words.slice(1).filter(w => !written.has(resolve(sh.io, sh.here, w)))
  return args.join(' ') + ' ' + body
}

/** Attach the written text to each new file write, so a neutral folder can check it for terms. */
function carryText(sh: Shell, start: number, words: string[], bodies: string[]): void {
  const written = new Set(sh.found.slice(start).map(w => w[1]))
  const text = writtenText(sh, words, bodies, written)
  for (let k = start; k < sh.found.length; k++) {
    const [kind, path, slug, old] = sh.found[k] as Write
    if (kind !== 'path') continue
    if (old || slug) continue
    sh.found[k] = [kind, path, slug, text]
  }
}

async function runSegment(sh: Shell, seg: Tok[], depth: number): Promise<void> {
  const bodies = seg.filter(t => t.kind === 'heredoc').map(t => t.text)
  let [words, targets] = splitRedirects(seg.filter(t => t.kind !== 'heredoc'))
  words = dropKeywords(words)
  if (words.length > 0 && words.every(w => ASSIGNMENT.test(w))) {
    assign(sh, words)
    words = []
  }
  await runExpanded(sh, words, targets, bodies, depth)
}

const isSeparator = (tok: Tok): boolean => tok.kind === 'op' && SEPARATOR_OPS.has(tok.text)

async function walk(sh: Shell, command: string, depth = 0): Promise<void> {
  if (depth > 4) return
  const [toks, subs] = tokens(command)
  for (const sub of subs) await walk(sh.child(), sub, depth + 1)
  const stack: string[] = []
  let seg: Tok[] = []
  for (const tok of toks) {
    if (!isSeparator(tok)) {
      seg.push(tok)
      continue
    }
    await runSegment(sh, seg, depth)
    seg = []
    if (tok.text === '(') {
      stack.push(sh.here)
    } else if (tok.text === ')') {
      if (stack.length > 0) sh.here = stack.pop() as string
    }
  }
  await runSegment(sh, seg, depth)
}

/** Each write a command makes, as [kind, path, repo slug, text]. */
export async function bashWrites(io: Io, command: string, cwd: string): Promise<Write[]> {
  const sh = new Shell(io, cwd)
  await walk(sh, command)
  return sh.found
}

// ---------------------------------------------------------------------------------------------
// The verdict

async function neutralPath(d: Domain, io: Io, path: string | undefined): Promise<boolean> {
  if (!path) return false
  return under(io, await expand(io, path), d.neutralFolders)
}

/** A payload field as text, or an empty string when the model sent something else: such a call has no path or command to check. */
const asText = (value: unknown): string => (typeof value === 'string' ? value : '')

async function fileCrosses(d: Domain, io: Io, input: Record<string, unknown>): Promise<boolean> {
  const path = asText(input.file_path) || asText(input.notebook_path) || undefined
  if (path === undefined) return false
  const kept: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input)) if (FILE_TEXT_KEYS.includes(k)) kept[k] = v
  const text = pyDumps(kept)
  if (await isScratch(d, io, path)) return false
  if (await neutralPath(d, io, path)) return hasTerms(d, text)
  return !(await ownsPath(d, io, path))
}

function mcpCrosses(d: Domain, tool: string): boolean {
  const parts = tool.split('__')
  if (parts.length < 3) return false
  const [server, action] = [parts[1]!, parts[2]!]
  if (!mcpWrite(action)) return false
  if (d.servers.has(server)) return false
  return !d.neutral.has(server)
}

async function scratchWrite(d: Domain, io: Io, write: Write): Promise<boolean> {
  const [kind, path, slug] = write
  if (path.startsWith('/dev/')) return kind === 'path'
  if (slug) return false
  return isScratch(d, io, path)
}

async function writeCrosses(d: Domain, io: Io, write: Write): Promise<boolean> {
  const [kind, path, slug, text] = write
  if (await scratchWrite(d, io, write)) return false
  if (await foreignTerms(d, io, write)) return true
  let mine: boolean
  let neutral: boolean
  if (slug) {
    mine = ownsRepo(d, slug)
    neutral = repoIn(slug, d.neutralRepos)
  } else {
    mine = await ownsPath(d, io, path)
    neutral = await neutralPath(d, io, path)
  }
  if (neutral) return kind === 'push' ? false : hasTerms(d, text)
  return !mine
}

/** A write from a session started where no domain applies, unless the data turns that warning off. */
async function unownedWrites(d: Domain, io: Io, payload: Payload): Promise<boolean> {
  const { tool, input } = payload
  const start = await expand(io, payload.start)
  if (under(io, start, d.neutralStarts)) return false
  const insideStart = (path: string) => under(io, path, [start])
  if (FILE_TOOLS.has(tool)) {
    const path = asText(input.file_path) || asText(input.notebook_path) || undefined
    if (path === undefined) return false
    if (insideStart(await expand(io, path))) return false
    return !(await isScratch(d, io, path))
  }
  if (tool.startsWith('mcp__')) return mcpWrite(tool.split('__')[2] ?? '')
  if (tool !== 'Bash') return false
  const writes = await bashWrites(io, asText(input.command), payload.cwd || payload.start)
  for (const w of writes) {
    if (await scratchWrite(d, io, w)) continue
    if (w[0] === 'path' && insideStart(await expand(io, w[1]))) continue
    return true
  }
  return false
}

/** True when a session inside the domain writes outside it. */
export async function verdict(d: Domain, io: Io, payload: Payload): Promise<boolean> {
  const { tool, input } = payload
  if (!(await ownsPath(d, io, payload.start))) return d.denyUnownedStart && unownedWrites(d, io, payload)
  if (FILE_TOOLS.has(tool)) return fileCrosses(d, io, input)
  if (tool.startsWith('mcp__')) return mcpCrosses(d, tool)
  if (tool !== 'Bash') return false
  const writes = await bashWrites(io, asText(input.command), payload.cwd || payload.start)
  for (const w of writes) if (await writeCrosses(d, io, w)) return true
  return false
}
