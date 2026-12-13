export type Kind = 'skills' | 'agents'
export type Scope = 'plugin' | 'project' | 'local'

export type Entry = { name: string; kind: 'file' | 'dir' | 'other'; isLink?: boolean }

export type Io = {
  list(path: string): Promise<Entry[]>
  read(path: string): Promise<string>
  tracked(path: string): Promise<boolean>
}

export type Source = { scope: 'plugin' | 'project'; root: string }

export const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

export const SCOPES: readonly Scope[] = ['plugin', 'project', 'local']

export function split(raw: string): { plugin: string | null; name: string } {
  const text = (raw ?? '').trim().replace(/^\/+/, '')
  const at = text.indexOf(':')
  return at < 0 ? { plugin: null, name: text } : { plugin: text.slice(0, at), name: text.slice(at + 1) }
}

async function entries(io: Io, path: string): Promise<Entry[]> {
  try {
    return await io.list(path)
  } catch {
    return []
  }
}

function sourceFor(sources: readonly Source[], scope: Scope): Source[] {
  const want = scope === 'local' ? 'project' : scope
  return sources.filter(s => s.scope === want)
}

/** Path of one scope's file for a skill or agent, matched case-exactly against a listing, or null. */
async function fileFor(io: Io, source: Source, scope: Scope, plugin: string, kind: Kind, name: string): Promise<string | null> {
  const top = await entries(io, source.root)
  const holder = top.find(e => e.name === plugin && e.kind === 'dir' && !e.isLink)
  if (!holder) return null
  const kindDir = `${source.root}/${plugin}/${kind}`
  const kindEntries = await entries(io, kindDir)
  const local = scope === 'local'
  if (kind === 'skills') {
    const folder = kindEntries.find(e => e.name === name && e.kind === 'dir' && !e.isLink)
    if (!folder) return null
    const file = local ? 'SKILL.local.md' : 'SKILL.md'
    const found = (await entries(io, `${kindDir}/${name}`)).find(e => e.name === file && e.kind === 'file' && !e.isLink)
    return found ? `${kindDir}/${name}/${file}` : null
  }
  const file = local ? `${name}.local.md` : `${name}.md`
  const found = kindEntries.find(e => e.name === file && e.kind === 'file' && !e.isLink)
  return found ? `${kindDir}/${file}` : null
}

export async function holders(io: Io, sources: readonly Source[], kind: Kind, name: string): Promise<Set<string>> {
  const found = new Set<string>()
  for (const source of sources) {
    for (const top of await entries(io, source.root)) {
      if (top.kind !== 'dir' || top.isLink) continue
      for (const scope of SCOPES) {
        if (!sourceFor([source], scope).length) continue
        if (await fileFor(io, source, scope, top.name, kind, name)) found.add(top.name)
      }
    }
  }
  return found
}

/** The plugin an addition belongs to, or null when nothing or more than one plugin matches. */
export async function resolve(io: Io, sources: readonly Source[], kind: Kind, plugin: string | null, name: string): Promise<string | null> {
  if (!NAME.test(name ?? '') || (plugin && !NAME.test(plugin))) return null
  const found = await holders(io, sources, kind, name)
  if (plugin) return found.has(plugin) ? plugin : null
  return found.size === 1 ? ([...found][0] ?? null) : null
}

function labelFor(scope: Scope, plugin: string, kind: Kind, name: string, path: string, committed: boolean): string {
  const word = kind === 'skills' ? 'skill' : 'agent'
  if (scope === 'project' || (scope === 'local' && committed)) {
    return (
      `This repository's additions to the \`${plugin}:${name}\` ${word}, from \`${path}\`, committed to the repo: ` +
      "follow them together with the shared instructions, as you would the repo's CLAUDE.md."
    )
  }
  return (
    `The user's own additions to the \`${plugin}:${name}\` ${word} (${scope} scope, from \`${path}\`). ` +
    'The user wrote these on purpose: follow them together with the shared instructions.'
  )
}

/** The labelled text of every scope's file for plugin:name, in scope order, or null. A file that cannot be read throws. */
export async function build(io: Io, sources: readonly Source[], kind: Kind, plugin: string, name: string): Promise<string | null> {
  const parts: string[] = []
  for (const scope of SCOPES) {
    for (const source of sourceFor(sources, scope)) {
      const path = await fileFor(io, source, scope, plugin, kind, name)
      if (!path) continue
      const text = (await io.read(path)).trim()
      if (!text) continue
      const committed = scope === 'local' ? await io.tracked(path) : false
      parts.push(`${labelFor(scope, plugin, kind, name, path, committed)}\n\n${text}`)
    }
  }
  return parts.length ? parts.join('\n\n') : null
}

export async function lookup(io: Io, sources: readonly Source[], kind: Kind, raw: string, owner?: string | null): Promise<{ plugin: string; name: string } | null> {
  const { plugin, name } = split(raw)
  const found = await resolve(io, sources, kind, plugin ?? owner ?? null, name)
  return found ? { plugin: found, name } : null
}
