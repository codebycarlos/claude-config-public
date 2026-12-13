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

async function installedPaths($: any): Promise<string[]> {
  try {
    const home = (await $.env.get('HOME')) ?? ''
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
    const installed = JSON.parse(String(await $.fs.read(`${config}/plugins/installed_plugins.json`))).plugins ?? {}
    const enabled = (await $.settings.read({ key: 'enabledPlugins' })) ?? {}
    return Object.keys(installed)
      .filter(key => enabled[key] === true)
      .sort()
      .map(key => installed[key]?.[0]?.installPath)
      .filter((path): path is string => typeof path === 'string' && path !== '')
  } catch {
    return []
  }
}

async function sourcesOf($: any, io: Io): Promise<Source[]> {
  const project = (await $.env.get('CLAUDE_PROJECT_DIR')) ?? (await $.session.cwd())
  const sources: Source[] = []
  for (const install of await installedPaths($)) {
    const root = `${install}/${FOLDER}`
    if ((await io.list(root).catch(() => [])).length) sources.push({ scope: 'plugin', root })
  }
  sources.push({ scope: 'project', root: `${project}/.claude/plugin-instructions` })
  return sources
}

export const register: Register = on => {
  on('skill.prompt', async ($, e, next) => {
    const out = await next(e)
    const io = ioOf($)
    const sources = await sourcesOf($, io)
    const found = await lookup(io, sources, 'skills', e.skill, e.pluginName ?? null)
    const text = found ? await build(io, sources, 'skills', found.plugin, found.name) : null
    return text ? { ...out, text: `${out.text}\n\n${text}` } : out
  }).catch(($, e, next) => {
    $.ui.toast(`override-plugin-instructions: could not read the overrides for the ${e.skill} skill, so it ran without them.`)
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const io = ioOf($)
    const sources = await sourcesOf($, io)
    const found = await lookup(io, sources, 'agents', e.subagentType)
    const text = found ? await build(io, sources, 'agents', found.plugin, found.name) : null
    return next(text ? { ...e, prompt: `${text}\n\n${e.prompt}` } : e)
  }).catch(($, e) => ({
    deny: `override-plugin-instructions could not read the overrides for the ${e.subagentType} agent, so it was not started.`,
  }))
}
