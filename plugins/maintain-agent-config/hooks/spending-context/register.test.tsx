import { expect, test } from 'claude-code/testing'

const INPUT = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as any

test('the spending guide is added as one session section', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', (_: any, e: any) => (e.path.endsWith('/SPENDING.md') ? { value: '# Before you spend\n' } : { deny: 'ENOENT' }))
  const out = await $.prompt.compose(INPUT)
  const section = out.sections.find((s: any) => s.id === 'maintain-agent-config:spending-guide')
  expect(section?.scope).toBe('session')
  expect(section?.text).toBe('# Before you spend\n')
})

test('a missing guide leaves the prompt unchanged', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', () => ({ deny: 'ENOENT' }))
  const out = await $.prompt.compose(INPUT)
  expect(out.sections.some((s: any) => s.id === 'maintain-agent-config:spending-guide')).toBe(false)
})
