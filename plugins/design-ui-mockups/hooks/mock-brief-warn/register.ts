import type { Register } from 'claude-code'

const SKILL = 'design-canvas-mockup'
const MOCK = /\b(mocks?|mock[- ]?ups?|mocked up|mocking up)\b/i

export const WARNING =
  `This brief asks for a mock and the ${SKILL} skill has not been loaded since the last compaction. ` +
  'Load it, choose canvas or HTML, say why, and send the agent that choice.'

export const register: Register = on => {
  let loaded = false
  let warned = false

  on('skill.prompt', async ($, e, next) => {
    if (String((e as any).skill ?? (e as any).name ?? '').endsWith(SKILL)) {
      loaded = true
    }
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && e.trigger !== 'precompute' && result.skip === undefined) {
      loaded = false
      warned = false
    }
    return result
  })

  // Warns once per stretch between compactions and never refuses.
  on('tool.call', { tool: ['Agent', 'SendMessage', 'Workflow'] }, async ($, e, next) => {
    const call = e as Record<string, unknown>
    const text = [call.prompt, call.message, call.script].filter(v => typeof v === 'string').join('\n')
    const ran: any = await next(e)
    if (loaded || warned || call.agentId !== undefined || ran.deny !== undefined || !MOCK.test(text)) {
      return ran
    }
    warned = true
    return { ...ran, context: [...(ran.context ?? []), WARNING] }
  }).catch(($, e, next) => next(e))
}
