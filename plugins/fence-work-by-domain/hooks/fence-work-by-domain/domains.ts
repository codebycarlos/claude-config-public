// Finds the domains that installed plugins declare and picks the one a session belongs to.
//
// A declaration is a `domain.json` at the root of an enabled plugin; guard.ts lists its fields.
// `discover` reads them through the engine, `pick` chooses the session's domain from the start
// folder and makes every other declaration that domain's fence. Neither reads anything but those
// files, and both report a problem instead of guessing, so the caller can warn that it cannot tell.

import { dataProblem, load, matchLength, otherOf, ownsStart } from './guard'
import type { Domain, Io, Other } from './guard'

type Engine = any

export type Declaration = { plugin: string; name: string; precedence: number; data: Record<string, unknown>; shared?: boolean }

const SHARED_KEYS = ['neutral_servers', 'neutral_folders', 'neutral_repos', 'neutral_starts']
const OWNING_KEYS = ['folders', 'scratch', 'repos', 'servers', 'terms', 'plugins', 'policy', 'guide', 'forbidden_commands']

/** `problems` lists the declarations left out because they cannot be used; `failure` means the declarations cannot be found at all. */
export type Found = { declarations: Declaration[]; problems: string[]; failure?: string }

export type Chosen = { domain: Domain; name: string; declaration?: Declaration; notice?: string } | { problem: string }

/** Stands for the domain's name when the session started in a folder no domain owns. */
export const UNOWNED = 'no declared domain'

/** Why a shared declaration cannot be trusted, or undefined: it may add neutral entries and nothing that owns or fences. */
export function sharedProblem(data: Record<string, unknown>): string | undefined {
  for (const key of OWNING_KEYS) {
    const value = data[key]
    if (Array.isArray(value) ? value.length > 0 : value !== undefined) return `a shared declaration may only list neutral entries, and it lists ${key}`
  }
  if (data.deny_unowned_start !== undefined) return 'a shared declaration may only list neutral entries, and it sets deny_unowned_start'
  return undefined
}

export function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

/** Every enabled plugin's `domain.json`. A file that is there and cannot be used is a problem. */
export async function discover($: Engine): Promise<Found> {
  const problems: string[] = []
  const declarations: Declaration[] = []
  const home = (await $.env.get('HOME')) ?? ''
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
  let plugins: Record<string, unknown> | undefined
  let enabled: Record<string, unknown>
  try {
    plugins = asObject(asObject(JSON.parse(String(await $.fs.read(`${config}/plugins/installed_plugins.json`))))?.plugins)
    enabled = asObject(await $.settings.read({ key: 'enabledPlugins' })) ?? {}
  } catch (error) {
    return { declarations, problems, failure: `the installed plugins cannot be read: ${String(error)}` }
  }
  if (!plugins) return { declarations, problems, failure: 'the installed plugins list has no plugins object' }
  for (const [key, entries] of Object.entries(plugins)) {
    if (enabled[key] !== true) continue
    const root = asObject(Array.isArray(entries) ? entries[0] : undefined)?.installPath
    if (typeof root !== 'string') continue
    const path = `${root}/domain.json`
    if (!(await $.fs.stat(path).catch(() => undefined))) continue
    let data: Record<string, unknown> | undefined
    try {
      data = asObject(JSON.parse(String(await $.fs.read(path))))
    } catch (error) {
      problems.push(`${key}: domain.json cannot be read: ${String(error)}`)
      continue
    }
    const shared = data?.shared === true
    const problem = shared && data ? sharedProblem(data) : dataProblem(data)
    if (problem || !data) {
      problems.push(`${key}: domain.json cannot be used: ${problem}`)
      continue
    }
    const plugin = key.split('@')[0]!
    declarations.push({
      plugin,
      name: typeof data.name === 'string' && data.name !== '' ? data.name : plugin,
      precedence: Number.isInteger(data.precedence) ? (data.precedence as number) : 0,
      data,
      ...(shared ? { shared: true } : {}),
    })
  }
  return { declarations, problems }
}

function strings(data: Record<string, unknown>, key: string): string[] {
  return (Array.isArray(data[key]) ? (data[key] as unknown[]) : []).filter((v): v is string => typeof v === 'string')
}

/** The domain a session started in `start` belongs to, with every other declaration as its fence. */
export async function pick(io: Io, all: Declaration[], start: string): Promise<Chosen> {
  const shared = all.filter(d => d.shared)
  const declarations = all.filter(d => !d.shared)
  for (const d of shared) {
    const problem = sharedProblem(d.data)
    if (problem) return { problem: `${d.plugin}: ${problem}` }
  }
  for (const d of declarations) {
    const problem = dataProblem(d.data)
    if (problem) return { problem: `${d.plugin}: ${problem}` }
  }
  const withShared = (data: Record<string, unknown>): Record<string, unknown> => {
    const merged = { ...data }
    for (const key of SHARED_KEYS) merged[key] = [...strings(data, key), ...shared.flatMap(d => strings(d.data, key))]
    return merged
  }
  const owners: Declaration[] = []
  for (const d of declarations) if (await ownsStart(await load(io, d.data), io, start)) owners.push(d)
  if (owners.length === 0) {
    const data = {
      folders: [],
      neutral_starts: shared.flatMap(d => strings(d.data, 'neutral_starts')),
      deny_unowned_start: declarations.some(d => d.data.deny_unowned_start === true),
    }
    return { domain: await load(io, data), name: UNOWNED }
  }
  owners.sort((a, b) => b.precedence - a.precedence)
  const tied = owners.filter(d => d.precedence === owners[0]!.precedence)
  let first = tied[0]!
  let notice: string | undefined
  if (tied.length > 1) {
    let longest = -1
    for (const d of tied) {
      const length = await matchLength(await load(io, d.data), io, start)
      if (length > longest) {
        longest = length
        first = d
      }
    }
    notice = `${tied.map(d => d.name).join(' and ')} own the start folder at the same precedence, so ${first.name} applies, by its longest matching folder and then declaration order`
  }
  const others: Other[] = []
  for (const d of declarations) if (d !== first) others.push(await otherOf(io, d.name, d.data))
  return { domain: await load(io, withShared(first.data), others), name: first.name, declaration: first, ...(notice ? { notice } : {}) }
}
