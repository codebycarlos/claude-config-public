import { expect, test } from 'claude-code/testing'
import { build, holders, lookup, resolve, split, type Entry, type Io, type Source } from './logic'

function fake(files: Record<string, string>, links: string[] = [], tracked: string[] = []): Io {
  const paths = Object.keys(files)
  return {
    async list(dir: string): Promise<Entry[]> {
      const prefix = dir.endsWith('/') ? dir : `${dir}/`
      const names = new Map<string, Entry>()
      for (const path of paths) {
        if (!path.startsWith(prefix)) continue
        const rest = path.slice(prefix.length)
        const first = rest.split('/')[0] ?? ''
        const full = `${prefix}${first}`
        names.set(first, { name: first, kind: rest.includes('/') ? 'dir' : 'file', isLink: links.includes(full) })
      }
      if (!names.size) throw new Error('ENOENT')
      return [...names.values()]
    },
    async read(path: string) {
      if (!(path in files)) throw new Error('ENOENT')
      return files[path] as string
    },
    async tracked(path: string) {
      return tracked.includes(path)
    },
  }
}

const PLUGIN: Source = { scope: 'plugin', root: '/p/overrides' }
const PROJECT: Source = { scope: 'project', root: '/w/.claude/plugin-instructions' }

test('split reads a scoped name, a bare name and a leading slash', () => {
  expect(split('a:b')).toEqual({ plugin: 'a', name: 'b' })
  expect(split('/ship')).toEqual({ plugin: null, name: 'ship' })
})

test('every scope is sent in order, plugin then project then local, each labelled', async () => {
  const io = fake({
    '/p/overrides/pr/skills/ship/SKILL.md': 'PLUGIN-SHIP',
    '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md': 'PROJECT-SHIP',
    '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.local.md': 'LOCAL-SHIP',
  })
  const text = (await build(io, [PLUGIN, PROJECT], 'skills', 'pr', 'ship')) ?? ''
  expect(text.indexOf('PLUGIN-SHIP')).toBeLessThan(text.indexOf('PROJECT-SHIP'))
  expect(text.indexOf('PROJECT-SHIP')).toBeLessThan(text.indexOf('LOCAL-SHIP'))
  expect(text).toContain("The user's own additions to the `pr:ship` skill (plugin scope, from `/p/overrides/pr/skills/ship/SKILL.md`).")
  expect(text).toContain("This repository's additions to the `pr:ship` skill, from `/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md`, committed to the repo")
  expect(text).toContain('(local scope, from `/w/.claude/plugin-instructions/pr/skills/ship/SKILL.local.md`)')
})

test('a tracked local file is labelled as the repo', async () => {
  const path = '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.local.md'
  const io = fake({ [path]: 'X' }, [], [path])
  expect(await build(io, [PROJECT], 'skills', 'pr', 'ship')).toContain("This repository's additions")
})

test('an agent file is read from agents/<name>.md and agents/<name>.local.md', async () => {
  const io = fake({ '/p/overrides/pr/agents/rev.md': 'AGENT', '/w/.claude/plugin-instructions/pr/agents/rev.local.md': 'AGENT-LOCAL' })
  const text = (await build(io, [PLUGIN, PROJECT], 'agents', 'pr', 'rev')) ?? ''
  expect(text).toContain('AGENT')
  expect(text).toContain('AGENT-LOCAL')
  expect(text).toContain('`pr:rev` agent')
})

test('a bare name matches only when one plugin holds it, a scoped name only that plugin', async () => {
  const io = fake({ '/p/overrides/one/skills/ship/SKILL.md': 'A', '/p/overrides/two/skills/ship/SKILL.md': 'B', '/p/overrides/one/skills/solo/SKILL.md': 'C' })
  expect(await resolve(io, [PLUGIN], 'skills', null, 'ship')).toBeNull()
  expect(await resolve(io, [PLUGIN], 'skills', 'two', 'ship')).toBe('two')
  expect(await resolve(io, [PLUGIN], 'skills', null, 'solo')).toBe('one')
  expect([...(await holders(io, [PLUGIN], 'skills', 'ship'))].sort()).toEqual(['one', 'two'])
})

test('the plugin that owns the skill decides when the name is bare', async () => {
  const io = fake({ '/p/overrides/one/skills/ship/SKILL.md': 'A', '/p/overrides/two/skills/ship/SKILL.md': 'B' })
  expect(await lookup(io, [PLUGIN], 'skills', 'ship', 'two')).toEqual({ plugin: 'two', name: 'ship' })
})

test('names match exactly: case, path tricks and look-alikes find nothing', async () => {
  const io = fake({ '/p/overrides/pr/skills/Ship/SKILL.md': 'A' })
  expect(await resolve(io, [PLUGIN], 'skills', 'pr', 'ship')).toBeNull()
  expect(await resolve(io, [PLUGIN], 'skills', 'pr', '../ship')).toBeNull()
  expect(await resolve(io, [PLUGIN], 'skills', '../pr', 'Ship')).toBeNull()
})

test('a linked file or folder is ignored', async () => {
  const io = fake({ '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md': 'LINKED' }, ['/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md'])
  expect(await build(io, [PROJECT], 'skills', 'pr', 'ship')).toBeNull()
  const folder = fake({ '/w/.claude/plugin-instructions/pr/skills/ship/SKILL.md': 'X' }, ['/w/.claude/plugin-instructions/pr/skills/ship'])
  expect(await build(folder, [PROJECT], 'skills', 'pr', 'ship')).toBeNull()
})

test('an empty file sends nothing and an unreadable one throws', async () => {
  expect(await build(fake({ '/p/overrides/pr/skills/ship/SKILL.md': '  \n' }), [PLUGIN], 'skills', 'pr', 'ship')).toBeNull()
  const io = fake({ '/p/overrides/pr/skills/ship/SKILL.md': 'X' })
  io.read = async () => {
    throw new Error('EACCES')
  }
  await expect(build(io, [PLUGIN], 'skills', 'pr', 'ship')).rejects.toThrow('EACCES')
})

test('a missing overrides root is no source of text', async () => {
  expect(await build(fake({}), [PLUGIN, PROJECT], 'skills', 'pr', 'ship')).toBeNull()
})
