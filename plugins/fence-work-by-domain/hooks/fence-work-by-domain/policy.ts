import { asObject, discover, pick } from './domains'
import { ioFor } from './mod'

type Engine = any

export type StylePattern = { pattern: string; label: string; message: string }

export type Policy = {
  branch?: { pattern?: string; release_pattern?: string; deny_prefixes?: string[] }
  commit?: { ticket_keys?: 'deny' | 'allow'; deny_trailers?: string[]; style_patterns?: StylePattern[]; require_critic_stamp?: true }
  merge?: { deny_gh_merge?: boolean; reason?: string }
  push?: { lint_command?: string; lint_files_glob?: string }
  workflow?: { required_skill?: { plugin: string; skill: string } }
  checker_tool?: string
}

const TICKET_KEY_MODES = ['deny', 'allow']

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value || undefined : undefined
}

function texts(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const kept = value.map(text).filter((v): v is string => v !== undefined)
  return kept.length > 0 ? kept : undefined
}

function keep<T extends Record<string, unknown>>(entries: T): T | undefined {
  const defined = Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined))
  return Object.keys(defined).length > 0 ? (defined as T) : undefined
}

function stylePatterns(value: unknown): StylePattern[] | undefined {
  if (!Array.isArray(value)) return undefined
  const kept: StylePattern[] = []
  for (const item of value) {
    const entry = asObject(item)
    const pattern = text(entry?.pattern)
    const label = text(entry?.label)
    const message = text(entry?.message)
    const complete = [pattern, label, message].every(v => v !== undefined)
    if (complete) kept.push({ pattern: pattern!, label: label!, message: message! })
  }
  return kept.length > 0 ? kept : undefined
}

export function policyOf(data: Record<string, unknown>): Policy {
  const raw = asObject(data.policy)
  if (!raw) return {}
  const branch = asObject(raw.branch)
  const commit = asObject(raw.commit)
  const merge = asObject(raw.merge)
  const push = asObject(raw.push)
  const skill = asObject(asObject(raw.workflow)?.required_skill)
  const plugin = text(skill?.plugin)
  const name = text(skill?.skill)
  const named = [plugin, name].every(v => v !== undefined)
  const ticketKeys = TICKET_KEY_MODES.includes(String(commit?.ticket_keys)) ? (commit!.ticket_keys as 'deny' | 'allow') : undefined
  const policy: Policy = {}
  const set = <K extends keyof Policy>(key: K, value: Policy[K] | undefined) => {
    if (value !== undefined) policy[key] = value
  }
  set('branch', keep({ pattern: text(branch?.pattern), release_pattern: text(branch?.release_pattern), deny_prefixes: texts(branch?.deny_prefixes) }))
  set('commit', keep({ ticket_keys: ticketKeys, deny_trailers: texts(commit?.deny_trailers), style_patterns: stylePatterns(commit?.style_patterns), require_critic_stamp: commit?.require_critic_stamp === true ? true : undefined }))
  set('merge', keep({ deny_gh_merge: merge?.deny_gh_merge === true ? true : undefined, reason: text(merge?.reason) }))
  set('push', keep({ lint_command: text(push?.lint_command), lint_files_glob: text(push?.lint_files_glob) }))
  set('workflow', named ? { required_skill: { plugin: plugin!, skill: name! } } : undefined)
  set('checker_tool', text(raw.checker_tool))
  return policy
}

export async function readPolicy($: Engine): Promise<Policy> {
  const cwd: string = await $.session.cwd()
  const start: string = (await $.env.get('CLAUDE_PROJECT_DIR')) || (await $.session.root()) || cwd
  const found = await discover($)
  if (found.failure) return {}
  const chosen = await pick(await ioFor($, cwd, false), found.declarations, start)
  if ('problem' in chosen) return {}
  return chosen.declaration ? policyOf(chosen.declaration.data) : {}
}

export type Ownership = { declared: boolean; owned: boolean }

function lists(data: Record<string, unknown>, key: string): boolean {
  return Array.isArray(data.plugins) && data.plugins.includes(key)
}

/** Whether any domain lists the plugin (`name@marketplace`), and whether the domain owning the session's start folder does. */
export async function readOwnership($: Engine, key: string): Promise<Ownership> {
  const cwd: string = await $.session.cwd()
  const start: string = (await $.env.get('CLAUDE_PROJECT_DIR')) || (await $.session.root()) || cwd
  const found = await discover($)
  if (found.failure) return { declared: false, owned: false }
  const declared = found.declarations.some(d => !d.shared && lists(d.data, key))
  if (!declared) return { declared: false, owned: false }
  const chosen = await pick(await ioFor($, cwd, false), found.declarations, start)
  const owned = !('problem' in chosen) && chosen.declaration !== undefined && lists(chosen.declaration.data, key)
  return { declared: true, owned }
}
