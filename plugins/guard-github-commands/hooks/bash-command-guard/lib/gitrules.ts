import { basename, gitRuns, splitRaw } from '../../bash-command-common/shell'
import { targetPlan } from '../../bash-command-common/target'
import { compile, type Policy } from '../../bash-command-common/policy'
import type { Check } from '../../bash-command-common/types'

const CREATE_OPTS = new Set(['-b', '-B', '-c', '-C'])
const BRANCH_NON_CREATE = new Set(['-l', '--list', '-d', '-D', '--delete', '-m', '-M', '--move', '-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '--show-current', '--merged', '--no-merged', '--contains', '--no-contains', '--points-at', '--sort', '--format', '--edit-description', '--set-upstream-to', '-u', '--unset-upstream', '--copy', '-c', '-C'])

export function branchNameProblem(name: string, rule: NonNullable<Policy['branch']>) {
  const release = compile(rule.release_pattern)
  if (release?.test(name)) {
    return undefined
  }
  const prefix = (rule.deny_prefixes ?? []).find(denied => name.startsWith(denied))
  if (prefix) {
    return `'${name}' starts with '${prefix}', which this domain's branch rules refuse.`
  }
  const pattern = compile(rule.pattern)
  if (pattern && !pattern.test(name)) {
    return `'${name}' does not match this domain's branch naming rule: ${rule.pattern}`
  }
  return undefined
}

function optionValue(args: string[], options: Set<string>) {
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (options.has(token)) {
      return args[index + 1]
    }
    for (const option of options) {
      if (option.length === 2 && token.startsWith(option) && token.length > 2) {
        return token.slice(2)
      }
    }
  }
  return undefined
}

function candidateNames(sub: string, args: string[]) {
  if (sub === 'checkout' || sub === 'switch') {
    const name = optionValue(args, CREATE_OPTS)
    return name ? [name] : []
  }
  if (sub === 'branch') {
    if (args.some(arg => BRANCH_NON_CREATE.has(arg))) {
      return []
    }
    return args.filter(arg => !arg.startsWith('-')).slice(0, 1)
  }
  if (sub === 'worktree') {
    if (args[0] !== 'add') {
      return []
    }
    const name = optionValue(args.slice(1), new Set(['-b', '-B']))
    return name ? [name] : []
  }
  return []
}

function forcedWithoutStartPoint(sub: string, args: string[]) {
  if (sub !== 'branch' || !args.some(arg => arg === '-f' || arg === '--force')) {
    return false
  }
  if (args.some(arg => BRANCH_NON_CREATE.has(arg))) {
    return false
  }
  const positional = args.filter(arg => !arg.startsWith('-'))
  return positional.length < 2 || positional[1] === ''
}

export const branchGuard: Check = async ctx => {
  const { command, raw } = ctx
  if (!command.includes('git') || !['checkout', 'switch', 'branch', 'worktree'].some(word => command.includes(word)) || !raw) {
    return undefined
  }
  const rule = (await ctx.policy()).branch
  for (const { sub, args } of gitRuns(raw)) {
    if (forcedWithoutStartPoint(sub, args)) {
      return { deny: '`git branch -f <name>` with no start point resets the branch to HEAD, usually main, and a variable that expanded to nothing looks exactly like this. Give the commit explicitly, and check it is not empty first.' }
    }
    for (const name of rule ? candidateNames(sub, args) : []) {
      const found = branchNameProblem(name, rule!)
      if (found) {
        return { deny: found }
      }
    }
  }
  return undefined
}

export const targetGuard: Check = ctx => {
  const plan = targetPlan(ctx)
  return plan && 'deny' in plan ? { deny: plan.deny } : undefined
}

const IDENTITY_RUN = /\bgit\b[^;&|\n`]*?\bconfig\b([^;&|\n`]*)/g
const IDENTITY_SAFE = new Set(['--global', '--system', '--get', '--get-all', '--get-regexp', '--list', '-l', '--unset', '--unset-all', '--file', '-f', '--blob'])
const IDENTITY_KEY = /^user\.(name|email)$/i

function writesIdentity(args: string) {
  const words = (splitRaw(args) ?? args.split(/\s+/).filter(Boolean)).map(w => w.replace(/^["'()]+|["'()]+$/g, ''))
  if (words.some(w => IDENTITY_SAFE.has(w) || w.startsWith('--file=') || w.startsWith('--blob='))) {
    return false
  }
  const at = words.findIndex(w => IDENTITY_KEY.test(w))
  return at >= 0 && words.slice(at + 1).some(w => w && !w.startsWith('-'))
}

export const identityGuard: Check = ctx => {
  const text = ctx.command
  if (!text.includes('config') || !text.includes('user.')) {
    return undefined
  }
  if (ctx.env.CLAUDE_ALLOW_REPO_GIT_IDENTITY === '1' || text.includes('CLAUDE_ALLOW_REPO_GIT_IDENTITY=1')) {
    return undefined
  }
  const hit = [...text.matchAll(IDENTITY_RUN)].some(match => writesIdentity(match[1]))
  return hit ? { deny: 'Repo git identity is blocked; use git -c user.name=t -c user.email=t@t commit, or GIT_AUTHOR_*/GIT_COMMITTER_* env. CLAUDE_ALLOW_REPO_GIT_IDENTITY=1 overrides.' } : undefined
}

export { basename }
