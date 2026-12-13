const COMMAND_HOOK = /"type"\s*:\s*"command"|"command"\s*:\s*"/
const HOOK_FILE = /(\/hooks\/hooks\.json|\/\.claude-plugin\/plugin\.json|\/settings(\.example|\.local)?\.json)\b/

export const WARNING =
  'This adds a classic command hook. Write a mod instead: `on(event, matcher, hook)` in a `register.tsx` (load the `plugin-authoring` skill). ' +
  'A command hook stays only where the engine blocks a mod: a mod cannot write settings, cannot hold a subagent from stopping, and has no event after a subagent\'s worktree exists. ' +
  'If one of those applies, name it in the plugin lint\'s allow list with the reason. Otherwise the plugin lint fails the deploy once the count passes its baseline.'

function written(input: Record<string, any>): string {
  const edits = Array.isArray(input.edits) ? input.edits.map((e: any) => e?.new_string ?? '') : []
  return [input.content, input.new_string, input.command, input.code, ...edits].filter(part => typeof part === 'string').join('\n')
}

export function hookWarning(tool: string, input: Record<string, any>): string | undefined {
  const text = written(input)
  const path = typeof input.file_path === 'string' ? input.file_path : ''
  const shell = tool === 'Bash' || tool === 'REPL'
  if (!shell && !['Write', 'Edit', 'MultiEdit'].includes(tool)) return undefined
  if (shell ? !HOOK_FILE.test(text) : !HOOK_FILE.test(path)) return undefined
  return COMMAND_HOOK.test(text) ? WARNING : undefined
}
