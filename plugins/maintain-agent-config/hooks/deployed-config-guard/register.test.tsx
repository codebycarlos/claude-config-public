import { expect, test } from 'claude-code/testing'
import { appHookMarkers, appPluginKeys, comparable, configRepoRoots, trackedByRoot } from './logic'

const HOME = '/home/x'
const files: Record<string, string> = {
  [`${HOME}/Code/setup/WRITING.md`]: 'new rule',
  [`${HOME}/.claude/settings.json`]: JSON.stringify({ extraKnownMarketplaces: { setup: { source: { source: 'directory', path: `${HOME}/Code/setup/plugins` } } } }),
  [`${HOME}/.claude/WRITING.md`]: 'old rule',
}

function host(on: any, opts: { head?: string; same?: boolean; gitThrows?: boolean } = {}) {
  on('env.get', () => ({ value: HOME }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', (_: any, e: any) => {
    if (opts.same && e.path.endsWith('WRITING.md')) return { value: 'same' }
    if (e.path in files) return { value: files[e.path] }
    throw new Error('ENOENT')
  })
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 1, isLink: false } }))
  on('process.run', (_: any, e: any) => {
    if (opts.gitThrows) throw new Error('no git')
    const a = e.argv.join(' ')
    if (a.includes('ls-files')) return { value: { exitCode: 0, stdout: 'WRITING.md\nREADME.md\nplugins/x.md\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (a.includes('show')) return { value: { exitCode: 0, stdout: opts.head ?? 'old rule', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.toast', () => ({ value: undefined }))
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const submit = ($: any, text = 'hi') => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })

test('drift reaches the model on the first prompt only', async ($, on) => {
  host(on)
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  await start($)
  const first = await submit($)
  expect((first.context ?? []).join('\n')).toContain('WRITING.md: edited in the repo, neither committed nor deployed')
  const second = await submit($)
  expect(second.context ?? []).toEqual([])
})

test('agreeing copies add nothing', async ($, on) => {
  host(on, { same: true })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  await start($)
  expect((await submit($)).context ?? []).toEqual([])
})

test('both sides edited is reported as a merge by hand', async ($, on) => {
  host(on, { head: 'third version' })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  await start($)
  expect(((await submit($)).context ?? []).join('\n')).toContain('both copies have been edited separately')
})

test('git failing never breaks session start', async ($, on) => {
  host(on, { gitThrows: true })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  await start($)
  expect((await submit($)).context ?? []).toEqual([])
})

test('settings.json compares equal when only the hooks of an app named in the markers differ', () => {
  const markers = appHookMarkers('{"markers": ["/.nodeterm/agent-hooks/"]}')
  const app = (h: string) => `if [ -r '${h}/.nodeterm/agent-hooks/claude.sh' ]; then sh '${h}/.nodeterm/agent-hooks/claude.sh'; fi`
  const user = 'python3 /x/.nodeterm/foo.py'
  const repo = { hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: user }] }] } }
  const live = {
    hooks: {
      PreToolUse: [{ hooks: [{ type: 'command', command: user }, { type: 'command', command: app(HOME) }] }],
      Stop: [{ hooks: [{ type: 'command', command: app(HOME) }] }],
    },
  }
  expect(comparable('settings.json', JSON.stringify(live), HOME, markers)).toBe(comparable('settings.json', JSON.stringify(repo), HOME, markers))
  expect(comparable('settings.json', JSON.stringify(live), HOME)).not.toBe(comparable('settings.json', JSON.stringify(repo), HOME))
  const other = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'sh /x/.nodeterm/other.sh' }] }] } }
  expect(comparable('settings.json', JSON.stringify(other), HOME, markers)).not.toBe(comparable('settings.json', '{"hooks":{}}', HOME, markers))
})

test('settings.json compares equal when only hooks of another app, named in the markers file, differ', () => {
  const markers = appHookMarkers('{"markers": ["SomeApp/outside/"]}')
  const appHook = { type: 'command', command: "'/h/Library/SomeApp/outside/register.sh' start" }
  const user = { type: 'command', command: 'python3 /x/foo.py' }
  const repo = { hooks: { PreToolUse: [{ hooks: [user] }] } }
  const live = { hooks: { PreToolUse: [{ hooks: [user] }], SessionStart: [{ hooks: [appHook] }] } }
  expect(comparable('settings.json', JSON.stringify(live), HOME, markers)).toBe(comparable('settings.json', JSON.stringify(repo), HOME, markers))
  expect(comparable('settings.json', JSON.stringify(live), HOME)).not.toBe(comparable('settings.json', JSON.stringify(repo), HOME))
  expect(appHookMarkers('not json')).toEqual([])
  expect(appHookMarkers(undefined)).toEqual([])
})

test('settings.json compares equal when only an app-owned plugin key differs', () => {
  const keys = appPluginKeys('{"app_plugin_keys": ["some-app@some-app"]}')
  const repo = { enabledPlugins: { 'a@b': true } }
  const live = { enabledPlugins: { 'a@b': true, 'some-app@some-app': true } }
  expect(comparable('settings.json', JSON.stringify(live), HOME, [], keys)).toBe(comparable('settings.json', JSON.stringify(repo), HOME, [], keys))
  expect(comparable('settings.json', JSON.stringify(live), HOME)).not.toBe(comparable('settings.json', JSON.stringify(repo), HOME))
  expect(appPluginKeys('not json')).toEqual([])
})

test('config repos come from the directory marketplaces settings registers', () => {
  const settings = JSON.stringify({
    extraKnownMarketplaces: {
      a: { source: { source: 'directory', path: '/home/x/Code/one/plugins' } },
      b: { source: { source: 'directory', path: '~/Code/two/plugins/' } },
      c: { source: { source: 'directory', path: '/home/x/Code/app/engineering/mods' } },
      d: { source: { source: 'github', path: 'o/r/plugins' } },
    },
  })
  expect(configRepoRoots(settings, '/home/x')).toEqual(['/home/x/Code/one', '/home/x/Code/two'])
  expect(configRepoRoots('not json', '/home/x')).toEqual([])
  expect(configRepoRoots(undefined, '/home/x')).toEqual([])
})

test('files of every root are compared, and a path two roots track belongs to the first', () => {
  const merged = trackedByRoot([
    { root: '/a', files: ['WRITING.md', 'hooks/x'] },
    { root: '/b', files: ['settings.json', 'WRITING.md'] },
  ])
  expect(merged).toEqual([
    { root: '/a', rel: 'WRITING.md' },
    { root: '/a', rel: 'hooks/x' },
    { root: '/b', rel: 'settings.json' },
  ])
})

test('settings drift in a second root reaches the model', async ($, on) => {
  const second = `${HOME}/Code/private`
  const live = JSON.stringify({ extraKnownMarketplaces: {
    setup: { source: { source: 'directory', path: `${HOME}/Code/setup/plugins` } },
    private: { source: { source: 'directory', path: `${second}/plugins` } },
  } })
  on('env.get', () => ({ value: HOME }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', (_: any, e: any) => {
    if (e.path === `${HOME}/.claude/settings.json`) return { value: live }
    if (e.path === `${second}/settings.json`) return { value: '{"theme":"new"}' }
    if (e.path === `${HOME}/.claude/identity.json`) return { value: '{"a":1}' }
    if (e.path === `${second}/identity.json`) return { value: '{"a":2}' }
    throw new Error('ENOENT')
  })
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 1, isLink: false } }))
  on('process.run', (_: any, e: any) => {
    const a = e.argv.join(' ')
    if (a.includes('ls-files')) return { value: { exitCode: 0, stdout: a.includes(second) ? 'identity.json\n' : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  await start($)
  expect(((await submit($)).context ?? []).join('\n')).toContain('identity.json')
})
