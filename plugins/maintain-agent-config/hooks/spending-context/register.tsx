import type { Register } from 'claude-code'

const ID = 'maintain-agent-config:spending-guide'

/**
 * Puts SPENDING.md in the system prompt, so it survives clear, compact and resume.
 * Replaces hooks/spending-context.py, which can be deleted after the next restart.
 */
export const register: Register = on => {
  let guide: Promise<string> | undefined
  on('prompt.compose', async ($, e, next) => {
    const out = await next(e)
    try {
      guide ??= Promise.resolve($.fs.read(`${$.plugin.root}/SPENDING.md`)).then(String)
      const text = await guide
      return { ...out, sections: [...out.sections, { id: ID, text, scope: 'session' as const }] }
    } catch {
      guide = undefined
      return out
    }
  })
}
