import { expect, test } from 'claude-code/testing'

const HOOKS = '/x/plugins/p/hooks/hooks.json'
const COMMAND = '{"hooks":{"PreToolUse":[{"hooks":[{"type": "command","command":"python3 a.py"}]}]}}'

function host(on: any) {
  on('tool.call', () => ({ result: {} }))
}

test('a command hook written to hooks.json gets the mod warning', async ($, on) => {
  host(on)
  const r = await $.tool.call({ tool: 'Write', file_path: HOOKS, content: COMMAND })
  expect((r.context ?? []).join('\n')).toContain('Write a mod instead')
})

test('an edit that adds a command hook gets the warning', async ($, on) => {
  host(on)
  const r = await $.tool.call({ tool: 'Edit', file_path: HOOKS, old_string: '{}', new_string: COMMAND })
  expect((r.context ?? []).join('\n')).toContain('Write a mod instead')
})

test('a modules-only hooks.json and other files add nothing', async ($, on) => {
  host(on)
  const modOnly = await $.tool.call({ tool: 'Write', file_path: HOOKS, content: '{"modules":["./register.tsx"]}' })
  expect(modOnly.context ?? []).toEqual([])
  const other = await $.tool.call({ tool: 'Write', file_path: '/x/notes.md', content: COMMAND })
  expect(other.context ?? []).toEqual([])
})
