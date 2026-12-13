export type CallTool = (input: Record<string, unknown>) => Promise<any>

export type SlopAnswer = { text: string } | { problem: string }

/** The plugin and the tool a declared checker tool name (`mcp__<plugin>__<tool>`) points at. */
export function checkerParts(tool: string) {
  const [, plugin, name] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? []
  return { plugin: plugin ?? tool, name: name ?? tool }
}

export function missingPlugin(tool: string) {
  const { plugin, name } = checkerParts(tool)
  return `The ${plugin} plugin is missing or disabled, and this guard needs its ${name} tool. Install or enable ${plugin}, then run the command again.`
}

export async function askChecker(call: CallTool, tool: string, input: Record<string, unknown>): Promise<SlopAnswer> {
  const { name } = checkerParts(tool)
  let answer: any
  try {
    answer = await call({ tool, ...input })
  } catch {
    return { problem: missingPlugin(tool) }
  }
  if (typeof answer?.deny === 'string') {
    return { problem: `${name} refused the check: ` + answer.deny }
  }
  if (answer?.isError) {
    return { problem: `${name} failed: ` + String(answer.text ?? answer.result ?? '') }
  }

  return { text: typeof answer?.result === 'string' ? answer.result : String(answer?.text ?? '') }
}
