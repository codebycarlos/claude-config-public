import type { Register } from 'claude-code'
import { hookWarning } from './logic'

/** Warns, never blocks: tells the agent to write a mod when it adds a command hook to a plugin. */
export const register: Register = on => {
  on('tool.call', { tool: /^(Write|Edit|MultiEdit|Bash|REPL)$/ }, async ($, e, next) => {
    let note: string | undefined
    try {
      note = hookWarning(e.tool as string, e as unknown as Record<string, any>)
    } catch {}
    const ran: any = await next(e)
    if (!note || ran.deny !== undefined) return ran
    return { ...ran, context: [...(ran.context ?? []), note] }
  })
}
