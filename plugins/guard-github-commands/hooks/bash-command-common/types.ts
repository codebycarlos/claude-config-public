import type { Policy } from './policy'

export type Run = { exitCode: number; stdout: string; stderr: string }

export type Ctx = {
  command: string
  cwd: string
  home: string
  pluginRoot: string
  runInBackground: boolean
  timeout: number
  agentId: string | undefined
  words: string[] | null
  raw: string[] | null
  env: Record<string, string | undefined>
  git: (dir: string, ...args: string[]) => Promise<string | null>
  run: (argv: readonly string[], init?: { cwd?: string; timeoutMs?: number; stdin?: string }) => Promise<Run | null>
  callTool: (input: Record<string, unknown>) => Promise<any>
  read: (path: string, options?: { offset?: number; length?: number }) => Promise<string | null>
  isFile: (path: string) => Promise<boolean>
  isDir: (path: string) => Promise<boolean>
  exists: (path: string) => Promise<boolean>
  size: (path: string) => Promise<number>
  list: (path: string) => Promise<string[]>
  realpath: (path: string) => Promise<string | undefined>
  identity: () => Promise<Record<string, string>>
  policy: () => Promise<Policy>
  identityPath: () => string
  transcriptPath: () => Promise<string>
  callerPid: () => Promise<number | undefined>
}

export type Outcome = { deny: string } | { note: string } | { rewrite: string; note: string } | undefined

export type Check = (ctx: Ctx) => Promise<Outcome> | Outcome
