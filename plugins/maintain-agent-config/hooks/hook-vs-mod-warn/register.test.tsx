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

test('a shell write of a command hook, a plugin.json hook and an edit without the type line all warn', async ($, on) => {
  host(on)
  const shell = await $.tool.call({ tool: 'Bash', command: `cat > /x/plugins/p/hooks/hooks.json <<'EOF'\n${COMMAND}\nEOF` })
  expect((shell.context ?? []).join('\n')).toContain('Write a mod instead')
  const manifest = await $.tool.call({ tool: 'Write', file_path: '/x/plugins/p/.claude-plugin/plugin.json', content: '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"a.sh"}]}]}}' })
  expect((manifest.context ?? []).join('\n')).toContain('Write a mod instead')
  const edit = await $.tool.call({ tool: 'Edit', file_path: HOOKS, old_string: '[]', new_string: '[{"hooks":[{"command": "python3 b.py"}]}]' })
  expect((edit.context ?? []).join('\n')).toContain('Write a mod instead')
})

test('a shell command that does not touch a hook file adds nothing', async ($, on) => {
  host(on)
  const r = await $.tool.call({ tool: 'Bash', command: 'echo \'"type": "command"\' > /tmp/notes.txt' })
  expect(r.context ?? []).toEqual([])
})
