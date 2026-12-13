import type { Register } from 'claude-code'
import { ASK_TOOLS, decision } from './logic'

const TOOLS = ['Bash', 'Write', 'Edit', 'Artifact', ...ASK_TOOLS]

async function decide($: any, tool: string, input: Record<string, unknown>, codeFolder: string) {
  const env = {
    home: (await $.env.get('HOME')) ?? '',
    cwd: await $.session.root(),
    codeFolder,
    real: async (path: string) => {
      const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
      return stat?.realPath
    },
  }
  return decision(tool, input, env)
}

export const register: Register = (on, options) => {
  const codeFolder = typeof options?.codeFolder === 'string' && options.codeFolder ? options.codeFolder : 'Code'
  // Forcing a window forward from a scratch folder is refused outright.
  on('tool.check', { tool: TOOLS }, async ($, e, next) => {
    const found = await decide($, e.tool, (e.input ?? {}) as Record<string, unknown>, codeFolder)
    if (found?.kind === 'deny') {
      return { decision: 'deny' as const, reason: found.reason }
    }
    return next(e)
  }).catch(($, e, next) => ({
    decision: 'deny' as const,
    reason: `${$.plugin.name}: the screen guard failed, so the call is refused.`,
  }))

  // Opening something in front of the author runs, and the agent reads a warning after the result.
  on('tool.call', { tool: TOOLS }, async ($, e, next) => {
    const { tool, tool_use_id: _id, ...input } = e as Record<string, unknown>
    const found = await decide($, String(tool), input, codeFolder)
    const ran: any = await next(e)
    if (found?.kind !== 'warn' || ran.deny !== undefined) {
      return ran
    }
    return { ...ran, context: [...(ran.context ?? []), found.reason] }
  }).catch(($, e, next) => next(e))
}
