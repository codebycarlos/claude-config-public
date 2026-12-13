// Split a shell command into words the way the shell separates commands.
//
// `splitWords` keeps `;`, `&&`, `||`, `|` and `&` as words of their own, while a quoted `a;b` and a
// redirection such as `2>&1` or `&>log` stay one word.
//
// `tokens` is the fuller reader for a guard that has to follow what a command writes: it ends a
// command at a newline, reads here-document bodies apart from the command, drops comments, and
// returns the commands inside `$(...)`, backticks and `<(...)` so they can be checked too.

const PUNCTUATION = ';&|'

export function splitWords(command: string, comments = false): string[] {
  const raw: string[] = []
  let word = ''
  let started = false
  let i = 0
  const n = command.length
  const end = () => {
    if (started) raw.push(word)
    word = ''
    started = false
  }
  while (i < n) {
    const c = command[i] as string
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      end()
      i++
    } else if (PUNCTUATION.includes(c)) {
      end()
      let run = ''
      while (i < n && PUNCTUATION.includes(command[i]!)) run += command[i++]
      raw.push(run)
    } else if (c === '#' && comments && !started) {
      while (i < n && command[i] !== '\n') i++
    } else if (c === '\\') {
      if (i + 1 >= n) throw new Error('No escaped character')
      word += command[i + 1]
      started = true
      i += 2
    } else if (c === "'") {
      const close = command.indexOf("'", i + 1)
      if (close < 0) throw new Error('No closing quotation')
      word += command.slice(i + 1, close)
      started = true
      i = close + 1
    } else if (c === '"') {
      i++
      for (;;) {
        if (i >= n) throw new Error('No closing quotation')
        if (command[i] === '"') break
        if (command[i] === '\\' && i + 1 < n && (command[i + 1] === '"' || command[i + 1] === '\\')) i++
        word += command[i++]
      }
      started = true
      i++
    } else {
      word += c
      started = true
      i++
    }
  }
  end()
  const words: string[] = []
  for (const w of raw) {
    const last = words[words.length - 1] as string
    const before = words[words.length - 2] as string
    if (words.length > 0 && last === '&' && w.startsWith('>') && (words.length < 2 || !/[<>]$/.test(before))) {
      words[words.length - 1] = '&' + w
    } else if (words.length > 0 && /[<>]$/.test(last) && w === '&') {
      words[words.length - 1] += '&'
    } else if (words.length > 0 && /[<>]&$/.test(last)) {
      words[words.length - 1] += w
    } else {
      words.push(w)
    }
  }
  return words
}

/** A shell token: a plain word, an operator (a separator or a redirection), or a here-document body. */
export type Tok = { readonly kind: 'word' | 'op' | 'heredoc'; readonly text: string }

const word = (text: string): Tok => ({ kind: 'word', text })
const op = (text: string): Tok => ({ kind: 'op', text })
const heredoc = (text: string): Tok => ({ kind: 'heredoc', text })

export const SEPARATOR_OPS = new Set([';;', '&&', '||', '|&', ';', '&', '|', '(', ')', '\n'])
const OPERATORS = [
  '&>>', '<<<', '<<-',
  '&>', '&&', '||', '|&', ';;', '>>', '>|', '>&', '<<', '<>', '<&',
  ';', '&', '|', '(', ')', '>', '<', '\n',
]
const DQ_ESCAPE = /\\([\\"$`\n])/g

function tick(text: string, from: number): number {
  let i = from
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2
      continue
    }
    if (text[i] === '`') return i
    i++
  }
  return text.length
}

function dqEnd(text: string, from: number): [number, number] {
  let i = from
  while (i < text.length) {
    const c = text[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '"') return [i, i + 1]
    if (text.startsWith('$(', i)) {
      i = close(text, i + 2, '(', ')') + 1
      continue
    }
    if (c === '`') {
      i = tick(text, i + 1) + 1
      continue
    }
    i++
  }
  return [text.length, text.length]
}

function close(text: string, from: number, opener: string, closer: string): number {
  let depth = 1
  let i = from
  while (i < text.length) {
    const c = text[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === "'") {
      const j = text.indexOf("'", i + 1)
      i = j < 0 ? text.length : j + 1
      continue
    }
    if (c === '"') {
      i = dqEnd(text, i + 1)[1]
      continue
    }
    if (c === opener) {
      depth++
    } else if (c === closer) {
      depth--
      if (depth === 0) return i
    }
    i++
  }
  return text.length
}

function subsIn(text: string): string[] {
  const found: string[] = []
  let i = 0
  while (i < text.length) {
    if (text.startsWith('$((', i)) {
      i = close(text, i + 3, '(', ')') + 2
    } else if (text.startsWith('$(', i)) {
      const end = close(text, i + 2, '(', ')')
      found.push(text.slice(i + 2, end))
      i = end + 1
    } else if (text[i] === '`') {
      const end = tick(text, i + 1)
      found.push(text.slice(i + 1, end))
      i = end + 1
    } else if (text[i] === '\\') {
      i += 2
    } else {
      i++
    }
  }
  return found
}

type Pending = { delimiter: string; strip: boolean; quoted: boolean; index: number }
type Body = { index: number; text: string; quoted: boolean }

function bodies(text: string, from: number, pending: Pending[]): [Body[], number] {
  const found: Body[] = []
  let i = from
  for (const { delimiter, strip, quoted, index } of pending) {
    const lines: string[] = []
    while (i < text.length) {
      let end = text.indexOf('\n', i)
      if (end < 0) end = text.length
      const line = text.slice(i, end)
      i = end + 1
      if ((strip ? line.replace(/^\t+/, '') : line) === delimiter) break
      lines.push(line)
    }
    found.push({ index, text: lines.join('\n'), quoted })
  }
  return [found, Math.min(i, text.length)]
}

function atCommandStart(out: Tok[]): boolean {
  if (out.length === 0) return true
  const last = out[out.length - 1]!
  return last.kind === 'op' && SEPARATOR_OPS.has(last.text)
}

/** Shell tokens of a command, plus the commands nested inside it. */
export function tokens(command: string): [Tok[], string[]] {
  const text = command
  const n = command.length
  const out: Tok[] = []
  const subs: string[] = []
  let pending: Pending[] = []
  const bodiesRead: Body[] = []
  let cur: string[] = []
  let started = false
  let quoted = false
  let expectDelimiter: string | null = null
  let inTest = false
  let i = 0

  const flush = () => {
    if (!started) return
    const value = cur.join('')
    out.push(word(value))
    if (expectDelimiter) {
      pending.push({ delimiter: value, strip: expectDelimiter === '<<-', quoted, index: out.length })
      expectDelimiter = null
    } else if (!quoted) {
      if (value === '[[') inTest = true
      else if (value === ']]') inTest = false
    }
    cur = []
    started = false
    quoted = false
  }

  while (i < n) {
    const c = text[i] as string
    const fresh = !started
    if (c === '\\') {
      if (text.startsWith('\n', i + 1)) {
        i += 2
        continue
      }
      cur.push(text.slice(i + 1, i + 2))
      started = true
      i += 2
      continue
    }
    if (c === "'") {
      let j = text.indexOf("'", i + 1)
      if (j < 0) j = n
      cur.push(text.slice(i + 1, j))
      started = quoted = true
      i = j + 1
      continue
    }
    if (c === '"') {
      const [end, next] = dqEnd(text, i + 1)
      const inner = text.slice(i + 1, end)
      subs.push(...subsIn(inner))
      cur.push(inner.replace(DQ_ESCAPE, (_m, g: string) => (g === '\n' ? '' : g)))
      started = quoted = true
      i = next
      continue
    }
    if (text.startsWith('$((', i)) {
      const end = close(text, i + 3, '(', ')')
      cur.push(text.slice(i, end + 2))
      started = true
      i = end + 2
      continue
    }
    if (text.startsWith('$(', i)) {
      const end = close(text, i + 2, '(', ')')
      subs.push(text.slice(i + 2, end))
      cur.push(text.slice(i, end + 1))
      started = true
      i = end + 1
      continue
    }
    if (text.startsWith('${', i)) {
      const end = close(text, i + 2, '{', '}')
      cur.push(text.slice(i, end + 1))
      started = true
      i = end + 1
      continue
    }
    if (c === '`') {
      const end = tick(text, i + 1)
      subs.push(text.slice(i + 1, end))
      cur.push(text.slice(i, end + 1))
      started = true
      i = end + 1
      continue
    }
    if (fresh && (text.startsWith('<(', i) || text.startsWith('>(', i))) {
      const end = close(text, i + 2, '(', ')')
      subs.push(text.slice(i + 2, end))
      cur.push(text.slice(i, end + 1))
      started = true
      i = end + 1
      continue
    }
    if (fresh && c === '#') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? n : end
      continue
    }
    if (c === ' ' || c === '\t') {
      flush()
      i++
      continue
    }
    const current = cur.join('')
    if (c === '(' && current.endsWith('=') && !quoted) {
      const end = close(text, i + 1, '(', ')')
      cur.push(text.slice(i, end + 1))
      i = end + 1
      continue
    }
    if (fresh && text.startsWith('((', i) && atCommandStart(out)) {
      const end = close(text, i + 2, '(', ')')
      cur.push(text.slice(i, end + 2))
      started = true
      i = end + 2
      continue
    }
    if (inTest && '<>()'.includes(c)) {
      cur.push(c)
      started = true
      i++
      continue
    }
    if ('&|;<>()\n'.includes(c)) {
      const found = OPERATORS.find(o => text.startsWith(o, i)) as string
      const isFdNumber = '<>'.includes(found[0]!) && /^[0-9]+$/.test(current) && !quoted
      let prefix = ''
      if (isFdNumber) {
        prefix = current
        cur = []
        started = false
      } else {
        flush()
      }
      out.push(op(prefix + found))
      i += found.length
      if (found === '<<' || found === '<<-') expectDelimiter = found
      if (found === ';' || found === '\n') inTest = false
      if (found === '\n' && pending.length > 0) {
        const [read, resume] = bodies(text, i, pending)
        bodiesRead.push(...read)
        i = resume
        pending = []
      }
      continue
    }
    cur.push(c)
    started = true
    i++
  }
  flush()
  if (pending.length > 0) bodiesRead.push(...bodies('', 0, pending)[0])
  const ordered = [...bodiesRead].sort((a, b) => b.index - a.index)
  for (const body of ordered) {
    out.splice(body.index, 0, heredoc(body.text))
    if (!body.quoted) subs.push(...subsIn(body.text))
  }
  return [out, subs]
}
