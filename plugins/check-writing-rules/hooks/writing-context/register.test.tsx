import { expect, test } from 'claude-code/testing'

const INPUT = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as any

const GUIDE = '# How you write\n\nRun `python3 ${CLAUDE_PLUGIN_ROOT}/hooks/lib/readability.py <file>`.\n'

test('the guide is added as one session section with the plugin root filled in', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', (_: any, e: any) => (e.path.endsWith('/WRITING.md') ? { value: GUIDE } : { deny: 'ENOENT' }))
  const out = await $.prompt.compose(INPUT)
  const section = out.sections.find((s: any) => s.id === 'check-writing-rules:writing-guide')
  expect(section?.scope).toBe('session')
  expect(section?.text).toContain('# How you write')
  expect(section?.text).not.toContain('${CLAUDE_PLUGIN_ROOT}')
  expect(section?.text).toContain('/hooks/lib/readability.py <file>')
})

test('a missing guide leaves the prompt unchanged', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', () => ({ deny: 'ENOENT' }))
  const out = await $.prompt.compose(INPUT)
  expect(out.sections.some((s: any) => s.id === 'check-writing-rules:writing-guide')).toBe(false)
})
