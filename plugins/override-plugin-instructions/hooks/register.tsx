import type { Register } from 'claude-code'
import { build, lookup, type Entry, type Io, type Source } from './logic'

const FOLDER = 'overrides'

function ioOf($: any): Io {
  return {
    list: async path => (await $.fs.list(path)) as Entry[],
    read: async path => String(await $.fs.read(path)),
    tracked: async path => {
      const at = path.lastIndexOf('/')
      try {
        const done = await $.process.run(['git', 'ls-files', '--error-unmatch', '--', path.slice(at + 1)], { cwd: path.slice(0, at), timeoutMs: 5000 })
        return done.exitCode === 0
      } catch {
        return false
      }
    },
  }
}

type Installed = { key: string; enabled: boolean; path: string }

async function installedEntries($: any): Promise<Installed[]> {
  try {
    const home = (await $.env.get('HOME')) ?? ''
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
    const installed = JSON.parse(String(await $.fs.read(`${config}/plugins/installed_plugins.json`))).plugins ?? {}
    const enabled = (await $.settings.read({ key: 'enabledPlugins' })) ?? {}
    return Object.keys(installed)
      .sort()
      .map(key => ({ key, enabled: enabled[key] === true, path: installed[key]?.[0]?.installPath }))
      .filter((entry): entry is Installed => typeof entry.path === 'string' && entry.path !== '')
  } catch {
    return []
  }
}

const OWNS_TOOL = 'mcp__fence-work-by-domain__owns'

/** False only when a domain lists the plugin and the domain this session started in does not. A missing fence plugin or an unlisted plugin is open. */
async function inDomain($: any, key: string): Promise<boolean> {
  try {
    const answer = await $.tool.call({ tool: OWNS_TOOL, plugin: key })
    const text = typeof answer?.result === 'string' ? answer.result : JSON.stringify(answer?.result ?? {})
    const owns = JSON.parse(text)
    return !(owns.declared === true && owns.owned !== true)
  } catch {
    return true
  }
}

async function overrideRoots($: any, io: Io, enabled: boolean): Promise<{ key: string; root: string }[]> {
  const roots: { key: string; root: string }[] = []
  for (const entry of await installedEntries($)) {
    if (entry.enabled !== enabled) continue
    if (!(await inDomain($, entry.key))) continue
    const root = `${entry.path}/${FOLDER}`
    if ((await io.list(root).catch(() => [])).length) roots.push({ key: entry.key, root })
  }
  return roots
}

async function sourcesOf($: any, io: Io): Promise<Source[]> {
  const project = (await $.env.get('CLAUDE_PROJECT_DIR')) ?? (await $.session.cwd())
  const sources: Source[] = (await overrideRoots($, io, true)).map(({ root }) => ({ scope: 'plugin', root }))
  sources.push({ scope: 'project', root: `${project}/.claude/plugin-instructions` })
  return sources
}

/** Warns when a disabled plugin holds overrides for this target and no enabled plugin supplies any. */
async function disabledNote($: any, io: Io, kind: 'skills' | 'agents', raw: string, owner: string | null, supplied: boolean): Promise<string | null> {
  if (supplied) return null
  for (const { key, root } of await overrideRoots($, io, false)) {
    const found = await lookup(io, [{ scope: 'plugin', root }], kind, raw, owner)
    if (!found) continue
    const word = kind === 'skills' ? 'skill' : 'agent'
    const note = `override-plugin-instructions: ${key} holds overrides for the ${found.plugin}:${found.name} ${word}, but it is installed and disabled, so they were not added. Enable ${key} to apply them.`
    $.ui.toast(note)
    return note
  }
  return null
}

export const register: Register = on => {
  on('skill.prompt', async ($, e, next) => {
    const out = await next(e)
    const io = ioOf($)
    const sources = await sourcesOf($, io)
    const found = await lookup(io, sources, 'skills', e.skill, e.pluginName ?? null)
    const text = found ? await build(io, sources, 'skills', found.plugin, found.name) : null
    const note = await disabledNote($, io, 'skills', e.skill, e.pluginName ?? null, text !== null)
    const added = [text, note].filter(Boolean).join('\n\n')
    return added ? { ...out, text: `${out.text}\n\n${added}` } : out
  }).catch(($, e, next) => {
    $.ui.toast(`override-plugin-instructions: could not read the overrides for the ${e.skill} skill, so it ran without them.`)
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const io = ioOf($)
    const sources = await sourcesOf($, io)
    const found = await lookup(io, sources, 'agents', e.subagentType)
    const text = found ? await build(io, sources, 'agents', found.plugin, found.name) : null
    const note = await disabledNote($, io, 'agents', e.subagentType, null, text !== null)
    const added = [text, note].filter(Boolean).join('\n\n')
    return next(added ? { ...e, prompt: `${added}\n\n${e.prompt}` } : e)
  }).catch(($, e) => ({
    deny: `override-plugin-instructions could not read the overrides for the ${e.subagentType} agent, so it was not started.`,
  }))
}
