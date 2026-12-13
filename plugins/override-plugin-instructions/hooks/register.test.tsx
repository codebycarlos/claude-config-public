import { expect, test } from 'claude-code/testing'

const CONFIG = '/home/.claude'
const INSTALL = '/cache/team-overrides/1.0.0'

function files(extra: Record<string, string> = {}): Record<string, string> {
  return {
    [`${CONFIG}/plugins/installed_plugins.json`]: JSON.stringify({ plugins: { 'team-overrides@m': [{ installPath: INSTALL }], 'off@m': [{ installPath: '/cache/off' }] } }),
    [`${INSTALL}/overrides/pr/skills/ship/SKILL.md`]: 'TEAM-SHIP',
    [`${INSTALL}/overrides/pr/agents/rev.md`]: 'TEAM-REV',
    '/cache/off/overrides/pr/skills/ship/SKILL.md': 'OFF-SHIP',
    '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md': 'PROJECT-SHIP',
    ...extra,
  }
}

function wire($: any, on: any, fs: Record<string, string>, spawned: string[] = [], unreadable: string[] = []) {
  on('env.get', (_: any, e: any) => ({ value: e.name === 'HOME' ? '/home' : undefined }))
  on('session.cwd', () => ({ value: '/w' }))
  on('ui.toast', () => ({ value: undefined }))
  on('settings.read', () => ({ value: { enabledPlugins: { 'team-overrides@m': true, 'off@m': false } } }))
  on('fs.read', (_: any, e: any) => {
    if (unreadable.some(tail => e.path.endsWith(tail))) throw new Error('EACCES')
    if (e.path in fs) return { value: fs[e.path] }
    throw new Error('ENOENT')
  })
  on('fs.list', (_: any, e: any) => {
    const prefix = e.path.endsWith('/') ? e.path : `${e.path}/`
    const seen = new Map<string, any>()
    for (const path of Object.keys(fs)) {
      if (!path.startsWith(prefix)) continue
      const rest = path.slice(prefix.length)
      const first = rest.split('/')[0] ?? ''
      seen.set(first, { name: first, kind: rest.includes('/') ? 'dir' : 'file', size: 0, mtimeMs: 0, isLink: false })
    }
    if (!seen.size) throw new Error('ENOENT')
    return { value: [...seen.values()] }
  })
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }))
  on('agent.spawn', (_: any, e: any) => {
    spawned.push(e.prompt)
    return { model: 'm', agentId: 'a1' }
  })
  on('skill.prompt', (_: any, e: any) => ({ text: e.text }))
}

const skillCall = ($: any, skill: string, pluginName?: string) =>
  $.skill.prompt({ skill, text: 'BASE', frontmatter: {}, source: 'plugin', ...(pluginName ? { pluginName } : {}) })

test('a skill gets the enabled plugin overrides, then the project file', async ($, on) => {
  wire($, on, files())
  const out = await skillCall($, 'pr:ship')
  expect(out.text.startsWith('BASE\n\n')).toBe(true)
  expect(out.text).toContain('TEAM-SHIP')
  expect(out.text.indexOf('TEAM-SHIP')).toBeLessThan(out.text.indexOf('PROJECT-SHIP'))
  expect(out.text).not.toContain('OFF-SHIP')
})

test('a bare skill name uses the plugin that owns the skill', async ($, on) => {
  wire($, on, files())
  const out = await skillCall($, 'ship', 'pr')
  expect(out.text).toContain('TEAM-SHIP')
})

test('a skill with no override runs unchanged', async ($, on) => {
  wire($, on, files())
  expect((await skillCall($, 'pr:other')).text).toBe('BASE')
})

test('an agent spawn gets the override ahead of its task', async ($, on) => {
  const spawned: string[] = []
  wire($, on, files(), spawned)
  await $.agent.spawn({ prompt: 'TASK', subagentType: 'pr:rev' } as never)
  expect(spawned[0]).toMatch(/^The user's own additions to the `pr:rev` agent \(plugin scope[^]*TEAM-REV\n\nTASK$/)
})

test('an agent with no override gets its task as given', async ($, on) => {
  const spawned: string[] = []
  wire($, on, files(), spawned)
  await $.agent.spawn({ prompt: 'TASK', subagentType: 'general-purpose' } as never)
  expect(spawned).toEqual(['TASK'])
})

test('an override that cannot be read refuses the spawn', async ($, on) => {
  wire($, on, files(), [], ['overrides/pr/agents/rev.md'])
  const out = await $.agent.spawn({ prompt: 'TASK', subagentType: 'pr:rev' } as never)
  expect(out.deny).toContain('pr:rev')
})

test('an override that cannot be read lets the skill run without it', async ($, on) => {
  wire($, on, files(), [], ['overrides/pr/skills/ship/SKILL.md'])
  expect((await skillCall($, 'pr:ship')).text).toBe('BASE')
})

test('an unreadable plugin list leaves only the project file', async ($, on) => {
  const fs = files()
  delete fs[`${CONFIG}/plugins/installed_plugins.json`]
  wire($, on, fs)
  const out = await skillCall($, 'pr:ship')
  expect(out.text).toContain('PROJECT-SHIP')
  expect(out.text).not.toContain('TEAM-SHIP')
})

test('overrides held only by a disabled plugin come with a warning and no override text', async ($, on) => {
  wire($, on, files({ '/cache/off/overrides/pr/skills/lonely/SKILL.md': 'OFF-LONELY' }))
  const out = await skillCall($, 'pr:lonely')
  expect(out.text).toContain('off@m holds overrides for the pr:lonely skill')
  expect(out.text).toContain('installed and disabled')
  expect(out.text).not.toContain('OFF-LONELY')
})

test('an agent whose overrides sit in a disabled plugin is spawned with the warning ahead of its task', async ($, on) => {
  const spawned: string[] = []
  wire($, on, files({ '/cache/off/overrides/pr/agents/lonely.md': 'OFF-LONELY' }), spawned)
  await $.agent.spawn({ prompt: 'TASK', subagentType: 'pr:lonely' } as never)
  expect(spawned[0]).toMatch(/^override-plugin-instructions: off@m holds overrides for the pr:lonely agent[^]*\n\nTASK$/)
  expect(spawned[0]).not.toContain('OFF-LONELY')
})

function owns(on: any, answers: Record<string, { declared: boolean; owned: boolean }>, asked: string[] = []) {
  on('tool.call', (_: any, e: any) => {
    asked.push(`${e.tool}:${e.plugin}`)
    return { result: JSON.stringify(answers[e.plugin] ?? { declared: false, owned: false }) }
  })
}

test('an override applies in a folder the declaring domain owns', async ($, on) => {
  const asked: string[] = []
  wire($, on, files())
  owns(on, { 'team-overrides@m': { declared: true, owned: true } }, asked)
  expect((await skillCall($, 'pr:ship')).text).toContain('TEAM-SHIP')
  expect(asked).toContain('mcp__fence-work-by-domain__owns:team-overrides@m')
})

test('an override is skipped in a folder another domain owns, and the project file still arrives', async ($, on) => {
  wire($, on, files())
  owns(on, { 'team-overrides@m': { declared: true, owned: false } })
  const out = await skillCall($, 'pr:ship')
  expect(out.text).not.toContain('TEAM-SHIP')
  expect(out.text).toContain('PROJECT-SHIP')
})

test('an agent override is skipped the same way', async ($, on) => {
  const spawned: string[] = []
  wire($, on, files(), spawned)
  owns(on, { 'team-overrides@m': { declared: true, owned: false } })
  await $.agent.spawn({ prompt: 'TASK', subagentType: 'pr:rev' } as never)
  expect(spawned).toEqual(['TASK'])
})

test('an override applies when no domain declares the plugin', async ($, on) => {
  wire($, on, files())
  owns(on, {})
  expect((await skillCall($, 'pr:ship')).text).toContain('TEAM-SHIP')
})

test('an override applies when the fence plugin is not there to answer', async ($, on) => {
  wire($, on, files())
  on('tool.call', () => {
    throw new Error('no such tool')
  })
  expect((await skillCall($, 'pr:ship')).text).toContain('TEAM-SHIP')
})
