export const SLOPCHECK_TOOL = 'mcp__check-writing-rules__slopcheck'

export const MISSING_PLUGIN =
  'The check-writing-rules plugin is missing or disabled, and this guard needs its slopcheck tool. Install or enable check-writing-rules, then run the command again.'

export type CallTool = (input: Record<string, unknown>) => Promise<any>

export type SlopAnswer = { text: string } | { problem: string }

export async function askSlopcheck(call: CallTool, input: Record<string, unknown>): Promise<SlopAnswer> {
  let answer: any
  try {
    answer = await call({ tool: SLOPCHECK_TOOL, ...input })
  } catch {
    return { problem: MISSING_PLUGIN }
  }
  if (typeof answer?.deny === 'string') {
    return { problem: 'slopcheck refused the check: ' + answer.deny }
  }
  if (answer?.isError) {
    return { problem: 'slopcheck failed: ' + String(answer.text ?? answer.result ?? '') }
  }

  return { text: typeof answer?.result === 'string' ? answer.result : String(answer?.text ?? '') }
}
