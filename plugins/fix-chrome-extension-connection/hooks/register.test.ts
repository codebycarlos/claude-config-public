import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__claude-in-chrome__navigate'

test('a known error gets its fix added as context', async ($, on) => {
  on('tool.call', { tool: TOOL }, () => ({
    isError: true,
    result: 'err',
    text: 'Navigation was blocked by a "Leave site?" dialog',
  }))

  const ran = await $.tool.call({ tool: TOOL, url: 'https://example.com' })

  expect(JSON.stringify(ran.context)).toContain('force: true')
})

test('a clean result is left alone', async ($, on) => {
  on('tool.call', { tool: TOOL }, () => ({ result: 'ok', text: 'Navigated' }))

  const ran = await $.tool.call({ tool: TOOL, url: 'https://example.com' })

  expect(ran.context).toBeUndefined()
})

test('a not-connected result adds the diagnosis and the fix command', async ($, on) => {
  on('process.run', () => ({ value: { exitCode: 0, stdout: 'FAIL | Chrome is not running | open it', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('tool.call', { tool: TOOL }, () => ({
    isError: true,
    result: 'err',
    text: 'Browser extension is not connected.',
  }))

  const ran = await $.tool.call({ tool: TOOL, url: 'https://example.com' })

  expect(JSON.stringify(ran.context)).toContain('Chrome is not running')
})
