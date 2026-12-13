import { asObject } from './domains'
import type { Declaration } from './domains'
import { load, ownsStart } from './guard'
import type { Io } from './guard'

export type Forbidden = { pattern: string; reason: string }

const told = new Set<string>()

function filled(value: unknown): value is string {
  const isText = typeof value === 'string'
  return isText ? value !== '' : false
}

export function guideOf(data: Record<string, unknown>): string | undefined {
  return filled(data.guide) ? data.guide : undefined
}

export function forbiddenOf(data: Record<string, unknown>): Forbidden[] {
  if (!Array.isArray(data.forbidden_commands)) return []
  const kept: Forbidden[] = []
  for (const item of data.forbidden_commands) {
    const entry = asObject(item)
    const pattern = entry?.pattern
    const reason = entry?.reason
    const complete = filled(pattern) ? filled(reason) : false
    if (complete) kept.push({ pattern: pattern as string, reason: reason as string })
  }
  return kept
}

function matches(pattern: string, command: string): boolean {
  try {
    return new RegExp(pattern).test(command)
  } catch {
    return false
  }
}

function targets(input: Record<string, unknown>, cwd: string): string[] {
  const paths = [cwd]
  for (const key of ['file_path', 'notebook_path']) {
    const path = input[key]
    if (typeof path === 'string') paths.push(path)
  }
  return paths
}

async function inside(io: Io, data: Record<string, unknown>, paths: string[]): Promise<boolean> {
  const domain = await load(io, data)
  for (const path of paths) if (await ownsStart(domain, io, path)) return true
  return false
}

export async function hints(io: Io, declarations: Declaration[], tool: string, input: Record<string, unknown>, cwd: string, start: string): Promise<string[]> {
  const notes: string[] = []
  const command = tool === 'Bash' ? String(input.command ?? '') : ''
  for (const d of declarations) {
    if (d.shared) continue
    const guide = guideOf(d.data)
    const forbidden = forbiddenOf(d.data)
    const declares = guide !== undefined ? true : forbidden.length > 0
    if (!declares) continue
    const started = await inside(io, d.data, [start])
    const reached = started ? true : await inside(io, d.data, targets(input, cwd))
    const pointer = guide !== undefined ? reached && !started && !told.has(d.name) : false
    if (pointer) {
      told.add(d.name)
      const path = guide!.startsWith('~') ? io.home + guide!.slice(1) : guide
      notes.push(`Domain guide: this call works in the ${d.name} domain, and this session did not start there. Its ways of working are in ${path}: read it before you go on.`)
    }
    const checkable = reached ? command !== '' : false
    if (!checkable) continue
    for (const f of forbidden) {
      if (matches(f.pattern, command)) notes.push(`Domain guard: the ${d.name} domain forbids this command. ${f.reason} Nothing was blocked: undo it if it was not intended.`)
    }
  }
  return notes
}
