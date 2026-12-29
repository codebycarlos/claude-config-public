import { expect, test } from 'claude-code/testing'
import { WARNING } from './register'

function setup(on: any) {
  on('tool.call', () => ({ result: {} }))
  on('skill.prompt', () => ({ text: 'x' }))
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'x', toolUses: [] }] }))
}

const brief = async ($: any, prompt: string) =>
  JSON.stringify((await $.tool.call({ tool: 'Agent', description: 'd', prompt })).context ?? [])

test('warns once on a mock brief and lets the call run', async ($, on) => {
  setup(on)
  expect(await brief($, 'Build an HTML mock of the menu')).toContain(WARNING)
  expect(await brief($, 'Mock up the menu again')).not.toContain(WARNING)
})

test('stays quiet for other briefs', async ($, on) => {
  setup(on)
  expect(await brief($, 'Fix the hammock layout')).not.toContain(WARNING)
})

test('stays quiet once the skill is loaded, and warns again after a compaction', async ($, on) => {
  setup(on)
  await $.skill.prompt({ skill: 'design-ui-mockups:design-canvas-mockup', text: 'x' } as any)
  expect(await brief($, 'Design a mockup')).not.toContain(WARNING)
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'x', toolUses: [] }] } as any)
  expect(await brief($, 'Design a mockup')).toContain(WARNING)
})
