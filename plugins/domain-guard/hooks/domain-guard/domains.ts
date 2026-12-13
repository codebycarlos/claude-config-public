// Finds the domains that installed plugins declare and picks the one a session belongs to.
//
// A declaration is a `domain.json` at the root of an enabled plugin; guard.ts lists its fields.
// `discover` reads them through the engine, `pick` chooses the session's domain from the start
// folder and makes every other declaration that domain's fence. Neither reads anything but those
// files, and both report a problem instead of guessing, so the caller can refuse the call.

import { dataProblem, load, otherOf, ownsStart } from './guard'
import type { Domain, Io, Other } from './guard'

type Engine = any

export type Declaration = { plugin: string; name: string; precedence: number; data: Record<string, unknown> }

export type Found = { declarations: Declaration[]; problems: string[] }

export type Chosen = { domain: Domain; name: string } | { problem: string }

const UNOWNED = 'no declared domain'

function asObject(value: unknown): Record<string, unknown> | undefined {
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
    return { declarations, problems: [`the installed plugins cannot be read: ${String(error)}`] }
  }
  if (!plugins) return { declarations, problems: ['the installed plugins list has no plugins object'] }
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
    const problem = dataProblem(data)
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
    })
  }
  return { declarations, problems }
}

function strings(data: Record<string, unknown>, key: string): string[] {
  return (Array.isArray(data[key]) ? (data[key] as unknown[]) : []).filter((v): v is string => typeof v === 'string')
}

/** The domain a session started in `start` belongs to, with every other declaration as its fence. */
export async function pick(io: Io, declarations: Declaration[], start: string): Promise<Chosen> {
  if (declarations.length === 0) return { problem: 'no plugin declares a domain' }
  for (const d of declarations) {
    const problem = dataProblem(d.data)
    if (problem) return { problem: `${d.plugin}: ${problem}` }
  }
  const owners: Declaration[] = []
  for (const d of declarations) if (await ownsStart(await load(io, d.data), io, start)) owners.push(d)
  if (owners.length === 0) {
    const union = (key: string) => declarations.flatMap(d => strings(d.data, key))
    const data = {
      folders: [],
      scratch: union('scratch'),
      neutral_starts: union('neutral_starts'),
      deny_unowned_start: declarations.some(d => d.data.deny_unowned_start === true),
    }
    return { domain: await load(io, data), name: UNOWNED }
  }
  owners.sort((a, b) => b.precedence - a.precedence)
  const [first, second] = owners
  if (second && second.precedence === first!.precedence) {
    return { problem: `the start folder belongs to both ${first!.name} and ${second.name} at the same precedence` }
  }
  const others: Other[] = []
  for (const d of declarations) if (d !== first) others.push(await otherOf(io, d.name, d.data))
  return { domain: await load(io, first!.data, others), name: first!.name }
}
