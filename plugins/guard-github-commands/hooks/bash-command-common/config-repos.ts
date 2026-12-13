/**
 * The author's config repos, found from the marketplaces `settings.json` registers: a directory
 * marketplace whose path ends in `/plugins` belongs to the repo above it. Nothing here names a repo.
 */
export async function configRepos(
  home: string,
  read: (path: string) => Promise<string | null>,
  resolve: (dir: string) => Promise<string | undefined> = async dir => dir,
): Promise<string[]> {
  const text = await read(`${home}/.claude/settings.json`)
  if (!text) {
    return []
  }
  let markets: unknown
  try {
    markets = (JSON.parse(text) as { extraKnownMarketplaces?: unknown }).extraKnownMarketplaces
  } catch {
    return []
  }
  const repos = new Set<string>()
  for (const entry of Object.values((markets ?? {}) as Record<string, { source?: { source?: string; path?: string } }>)) {
    const raw = entry?.source?.source === 'directory' ? entry.source.path : undefined
    const path = raw?.replace(/^~(?=\/)/, home).replace(/\/+$/, '')
    if (!path?.endsWith('/plugins')) {
      continue
    }
    const top = await resolve(path.slice(0, -'/plugins'.length))
    if (top) {
      repos.add(top.replace(/\/+$/, ''))
    }
  }
  return [...repos]
}
