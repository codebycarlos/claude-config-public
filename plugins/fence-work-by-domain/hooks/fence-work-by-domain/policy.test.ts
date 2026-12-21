import { expect, test } from 'claude-code/testing'
import { policyOf, readOwnership, readPolicy } from './policy'
import { HOME, ROOT } from './fixture'

const FULL = {
  branch: { pattern: '^a/', release_pattern: '^release/', deny_prefixes: ['wip/'] },
  commit: { ticket_keys: 'deny', deny_trailers: ['^X:'], style_patterns: [{ pattern: '\\.$', label: 'stop', message: 'No full stop.' }], require_critic_stamp: true },
  merge: { deny_gh_merge: true, reason: 'Use the queue.' },
  push: { lint_command: 'bun run lint', lint_files_glob: '**/*.ts' },
  workflow: { required_skill: { plugin: 'flow@acme', skill: 'ship' } },
  checker_tool: 'mcp__acme__check',
}

test('a declaration with no policy gives an empty one', () => {
  expect(policyOf({ folders: ['/x'] })).toEqual({})
  expect(policyOf({ policy: 'nope' })).toEqual({})
})

test('a full policy is read as written', () => {
  expect(policyOf({ policy: FULL })).toEqual(FULL)
})

test('a wrong-typed key adds no rule', () => {
  const policy = policyOf({
    policy: {
      branch: { pattern: 4, deny_prefixes: 'wip/' },
      commit: { ticket_keys: 'maybe', deny_trailers: [1, ''], style_patterns: [{ pattern: 'x' }], require_critic_stamp: 'yes' },
      merge: { deny_gh_merge: 'yes' },
      workflow: { required_skill: { plugin: 'flow@acme' } },
      checker_tool: '',
    },
  })
  expect(policy).toEqual({})
})

test('a partial section keeps only the keys that are set', () => {
  expect(policyOf({ policy: { merge: { reason: 'Why.' }, commit: { ticket_keys: 'allow' } } })).toEqual({ merge: { reason: 'Why.' }, commit: { ticket_keys: 'allow' } })
})

const LIST = `${HOME}/.claude/plugins/installed_plugins.json`

function engine(start: string, domains: Record<string, unknown>, enabled = true) {
  const keys = Object.keys(domains)
  const files: Record<string, string> = {
    [LIST]: JSON.stringify({ plugins: Object.fromEntries(keys.map(k => [`${k}@m`, [{ installPath: `/p/${k}` }]])) }),
    ...Object.fromEntries(keys.map(k => [`/p/${k}/domain.json`, JSON.stringify(domains[k])])),
  }
  return {
    env: { get: async (name: string) => ({ HOME, CLAUDE_PROJECT_DIR: start })[name] },
    session: { cwd: async () => start, root: async () => start },
    settings: { read: async () => Object.fromEntries(keys.map(k => [`${k}@m`, enabled])) },
    fs: {
      read: async (path: string) => {
        if (files[path] === undefined) throw new Error('ENOENT')
        return files[path]
      },
      stat: async (path: string) => {
        return { kind: files[path] === undefined ? 'dir' : 'file', realPath: path }
      },
    },
    process: { run: async () => ({ exitCode: 1, stdout: '', stderr: '' }) },
  }
}

test('the reader returns the policy of the domain that owns the start folder', async () => {
  const $ = engine(`${ROOT}/acme`, {
    acme: { name: 'acme', folders: [`${ROOT}/acme`], policy: { merge: { deny_gh_merge: true } } },
    zeta: { name: 'zeta', folders: [`${ROOT}/zeta`], policy: { checker_tool: 'zeta-check' } },
  })
  expect(await readPolicy($)).toEqual({ merge: { deny_gh_merge: true } })
})

test('the reader returns an empty policy for a session in no domain', async () => {
  const $ = engine(`${ROOT}/other`, { acme: { name: 'acme', folders: [`${ROOT}/acme`], policy: { checker_tool: 'x' } } })
  expect(await readPolicy($)).toEqual({})
})

test('the reader returns an empty policy when nothing is declared or the list cannot be read', async () => {
  expect(await readPolicy(engine(`${ROOT}/acme`, {}))).toEqual({})
  const broken = engine(`${ROOT}/acme`, { acme: { folders: [`${ROOT}/acme`] } })
  broken.fs.read = async () => {
    throw new Error('ENOENT')
  }
  expect(await readPolicy(broken)).toEqual({})
})

const LISTED = { acme: { name: 'acme', folders: [`${ROOT}/acme`], plugins: ['tool@m'] }, zeta: { name: 'zeta', folders: [`${ROOT}/zeta`] } }

test('a plugin the owning domain lists is owned', async () => {
  expect(await readOwnership(engine(`${ROOT}/acme`, LISTED), 'tool@m')).toEqual({ declared: true, owned: true })
})

test('a plugin another domain lists is declared and not owned, in another domain and in no domain', async () => {
  expect(await readOwnership(engine(`${ROOT}/zeta`, LISTED), 'tool@m')).toEqual({ declared: true, owned: false })
  expect(await readOwnership(engine(`${ROOT}/other`, LISTED), 'tool@m')).toEqual({ declared: true, owned: false })
})

test('a plugin no domain lists is not declared', async () => {
  expect(await readOwnership(engine(`${ROOT}/acme`, LISTED), 'free@m')).toEqual({ declared: false, owned: false })
  expect(await readOwnership(engine(`${ROOT}/acme`, {}), 'tool@m')).toEqual({ declared: false, owned: false })
})
