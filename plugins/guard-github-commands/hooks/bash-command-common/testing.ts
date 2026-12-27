import { POLICY_TOOL, type Policy } from './policy'

export type Proc = { exitCode?: number; stdout?: string; stderr?: string }

export type Host = {
  env?: Record<string, string | undefined>
  files?: Record<string, string>
  pluginFiles?: string[]
  dirs?: string[]
  cwd?: string
  transcript?: string
  proc?: (argv: readonly string[], cwd: string | undefined) => Proc | undefined
  answer?: string
  policy?: Policy
  terms?: { domains: { name: string; pattern: string }[]; problems: string[] }
  slop?: (input: Record<string, unknown>) => { result?: string; isError?: boolean; text?: string } | 'missing'
}

export const HOME = '/home/tester'

/** A domain that sets every rule, so a test can show each one fires. */
export const STRICT_POLICY: Policy = {
  "branch": {
    "pattern": "^(?![a-z]{2,5}-\\d+$)(?!(?:[a-z]+-){2,}(?=[0-9a-f]*\\d)[0-9a-f]{4,12}$)[a-z0-9][a-z0-9._-]*$",
    "release_pattern": "^release/[a-z0-9]+(-[a-z0-9]+)*/\\d+\\.\\d+\\.\\d+$",
    "deny_prefixes": [
      "claude/",
      "claude-",
      "codex/",
      "codex-",
      "gemini/",
      "gemini-",
      "copilot/",
      "copilot-",
      "cursor/",
      "cursor-",
      "agent/",
      "agent-",
      "bot/",
      "bot-",
      "ai/",
      "ai-",
      "assistant/",
      "assistant-"
    ]
  },
  "commit": {
    "ticket_keys": "deny",
    "deny_trailers": [
      "claude-session\\s*:"
    ],
    "style_patterns": [
      {
        "pattern": "[—–]",
        "label": "an em or en dash",
        "message": "Commit message contains an em or en dash. Use a comma, brackets or a hyphen instead."
      },
      {
        "pattern": "measured\\s*\\(",
        "label": "a 'Measured (' line",
        "message": "Commit message contains a 'Measured (' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "verified against",
        "label": "a 'Verified against' line",
        "message": "Commit message contains a 'Verified against' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "all cases pass",
        "label": "an 'all cases pass' line",
        "message": "Commit message contains an 'all cases pass' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "all (?:the )?tests? pass",
        "label": "an 'all tests pass' line",
        "message": "Commit message contains an 'all tests pass' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "(?:tested|verified) manually",
        "label": "a 'tested manually' line",
        "message": "Commit message contains a 'tested manually' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "manually (?:tested|verified)",
        "label": "a 'manually tested' line",
        "message": "Commit message contains a 'manually tested' line. Test reports and measurements go in the chat summary, not the git history."
      },
      {
        "pattern": "\\n\\s*this (?:commit|change|patch|pr)\\b",
        "label": "a \"This commit\" / \"This change\" opener",
        "message": "Commit body carries a \"This commit\" / \"This change\" opener, which restates the diff. Write it for the developer running git blame in two years: what was wrong, why this way, what they would otherwise rediscover. Or drop the body."
      },
      {
        "pattern": "\\n\\s*(?:key |summary of |list of )?(?:changes|files changed|what changed|changes made)\\s*:?\\s*$",
        "label": "a \"Changes:\" heading",
        "message": "Commit body carries a \"Changes:\" heading, which restates the diff. Write it for the developer running git blame in two years: what was wrong, why this way, what they would otherwise rediscover. Or drop the body."
      },
      {
        "pattern": "^\\s*(?:[-*•]|\\d+[.)])\\s+(?:add(?:s|ed)?|updat(?:e|es|ed)|remov(?:e|es|ed)|delet(?:e|es|ed)|renam(?:e|es|ed)|mov(?:e|es|ed)|refactor(?:s|ed)?|fix(?:es|ed)?|chang(?:e|es|ed)|introduc(?:e|es|ed)|implement(?:s|ed)?|creat(?:e|es|ed)|replac(?:e|es|ed)|extract(?:s|ed)?|tweak(?:s|ed)?|adjust(?:s|ed)?|bump(?:s|ed)?|clean(?:s|ed)? up|simplif(?:y|ies|ied))\\b[\\s\\S]*^\\s*(?:[-*•]|\\d+[.)])\\s+(?:add(?:s|ed)?|updat(?:e|es|ed)|remov(?:e|es|ed)|delet(?:e|es|ed)|renam(?:e|es|ed)|mov(?:e|es|ed)|refactor(?:s|ed)?|fix(?:es|ed)?|chang(?:e|es|ed)|introduc(?:e|es|ed)|implement(?:s|ed)?|creat(?:e|es|ed)|replac(?:e|es|ed)|extract(?:s|ed)?|tweak(?:s|ed)?|adjust(?:s|ed)?|bump(?:s|ed)?|clean(?:s|ed)? up|simplif(?:y|ies|ied))\\b",
        "label": "a bullet list of changes",
        "message": "Commit body lists the changes down a bullet list, which restates the diff. Write it for the developer running git blame in two years: what was wrong, why this way, what they would otherwise rediscover. Or drop the body."
      }
    ]
  },
  "merge": {
    "deny_gh_merge": true,
    "reason": "Never merge from an agent: the repo's own rules say when a merge is allowed. Hand the author the exact command instead."
  },
  "push": {
    "lint_command": "node_modules/.bin/eslint",
    "lint_files_glob": "**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"
  },
  "workflow": {
    "required_skill": {
      "plugin": "manage-team-pull-requests@some-marketplace",
      "skill": "ship-changes"
    }
  },
  "checker_tool": "mcp__acme-writing__check"
}

export const fakeIdentity = { name: 'Owner Example', commit_email: 'owner@example.com', work_email: 'owner@work.example.com' }

export function arrange($: any, on: any, host: Host = {}) {
  const ran: string[] = []
  const processes: string[][] = []
  const asked: string[] = []
  const slopCalls: Record<string, unknown>[] = []
  const files: Record<string, string> = { [`${HOME}/.claude/identity.json`]: JSON.stringify(fakeIdentity), ...host.files }
  const dirs = new Set(host.dirs ?? [])
  const env: Record<string, string | undefined> = { HOME, ...host.env }
  on('tool.call', (_: unknown, e: { tool: string; command: string; questions?: { question: string }[] }) => {
    if (e.tool === POLICY_TOOL) {
      if (!host.policy) {
        throw new Error('no tool has that name')
      }
      return { result: JSON.stringify(host.policy), text: 'policy' }
    }
    if (e.tool === 'mcp__fence-work-by-domain__foreign_terms') {
      if (!host.terms) {
        throw new Error('no tool has that name')
      }
      return { result: JSON.stringify(host.terms), text: 'terms' }
    }
    if (e.tool === 'mcp__acme-writing__check') {
      slopCalls.push(e as unknown as Record<string, unknown>)
      const answer = host.slop?.(e as unknown as Record<string, unknown>) ?? { result: '' }
      if (answer === 'missing') {
        throw new Error('no tool has that name')
      }
      return answer
    }
    if (e.tool === 'AskUserQuestion') {
      const question = e.questions?.[0]?.question ?? ''
      asked.push(question)
      return { result: { questions: e.questions, answers: { [question]: host.answer ?? 'Refuse' } }, text: 'answered' }
    }
    ran.push(e.command)
    return { result: 'ran', text: 'ran' }
  })
  on('env.get', (_: unknown, e: { name: string }) => ({ value: env[e.name] }))
  on('session.cwd', () => ({ value: host.cwd ?? '/work/repo' }))
  on('session.info', () => ({ value: { transcriptPath: host.transcript ?? '' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '100' } }))
  on('fs.read', (_: unknown, e: { path: string; offset?: number; length?: number }) => {
    const text = files[e.path]
    return text === undefined ? { deny: 'ENOENT' } : { value: e.length === undefined ? text : text.slice(e.offset ?? 0, (e.offset ?? 0) + e.length) }
  })
  const inPlugin = (path: string) => (host.pluginFiles ?? []).some(suffix => path.endsWith(suffix))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: e.path in files || dirs.has(e.path) || inPlugin(e.path) }))
  on('fs.stat', (_: unknown, e: { path: string; resolve: boolean }) => {
    if (e.path in files) {
      return { value: { kind: 'file', size: files[e.path].length, mtimeMs: 0, isLink: false, realPath: e.resolve ? e.path : undefined } }
    }
    if (dirs.has(e.path)) {
      return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: e.resolve ? e.path : undefined } }
    }
    return { deny: 'ENOENT' }
  })
  on('fs.list', (_: unknown, e: { path: string }) => ({
    value: Object.keys(files)
      .filter(path => path.startsWith(e.path + '/'))
      .map(path => ({ name: path.slice(e.path.length + 1), kind: 'file', size: 0, mtimeMs: 0, isLink: false })),
  }))
  on('process.run', (_: unknown, e: { argv: readonly string[]; init?: { cwd?: string } }) => {
    processes.push([...e.argv])
    const out = host.proc?.(e.argv, e.init?.cwd)
    return { value: { exitCode: out?.exitCode ?? (out ? 0 : 1), stdout: out?.stdout ?? '', stderr: out?.stderr ?? '' } }
  })
  return {
    ran,
    processes,
    slopCalls,
    asked,
    files,
    bash: (command: string, extra: Record<string, unknown> = {}): Promise<{ deny?: string; context?: readonly string[] }> => $.tool.call({ tool: 'Bash', command, ...extra }),
  }
}

export const verdict = (result: { deny?: string }) => (result.deny === undefined ? 'allow' : 'deny')
