export const POLICY_TOOL = 'mcp__fence-work-by-domain__policy'

export type StylePattern = { pattern: string; label: string; message: string }

export type Policy = {
  branch?: { pattern?: string; release_pattern?: string; deny_prefixes?: string[] }
  commit?: { ticket_keys?: 'deny' | 'allow'; deny_trailers?: string[]; style_patterns?: StylePattern[] }
  merge?: { deny_gh_merge?: boolean; reason?: string }
  push?: { lint_command?: string; lint_files_glob?: string }
  workflow?: { required_skill?: { plugin: string; skill: string } }
  checker_tool?: string
}

export type CallTool = (input: Record<string, unknown>) => Promise<any>

/** The policy of the domain that owns the session's start folder. Any failure is an empty policy, which adds no rule. */
export async function loadPolicy(call: CallTool): Promise<Policy> {
  try {
    const answer = await call({ tool: POLICY_TOOL })
    const raw = typeof answer?.result === 'string' ? JSON.parse(answer.result) : answer?.result
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Policy) : {}
  } catch {
    return {}
  }
}

/** A regex from domain data, or undefined when the data is not a valid pattern. */
export function compile(pattern: string | undefined, flags = ''): RegExp | undefined {
  if (!pattern) {
    return undefined
  }
  try {
    return new RegExp(pattern, flags)
  } catch {
    return undefined
  }
}
