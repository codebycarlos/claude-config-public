import type { Register } from 'claude-code'

const ADVICE: readonly (readonly [string, string])[] = [
  ['tab group no longer exists', 'Call tabs_context_mcp with createIfEmpty: true now, then retry on the new tab.'],
  ['[BLOCKED: Cookie/query string data]', 'The extension hides output that looks like cookies or query strings. Strip URLs and the characters = & ? inside the page script and return innerText, or reword the read.'],
  ['Leave site?', 'Unsaved changes. Blur the field, wait 15 s for the autosave, then navigate. Never pass force: true.'],
  ['Claude cannot access this site', "The site is on the extension's block list (a social site often is). Do not retry: use another source and say so."],
  ['Settings, Customize, or Plugins', 'The extension refuses claude.ai Settings, Customize and Plugins pages under any permission. Give the author the exact steps in one message.'],
  ['Inspected target navigated or closed', 'A wait inside the script spanned a navigation. Call tabs_context_mcp, then read again without sleeping across a page change.'],
  ['input schema was not in your prompt', 'Load every Chrome tool schema with one ToolSearch call before using them.'],
  ['Invalid computer action', 'Use the actions the error lists: hover, not mouse_move; screenshot is a computer action, not its own tool.'],
]

export const register: Register = on => {
  on('tool.call', { tool: /^mcp__claude-in-chrome__/ }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined) return ran
    const text = ran.text ?? ''
    const notes: string[] = []

    if (text.includes('Browser extension is not connected')) {
      const script = `${$.plugin.root}/scripts/diagnose-chrome-connection.py`
      const found = await $.process
        .run(['python3', '-I', script], { timeoutMs: 20_000 })
        .catch(() => ({ stdout: 'the diagnostic could not start: run it by hand' }))
      notes.push(
        `Claude in Chrome is not connected. Diagnosis (level | finding | fix):\n${found.stdout.trim()}\n` +
          `Now run \`python3 -I "${script}" --fix\` to apply the reversible fixes, without asking first, and tell the author what it changed in a line starting "Tried:". ` +
          "Then ask only for what is the author's: reload the extension or restart Chrome, and check the extension is signed in to this session's account. " +
          'Retry the connection at most once after that, and never loop on it.',
      )
    }
    for (const [needle, advice] of ADVICE) if (text.includes(needle)) notes.push(advice)

    return notes.length === 0 ? ran : { ...ran, context: [...(ran.context ?? []), ...notes] }
  }).catch(($, e, next) => next(e))
}
