import { configRepos } from '../../bash-command-common/config-repos'
import { compile } from '../../bash-command-common/policy'
import { currentBranch, git, type Host, type Target } from './rules'

export const TERMS_TOOL = 'mcp__fence-work-by-domain__foreign_terms'
const MAX_COMMITS = 300
const MAX_SHOWN = 5
const COMMIT_MARK = '\u0001'
const PATCH_MARK = '\u0002'

type Outcome = { deny: string } | { note: string } | undefined
type Terms = { domains: { name: string; pattern: string }[]; problems: string[] }

async function foreignTerms(host: Host, repo: string): Promise<Terms | undefined> {
  try {
    const answer = await host.callTool({ tool: TERMS_TOOL, repo })
    const terms = JSON.parse(String(answer?.result)) as Partial<Terms>
    return { domains: terms.domains ?? [], problems: terms.problems ?? [] }
  } catch {
    return undefined
  }
}

/** Each new line of the unpushed commits, with where it is: commit messages, added lines and new file names. */
export function* newLines(log: string): Generator<{ where: string; text: string }> {
  for (const commit of log.split(COMMIT_MARK).slice(1)) {
    const [head, patch = ''] = commit.split(PATCH_MARK)
    const [sha, ...message] = head.split('\n')
    for (const text of message) {
      yield { where: `the message of ${sha}`, text }
    }
    let file = ''
    let line = 0
    let inHunk = false
    let isNew = false
    for (const text of patch.split('\n')) {
      const hunk = /^@@ -\S+ \+(\d+)/.exec(text)
      if (hunk) {
        line = Number(hunk[1])
        inHunk = true
      } else if (text.startsWith('diff --git ')) {
        inHunk = false
        isNew = false
      } else if (inHunk && text.startsWith('+')) {
        yield { where: `${file}:${line} (${sha})`, text: text.slice(1) }
        line += 1
      } else if (!inHunk) {
        isNew ||= text.startsWith('new file') || text.startsWith('rename to ')
        file = text.startsWith('+++ b/') ? text.slice(6) : file
        const name = text.startsWith('rename to ') ? text.slice(10) : isNew && text.startsWith('+++ b/') ? file : undefined
        if (name) {
          yield { where: `the file name ${name} (${sha})`, text: name }
        }
      }
    }
  }
}

function repoOf(url: string): string | undefined {
  return /[/:]([^/:]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)?.[1]?.toLowerCase()
}

/** Whether the checkout is one of the setup repos, or a worktree or second clone that pushes to one. */
async function isSetupRepo(host: Host, top: string, repo: string | undefined): Promise<boolean> {
  const setups = await configRepos(host.home, path => host.read(path))
  if (setups.includes(top)) {
    return true
  }
  for (const setup of setups) {
    const url = await git(host, setup, 'remote', 'get-url', '--push', 'origin')
    if (url && repo && repoOf(url) === repo) {
      return true
    }
  }
  return false
}

/** Refuses a push that would put another domain's product names into a public setup repo. */
export async function productNamePush(host: Host, dir: string, remote: string, targets: Target[]): Promise<Outcome> {
  const top = (await git(host, dir, 'rev-parse', '--show-toplevel'))?.replace(/\/+$/, '')
  if (!top) {
    return undefined
  }
  const url = await git(host, dir, 'remote', 'get-url', '--push', remote)
  const repo = repoOf(url ?? remote)
  if (!(await isSetupRepo(host, top, repo))) {
    return undefined
  }
  const terms = repo ? await foreignTerms(host, repo) : undefined
  if (!repo || !terms) {
    return undefined
  }
  const patterns = terms.domains.map(domain => compile(domain.pattern, 'i')).filter((p): p is RegExp => p !== undefined)
  const current = targets.length ? undefined : await currentBranch(host, dir)
  const locals = targets.length ? targets.map(([local]) => local) : current ? [current] : []
  const hits = new Set<string>()
  for (const local of locals) {
    const log = await git(host, dir, 'log', `--max-count=${MAX_COMMITS}`, '--no-color', '--no-ext-diff', '-p', '-U0', '--format=%x01%h%n%B%x02', local, '--not', url === null ? '--remotes' : `--remotes=${remote}`)
    if (log === null) {
      return { note: `The new commits on ${local} could not be read, so nothing checked them for product names.` }
    }
    for (const { where, text } of newLines(log)) {
      const found = patterns.map(pattern => pattern.exec(text)?.[0]).find(Boolean)
      if (found) {
        hits.add(`"${found}" in ${where}`)
      }
    }
  }
  if (hits.size === 0) {
    return terms.problems.length ? { note: `Some product names were not checked before this push: ${terms.problems.join('; ')}` } : undefined
  }
  const answer = await host.run(['gh', 'repo', 'view', repo, '--json', 'visibility', '-q', '.visibility'], { cwd: dir, timeoutMs: 20000 })
  const visibility = answer?.exitCode === 0 ? answer.stdout.trim() : ''
  if (visibility === 'PRIVATE' || visibility === 'INTERNAL') {
    return undefined
  }
  const shown = [...hits].slice(0, MAX_SHOWN).join(', ')
  const more = hits.size > MAX_SHOWN ? ` and ${hits.size - MAX_SHOWN} more` : ''
  return {
    deny: `Nothing was pushed. ${repo} ${visibility ? 'is public' : 'may be public (GitHub did not say)'}, and these new commits name another domain's product: ${shown}${more}. Reword each one in the commit that adds it, since a later fix leaves it in the history, then push again. If the word is meant in its ordinary sense, put CLAUDE_ALLOW_PRODUCT_NAMES=1 in front of the push.`,
  }
}
