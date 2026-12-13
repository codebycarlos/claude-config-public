// POSIX path helpers with the semantics of Python's os.path, so the guard resolves paths the way
// its Python original did. No Node: everything here is string work.

export function isAbs(path: string): boolean {
  return path.startsWith('/')
}

export function normpath(path: string): string {
  if (path === '') return '.'
  let initial = path.startsWith('/') ? 1 : 0
  if (initial === 1 && path.startsWith('//') && !path.startsWith('///')) initial = 2
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    const last = out[out.length - 1]
    if (part !== '..' || (initial === 0 && out.length === 0) || last === '..') {
      out.push(part)
    } else if (out.length > 0) {
      out.pop()
    }
  }
  return '/'.repeat(initial) + out.join('/') || '.'
}

export function join(base: string, ...rest: string[]): string {
  let path = base
  for (const part of rest) {
    if (part.startsWith('/')) path = part
    else if (path === '' || path.endsWith('/')) path += part
    else path += '/' + part
  }
  return path
}

export function dirname(path: string): string {
  const head = path.slice(0, path.lastIndexOf('/') + 1)
  if (head !== '' && head !== '/'.repeat(head.length)) return head.replace(/\/+$/, '')
  return head
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** `~` and `~/x` become the home folder; `~name` is left alone. */
export function expanduser(path: string, home: string): string {
  if (!path.startsWith('~')) return path
  const end = path.indexOf('/')
  const user = end < 0 ? path.slice(1) : path.slice(1, end)
  if (user !== '' || home === '') return path
  const rest = end < 0 ? '' : path.slice(end)
  return home.replace(/\/+$/, '') + rest || '/'
}

/** Python's fnmatch.fnmatchcase: `*`, `?`, `[seq]` and `[!seq]`, matched against the whole name. */
export function fnmatch(name: string, pattern: string): boolean {
  let source = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] as string
    if (c === '*') {
      source += '.*'
    } else if (c === '?') {
      source += '.'
    } else if (c === '[') {
      let j = i + 1
      if (pattern[j] === '!') j++
      if (pattern[j] === ']') j++
      while (j < pattern.length && pattern[j] !== ']') j++
      if (j >= pattern.length) {
        source += '\\['
      } else {
        let stuff = pattern.slice(i + 1, j).replace(/\\/g, '\\\\')
        if (stuff.startsWith('!')) stuff = '^' + stuff.slice(1)
        else if (stuff.startsWith('^')) stuff = '\\' + stuff
        source += '[' + stuff + ']'
        i = j
      }
    } else {
      source += c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')
    }
  }
  return new RegExp('^' + source + '$', 's').test(name)
}
