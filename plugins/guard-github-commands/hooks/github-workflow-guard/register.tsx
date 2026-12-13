import type { Register } from 'claude-code'
import { loadPolicy } from '../bash-command-common/policy'
import { splitWords } from '../bash-command-common/shell'

type Verdict = { deny: string } | { note: string } | undefined
type Kind = 'read' | 'write'

const OPERATORS = new Set(['|', '||', '&&', ';', '&', '(', ')', '{', '}', '|&'])
const READ_VERBS = new Set(['view', 'list', 'diff', 'status', 'checks', 'watch', 'search', 'browse'])
const NON_WRITE_GROUPS = new Set(['auth', 'search', 'help'])
const WRITE_FLAGS = new Set(['-f', '-F', '--field', '--raw-field', '--input'])
const METHOD = /^(?:-X|--method)=?(\w*)$/

const writeReason = (skill: string) => `This command writes to GitHub, and the ${skill} skill is not loaded. Invoke it with the Skill tool, then run this command again.`
const nudge = (skill: string) => `The ${skill} skill is not loaded. Invoke it before any push, pull request change, review or reply.`
const endsWithSkill = (skill: string) => new RegExp(`(^|:)${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)

const nudged = new Set<string>()
const loadedSessions = new Set<string>()

function segments(command: string) {
  const tokens = splitWords(command)
  if (!tokens) {
    return []
  }
  const found: string[][] = []
  let current: string[] = []
  for (const token of tokens) {
    if (OPERATORS.has(token)) {
      if (current.length) {
        found.push(current)
      }
      current = []
    } else {
      current.push(token)
    }
  }
  if (current.length) {
    found.push(current)
  }
  return found
}

export function isWrite(args: string[]) {
  if (args.length === 0) {
    return false
  }
  if (args[0] !== 'api') {
    if (NON_WRITE_GROUPS.has(args[0])) {
      return false
    }
    return args.length > 1 ? !READ_VERBS.has(args[1]) : false
  }
  if (args[1] === 'graphql') {
    return args.join(' ').includes('mutation')
  }
  for (let index = 0; index < args.length; index += 1) {
    const method = METHOD.exec(args[index])
    if (method) {
      return (method[1] || args[index + 1] || '').toUpperCase() !== 'GET'
    }
  }
  return args.some(arg => WRITE_FLAGS.has(arg))
}

export function githubCalls(command: string): Kind[] {
  const kinds: Kind[] = []
  for (const segment of segments(command)) {
    let words = segment
    while (words.length > 0) {
      const isAssignment = words[0].includes('=') ? !words[0].startsWith('-') : false
      if (!isAssignment) {
        break
      }
      words = words.slice(1)
    }
    if (words.length === 0) {
      continue
    }
    if (words[0] === 'git') {
      if (words.slice(1).includes('push')) {
        kinds.push('write')
      }
    } else if (words[0] === 'gh') {
      kinds.push(isWrite(words.slice(1)) ? 'write' : 'read')
    }
  }
  return kinds
}

async function skillEnabled($: any, cwd: string, plugin: string) {
  const home = (((await $.env.get('HOME')) as string | undefined) ?? '').replace(/\/+$/, '')
  let here = cwd
  while (here !== home) {
    for (const name of ['settings.local.json', 'settings.json']) {
      const text = await $.fs.read(`${here}/.claude/${name}`, { as: 'text' }).catch(() => undefined)
      if (typeof text !== 'string') {
        continue
      }
      let plugins: Record<string, unknown> = {}
      try {
        plugins = JSON.parse(text).enabledPlugins ?? {}
      } catch {
        continue
      }
      if (plugins[plugin] === true) {
        return true
      }
    }
    const parent = here.replace(/\/[^/]*$/, '')
    if (parent === here) {
      return false
    }
    here = parent
  }
  return false
}

async function skillLoaded($: any, session: string, skill: string) {
  const named = endsWithSkill(skill)
  if (loadedSessions.has(session)) {
    return true
  }
  const messages = await $.session.messages()
  if (!Array.isArray(messages)) {
    return true
  }
  for (const message of messages) {
    for (const use of message.toolUses ?? []) {
      if (use.tool === 'Skill') {
        if (named.test(String(use.input?.skill ?? ''))) {
          loadedSessions.add(session)
          return true
        }
      }
    }
  }
  return false
}

export async function decide($: any, command: string): Promise<Verdict> {
  const kinds = new Set(githubCalls(command))
  if (kinds.size === 0) {
    return undefined
  }
  const required = (await loadPolicy(input => $.tool.call(input))).workflow?.required_skill
  if (!required) {
    return undefined
  }
  const cwd = (await $.session.cwd()) as string
  if (!(await skillEnabled($, cwd, required.plugin))) {
    return undefined
  }
  const session = String(await $.session.id())
  if (await skillLoaded($, session, required.skill)) {
    return undefined
  }
  if (kinds.has('write')) {
    return { deny: writeReason(required.skill) }
  }
  if (nudged.has(session)) {
    return undefined
  }
  nudged.add(session)
  return { note: nudge(required.skill) }
}

export const register: Register = on => {
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const verdict = await decide($, e.command).catch(error => ({
      deny: `github-workflow-guard failed (${error instanceof Error ? error.message : String(error)}), so this command is held back. Run it again; if it keeps failing, hand the author the command.`,
    }))
    if (!verdict) {
      return next(e)
    }
    if ('deny' in verdict) {
      return { deny: verdict.deny }
    }
    const result = await next(e)
    if (result.deny !== undefined) {
      return result
    }
    return { ...result, context: [...(result.context ?? []), verdict.note] }
  })
}
