import { basename, isAssignment, splitWords, stripHeredocs } from '../../bash-command-common/shell'
import { globPlan } from '../../bash-command-common/glob'
import type { Check, Ctx } from '../../bash-command-common/types'

export const globQuoteGuard: Check = ctx => {
  const plan = globPlan(ctx.command)
  return plan && 'deny' in plan ? { deny: plan.deny } : undefined
}

const CHAIN = new Set(['&&', '||'])
const SEPARATORS = new Set(['&&', '||', ';', '&'])
const CHECKERS = /^(eslint|tsc|stylelint|prettier|betterer|vitest|jest|pytest|rspec|knip|oxlint)$/
const RUNNERS = new Set(['bun', 'bunx', 'npx', 'npm', 'yarn', 'pnpm', 'deno', 'cargo', 'go', 'python3', 'python'])
const RUNNER_WORDS = /^(test|lint|eslint|stylelint|tsc|check(:\w+)?|betterer|vitest|jest|pytest)$/

function isChecker(words: string[]) {
  const rest = words.filter(w => !isAssignment(w))
  if (rest.length === 0) {
    return undefined
  }
  const first = basename(rest[0])
  if (CHECKERS.test(first)) {
    return first
  }
  if (RUNNERS.has(first)) {
    for (const word of rest.slice(1, 4)) {
      const name = basename(word)
      if (CHECKERS.test(name) || RUNNER_WORDS.test(name)) {
        return `${first} ${name}`
      }
    }
  }
  return undefined
}

function maskedChecker(ctx: Ctx) {
  const { command, words } = ctx
  if (command.includes('pipefail') || command.includes('PIPESTATUS') || !words) {
    return undefined
  }
  const segments: string[][] = []
  const operators: (string | null)[] = []
  let current: string[] = []
  for (const token of words) {
    if (SEPARATORS.has(token) || token === '|') {
      segments.push(current)
      operators.push(token)
      current = []
    } else {
      current.push(token)
    }
  }
  segments.push(current)
  operators.push(null)
  for (let index = 0; index < segments.length; index += 1) {
    const checker = isChecker(segments[index])
    if (!checker || operators[index] !== '|') {
      continue
    }
    let end = index
    while (operators[end] === '|') {
      end += 1
    }
    const after = operators[end]
    const later = segments.slice(end + 1).map(s => s.join(' ')).join(' ')
    if ((after && CHAIN.has(after)) || later.includes('$?')) {
      const last = segments[end][0] ? basename(segments[end][0]) : 'the last command'
      return { checker, last }
    }
  }
  return undefined
}

export const checkStatusGuard: Check = ctx => {
  const found = maskedChecker(ctx)
  return found ? { deny: `\`${found.checker}\` is piped into \`${found.last}\`, so the status read after it is \`${found.last}\`'s. Add \`set -o pipefail;\` first, or write the output to a file and read \`$?\` straight after.` } : undefined
}

const CEILING_MS = 120000
const TEST_RUNNERS = new Set(['jest', 'vitest', 'mocha', 'pytest', 'rspec', 'cypress', 'playwright', 'ava', 'tap'])
const TEST_SUBCOMMAND = new Set(['bun', 'npm', 'pnpm', 'yarn', 'deno', 'cargo', 'go', 'npx', 'bunx', 'mix', 'rails', 'bundle'])
const WATCH = /(?:^|\s)--?watch(?:All)?\b/
const COMMAND_STARTS = new Set(['&&', '||', 'then', 'else', 'do', '|', ';'])
const startsCommand = (previous: string | undefined) => previous === undefined || COMMAND_STARTS.has(previous) || /[;&|({]$/.test(previous)

function runsTests(tokens: string[]) {
  let previous: string | undefined
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const word = token.split('/').pop() ?? token
    const afterAssignment = previous !== undefined && previous.includes('=') && /^[A-Za-z_][A-Za-z0-9_]*$/.test(previous.split('=')[0])
    if (startsCommand(previous) || afterAssignment) {
      if (TEST_RUNNERS.has(word)) {
        return true
      }
      if (TEST_SUBCOMMAND.has(word)) {
        const following = tokens.slice(index + 1, index + 4)
        const [first, second] = following
        if (first !== undefined && (first === 'test' || TEST_RUNNERS.has(first) || (first === 'run' && second !== undefined && second.startsWith('test')) || (first === 'exec' && second !== undefined && TEST_RUNNERS.has(second)))) {
          return true
        }
      }
    }
    previous = token
  }
  return false
}

export const testRunGuard: Check = ctx => {
  if (!ctx.words || !runsTests(ctx.words) || ctx.runInBackground) {
    return undefined
  }
  if (WATCH.test(ctx.command)) {
    return { deny: 'A watch mode never exits, so it holds the session: run the suite once, or run it in the background.' }
  }
  if (ctx.timeout > CEILING_MS) {
    const minutes = Number((ctx.timeout / 60000).toPrecision(12))
    return { deny: `A foreground test run keeps the two-minute ceiling, and this one asks for ${minutes}. Run it in the background (run_in_background) and carry on, or narrow the run to the test that matters.` }
  }
  return undefined
}

const DRIVERS = ['osascript', 'cliclick', 'System Events']
const INJECTION = /\b(keystroke|key\s+code|key\s+down|key\s+up)\b|(?<![\w-])(kd|ku|kp|kc):/i

export const keystrokeGuard: Check = ctx => {
  if (!DRIVERS.some(driver => ctx.command.includes(driver))) {
    return undefined
  }
  const body = stripHeredocs(ctx.command)
  if (!DRIVERS.some(driver => body.includes(driver))) {
    return undefined
  }
  const found = INJECTION.exec(body)
  return found ? { note: `Synthetic input (${found[0].trim()}) goes to whatever app is frontmost. Nothing was blocked. Check that the author is not typing, or use a script that targets one app.` } : undefined
}

const COMMENTS = /pulls\/[^/\s]+\/comments\b/
const AUTHOR_FILTER = /\.(?:user|author)\.login\s*==|select\([^)]*\blogin\b/

export const prThreadGuard: Check = ctx =>
  COMMENTS.test(ctx.command) && AUTHOR_FILTER.test(ctx.command)
    ? { note: "This fetch keeps one author's review comments and drops the comments they reply to, so a reply can read as the opposite of what it says. Before quoting or relying on any reply, fetch its whole thread: the parent comment (`in_reply_to_id`) and every reply on it." }
    : undefined

const SLOPCHECK_TRUNCATED = /slopcheck(?:\.py)?\b[^|;&\n]*\|\s*(?:head|tail|grep|sed|cut|awk)\b/

export const slopcheckTruncationGuard: Check = ctx =>
  SLOPCHECK_TRUNCATED.test(ctx.command)
    ? { note: "A slopcheck run cut short by head, tail or grep can hide its hits, and a clean-looking top line has been reported as a pass. Read the whole output, or the first line, which now says how many CONFIRMED hits there are." }
    : undefined
