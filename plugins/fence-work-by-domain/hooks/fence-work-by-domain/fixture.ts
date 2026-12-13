// An in-memory machine for the guard tests: the folders and git repos the cases name, so a test
// needs neither a disk nor a git binary. `@ROOT@` in a case stands for ROOT.

import { dirname, normpath } from './posix'
import type { Io } from './guard'

export const ROOT = '/fixture'
export const HOME = '/home/tester'

type Repo = { common: string; remote: string }

const FOLDERS = ['/', ROOT, HOME, `${ROOT}/acme`, `${ROOT}/other`, `${ROOT}/scratch`, `${ROOT}/elsewhere`, `${ROOT}/acme-wt`, `${ROOT}/setup`, `${ROOT}/zeta`]
const REPOS: Record<string, Repo> = {
  [`${ROOT}/acme`]: { common: `${ROOT}/acme/.git`, remote: 'git@github.com:acme-org/app.git' },
  [`${ROOT}/zeta`]: { common: `${ROOT}/zeta/.git`, remote: 'git@github.com:zeta-org/app.git' },
  [`${ROOT}/elsewhere`]: { common: `${ROOT}/elsewhere/.git`, remote: 'https://github.com/acme-org/tools.git' },
  // A worktree of acme: its common git folder and its origin are acme's.
  [`${ROOT}/acme-wt`]: { common: `${ROOT}/acme/.git`, remote: 'git@github.com:acme-org/app.git' },
}

export const withRoot = (text: string): string => text.replaceAll('@ROOT@', ROOT)

export function fixtureIo(): Io {
  const folders = new Set(FOLDERS)
  const repoOf = (path: string): Repo | undefined => {
    let at = path
    for (;;) {
      if (REPOS[at]) return REPOS[at]
      const up = dirname(at)
      if (up === at || up === '') return undefined
      at = up
    }
  }
  return {
    cwd: `${ROOT}/acme`,
    home: HOME,
    env: { HOME, GUARD_TEST_SCRATCH: `${ROOT}/scratch` },
    foldCase: false,
    realpath: async path => normpath(path),
    isDir: async path => folders.has(normpath(path)),
    git: async (path, args) => {
      if (!folders.has(normpath(path))) return null
      const repo = repoOf(normpath(path))
      if (!repo) return null
      const key = args.join(' ')
      if (key === 'rev-parse --path-format=absolute --git-common-dir') return repo.common + '\n'
      if (key === 'remote get-url origin') return repo.remote + '\n'
      if (key === 'diff --cached -U0') return ''
      return null
    },
    readText: async () => '',
  }
}
