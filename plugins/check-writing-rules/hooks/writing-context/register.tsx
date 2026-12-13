import type { Register } from 'claude-code'

const ID = 'check-writing-rules:writing-guide'
const ROOT_TOKEN = '${CLAUDE_PLUGIN_ROOT}'

/**
 * Puts WRITING.md in the system prompt, so it survives clear, compact and resume.
 * Replaces hooks/writing-context.py, which can be deleted after the next restart.
 */
export const register: Register = on => {
  let guide: Promise<string> | undefined
  on('prompt.compose', async ($, e, next) => {
    const out = await next(e)
    try {
      const root = $.plugin.root
      guide ??= Promise.resolve($.fs.read(`${root}/WRITING.md`)).then(text => String(text).split(ROOT_TOKEN).join(root))
      const text = await guide
      return { ...out, sections: [...out.sections, { id: ID, text, scope: 'session' as const }] }
    } catch {
      guide = undefined
      return out
    }
  })
}
