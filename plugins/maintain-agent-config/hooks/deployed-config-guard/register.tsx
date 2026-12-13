import type { Register } from 'claude-code'
import { WATCHED_GLOBS, appHookMarkers, appPluginKeys, classify, comparable, configRepoRoots, report, trackedByRoot, watched } from './logic'

/**
 * Compares the config repos with ~/.claude at session start. session.start cannot add
 * model context, so the author gets a toast and the model gets the same text on the
 * first prompt.
 */
export const register: Register = on => {
  let note: string | undefined

  on('session.start', async ($, e, next) => {
    try {
      note = await drift($)
      if (note) {
        $.ui.toast(note)
        $.ui.status('config out of step')
      }
    } catch {}
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (!note || e.isMeta) return next(e)
    const text = note
    note = undefined
    return next({ ...e, context: [...(e.context ?? []), text] })
  })
}

async function drift($: any): Promise<string | undefined> {
  const home: string = (await $.env.get('HOME')) ?? ''
  if (!home) return undefined
  const live = `${home}/.claude`
  const read = async (path: string) => {
    try {
      return (await $.fs.read(path)) as string
    } catch {
      return undefined
    }
  }
  const roots = configRepoRoots(await read(`${live}/settings.json`), home)
  let repo: string | undefined
  let markerRepo: string | undefined
  for (const root of roots) {
    if (!repo && (await $.fs.exists(`${root}/plugins/maintain-agent-config`)) && (await $.fs.exists(`${root}/.git`))) repo = root
    if (!markerRepo && (await $.fs.exists(`${root}/app-hook-markers.json`))) markerRepo = root
  }
  if (!repo) return undefined

  const git = async (root: string, args: string[]) => {
    try {
      const run = await $.process.run(['git', '-C', root, ...args], { timeoutMs: 10000 })
      return run.exitCode === 0 ? (run.stdout as string) : null
    } catch {
      return null
    }
  }
  const mtime = async (path: string) => {
    try {
      return (await $.fs.stat(path)).mtimeMs as number
    } catch {
      return undefined
    }
  }

  const markerText = markerRepo ? await read(`${markerRepo}/app-hook-markers.json`) : undefined
  const markers = appHookMarkers(markerText)
  const pluginKeys = appPluginKeys(markerText)
  const found: string[] = []
  const lists: { root: string; files: string[] }[] = []
  for (const root of roots) {
    if (!(await $.fs.exists(`${root}/.git`))) continue
    lists.push({ root, files: watched((await git(root, ['ls-files', ...WATCHED_GLOBS])) ?? '') })
  }
  const results = await Promise.all(
    trackedByRoot(lists).map(async ({ root, rel }) => {
      const repoNow = comparable(rel, await read(`${root}/${rel}`), home, markers, pluginKeys)
      const liveNow = comparable(rel, await read(`${live}/${rel}`), home, markers, pluginKeys)
      if (repoNow === undefined || liveNow === undefined || repoNow === liveNow) {
        return classify(rel, { repo: repoNow, live: liveNow })
      }
      const head = await git(root, ['show', `HEAD:${rel}`])
      return classify(rel, {
        repo: repoNow,
        live: liveNow,
        head: head === null ? null : comparable(rel, head, home, markers, pluginKeys),
        repoMs: await mtime(`${root}/${rel}`),
        liveMs: await mtime(`${live}/${rel}`),
      })
    }),
  )
  for (const r of results) if (r) found.push(r)

  return report(found, repo)
}
