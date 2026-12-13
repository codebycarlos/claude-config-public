export type RulesKind = 'diff' | 'command' | 'ticket'

export type RulesTokenType = 'glob' | 'diff-regex' | 'cmd' | 'ticket-label' | 'ticket-project' | 'ticket-area' | 'ticket-type' | 'always' | 'none'

export type RulesIndexRow = { file: string; tokens: string[] }

export type RulesPack = {
  name: string
  root: string
  indexes: Partial<Record<RulesKind, RulesIndexRow[]>>
}

export type RulesDiffSubject = { files: Record<string, string>; pathsOnly?: boolean; codeSuffixes?: string[] }
export type RulesCommandSubject = { command: string }
export type RulesTicketSubject = { labels?: string[]; project?: string; area?: string; type?: string }

export type RulesSubject = RulesDiffSubject | RulesCommandSubject | RulesTicketSubject

export type RulesMatch = {
  kind: RulesKind
  file: string
  token: string
  unchecked?: boolean
}

export type RulesErrorCode = 'missing-pack' | 'bad-manifest' | 'bad-index' | 'unknown-kind' | 'bad-installed' | 'missing-rule-file'

export type RulesPackRef = { id: string; name: string; installPath: string }

export type RulesDiscoverArgs = {
  installed: unknown
  enabled: Record<string, boolean | undefined>
  dependencies: unknown[]
  names?: string[]
  marketplace?: string
}

export type Rules = {
  diffFiles: (input: { output: string; nameOnly?: boolean }) => Promise<Record<string, string>>
  loadPack: (input: { root: string; manifest?: string }) => Promise<RulesPack>
  match: (input: { pack: RulesPack; kind: RulesKind; subject: RulesSubject }) => Promise<RulesMatch[]>
  unread: (input: { matches: RulesMatch[]; readLog: Record<string, number>; modified: Record<string, number | undefined> }) => Promise<RulesMatch[]>
  discover: (input: RulesDiscoverArgs) => Promise<{ refs: RulesPackRef[]; problems: string[] }>
}

declare module 'claude-code' {
  interface EngineInterface {
    rules: Rules
  }
}
