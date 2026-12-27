import { discover } from './domains'
import { repoIn, termPattern } from './guard'

type Engine = any

export type ForeignTerms = { domains: { name: string; pattern: string }[]; problems: string[] }

/** One case-insensitive pattern per domain that does not own the repo (`owner/name`): the words that stay out of it. */
export async function readForeignTerms($: Engine, repo: string): Promise<ForeignTerms> {
  const found = await discover($)
  const problems = [...found.problems, ...(found.failure ? [found.failure] : [])]
  const domains: ForeignTerms['domains'] = []
  for (const { name, data, shared } of found.declarations) {
    const repos = (Array.isArray(data.repos) ? data.repos : []).filter((r): r is string => typeof r === 'string').map(r => r.toLowerCase())
    const pattern = shared || repoIn(repo, repos) ? undefined : termPattern(data.terms)?.source
    if (pattern) domains.push({ name, pattern })
  }
  return { domains, problems }
}
