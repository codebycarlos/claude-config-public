export const WATCHED_GLOBS = [
  '*.md',
  'writing-samples/*.md',
  'hooks/*',
  'lib/*',
  'settings.json',
  'keybindings.json',
  'identity.json',
]
const SKIP_PREFIXES = ['daemons/', 'plugins/']
const CLI_MANAGED_KEYS = ['model', 'effortLevel', 'feedbackSurveyState']
// Hooks an app installs belong to that app, which rewrites them itself. The built-in list is
// empty: every marker comes from app-hook-markers.json in the private half (the same file the
// scripts read), so no product is named here.
export const APP_HOOK_MARKERS: string[] = []

/** The strings of a parsed app-hook-markers.json. */
export function appHookMarkers(fileText?: string): string[] {
  try {
    const extra = JSON.parse(fileText ?? '{}').markers
    return Array.isArray(extra) ? extra.filter((m: any) => typeof m === 'string' && m) : []
  } catch {
    return APP_HOOK_MARKERS
  }
}

/** The enabledPlugins keys an app owns, from "app_plugin_keys" in the same file. */
export function appPluginKeys(fileText?: string): string[] {
  try {
    const keys = JSON.parse(fileText ?? '{}').app_plugin_keys
    return Array.isArray(keys) ? keys.filter((k: any) => typeof k === 'string' && k) : []
  } catch {
    return []
  }
}

function withoutAppHooks(hooks: any, markers: string[]): any {
  const kept: any = {}
  for (const [event, groups] of Object.entries<any>(hooks ?? {})) {
    const out = groups
      .map((g: any) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !markers.some(x => (h.command ?? '').includes(x))) }))
      .filter((g: any) => g.hooks.length)
    if (out.length) kept[event] = out
  }
  return kept
}

/** Tracked paths the guard compares: README.md and the repo-only folders are out. */
export function watched(lsFiles: string): string[] {
  return lsFiles
    .split('\n')
    .filter(p => p && p.split('/').pop() !== 'README.md' && !SKIP_PREFIXES.some(x => p.startsWith(x)))
}

/** The watched files of every root as {root, rel}; a path two roots both track belongs to the first. */
export function trackedByRoot(lists: { root: string; files: string[] }[]): { root: string; rel: string }[] {
  const seen = new Set<string>()
  const out: { root: string; rel: string }[] = []
  for (const { root, files } of lists) {
    for (const rel of files) {
      if (seen.has(rel)) continue
      seen.add(rel)
      out.push({ root, rel })
    }
  }
  return out
}

function sorted(value: any): any {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])]))
  }
  return value
}

/** Text to compare: a literal home path folded to $HOME, and the keys the CLI owns dropped from settings.json. */
export function comparable(rel: string, raw: string | undefined, home: string, markers: string[] = APP_HOOK_MARKERS, pluginKeys: string[] = []): string | undefined {
  if (raw === undefined) return raw
  const folded = raw.split(home).join('$HOME')
  if (rel.split('/').pop() !== 'settings.json') return folded
  try {
    const data = JSON.parse(folded)
    for (const key of CLI_MANAGED_KEYS) delete data[key]
    data.hooks = withoutAppHooks(data.hooks, markers)
    if (data.enabledPlugins) data.enabledPlugins = Object.fromEntries(Object.entries(data.enabledPlugins).filter(([k]) => !pluginKeys.includes(k)))
    return JSON.stringify(sorted(data))
  } catch {
    return folded
  }
}

export type Sides = { repo?: string; live?: string; head?: string | null; repoMs?: number; liveMs?: number }

function newer(s: Sides): string {
  if (s.repoMs === undefined || s.liveMs === undefined) return ''
  if (s.repoMs > s.liveMs) return ' (the repo copy was touched more recently)'
  if (s.liveMs > s.repoMs) return ' (the deployed copy was touched more recently)'
  return ''
}

/** Describes the drift of one file, or undefined when the copies agree. */
export function classify(rel: string, s: Sides): string | undefined {
  if (s.repo === undefined) return undefined
  if (s.live === undefined) return `${rel}: in the repo, never deployed`
  if (s.repo === s.live) return undefined
  if (s.head === null || s.head === undefined) return `${rel}: the two copies differ${newer(s)}`
  const repoMoved = s.repo !== s.head
  const liveMoved = s.live !== s.head
  if (repoMoved && !liveMoved) return `${rel}: edited in the repo, neither committed nor deployed`
  if (liveMoved && !repoMoved) {
    return `${rel}: the deployed copy differs from what is committed, so it is either an edit made in place or a deploy that never happened${newer(s)}`
  }
  return `${rel}: both copies have been edited separately, so merge by hand${newer(s)}`
}

export function report(drift: string[], repo = '<the config repo>'): string | undefined {
  if (!drift.length) return undefined
  const shown = drift.slice(0, 6)
  const more = drift.length - shown.length
  let lines = shown.map(d => `  ${d}`).join('\n')
  if (more) lines += `\n  and ${more} more`
  return (
    'CONFIG OUT OF STEP: what Claude Code reads from ~/.claude does not match ' +
    `the config repo, so some rules may not be loaded.\n${lines}\n` +
    `  Deploy with: python3 ${repo}/plugins/maintain-agent-config/scripts/deploy-config.py`
  )
}

/** Repo roots of the directory marketplaces `settings.json` registers: a marketplace folder named `plugins` belongs to the repo above it. */
export function configRepoRoots(settingsText: string | undefined, home: string): string[] {
  if (!settingsText) return []
  let markets: unknown
  try {
    markets = (JSON.parse(settingsText) as { extraKnownMarketplaces?: unknown }).extraKnownMarketplaces
  } catch {
    return []
  }
  const roots: string[] = []
  for (const entry of Object.values((markets ?? {}) as Record<string, { source?: { source?: string; path?: string } }>)) {
    const raw = entry?.source?.source === 'directory' ? entry.source.path : undefined
    const path = raw?.replace(/^~(?=\/)/, home).replace(/\/+$/, '')
    if (path?.endsWith('/plugins')) roots.push(path.slice(0, -'/plugins'.length))
  }
  return roots
}
