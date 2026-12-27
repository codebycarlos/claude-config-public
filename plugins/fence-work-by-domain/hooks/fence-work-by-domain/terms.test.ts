import { expect, test } from 'claude-code/testing'
import { readForeignTerms } from './terms'

const LIST = '/home/tester/.claude/plugins/installed_plugins.json'

function engine(domains: Record<string, unknown>) {
  const keys = Object.keys(domains)
  const files: Record<string, string> = {
    [LIST]: JSON.stringify({ plugins: Object.fromEntries(keys.map(k => [`${k}@m`, [{ installPath: `/p/${k}` }]])) }),
    ...Object.fromEntries(keys.map(k => [`/p/${k}/domain.json`, typeof domains[k] === 'string' ? domains[k] : JSON.stringify(domains[k])])),
  }
  return {
    env: { get: async (name: string) => (name === 'HOME' ? '/home/tester' : undefined) },
    settings: { read: async () => Object.fromEntries(keys.map(k => [`${k}@m`, true])) },
    fs: {
      read: async (path: string) => files[path] ?? Promise.reject(new Error('ENOENT')),
      stat: async (path: string) => ({ kind: 'file', realPath: path }),
    },
  }
}

const ACME = { name: 'acme', folders: ['/acme'], repos: ['Acme-Org/*'], terms: ['acme', '\\bAC-\\d+'] }
const ZETA = { name: 'zeta', folders: ['/zeta'], repos: ['zeta-org/*'], terms: ['zeta'] }

test('a repo no domain owns hears the words of every domain', async () => {
  const { domains, problems } = await readForeignTerms(engine({ a: ACME, z: ZETA }), 'me/public')
  expect(domains.map(d => d.name)).toEqual(['acme', 'zeta'])
  expect(problems).toEqual([])
  const pattern = new RegExp(domains[0]!.pattern, 'i')
  expect(['the ACME app', 'see ac-12'].every(text => pattern.test(text))).toBe(true)
  expect(pattern.test('pacmen')).toBe(false)
})

test('a domain keeps its own words in its own repo', async () => {
  const { domains } = await readForeignTerms(engine({ a: ACME, z: ZETA }), 'acme-org/app')
  expect(domains.map(d => d.name)).toEqual(['zeta'])
})

test('a declaration that cannot be read is reported', async () => {
  const { domains, problems } = await readForeignTerms(engine({ a: '{', z: ZETA }), 'me/public')
  expect(domains.map(d => d.name)).toEqual(['zeta'])
  expect(problems.length).toBe(1)
})
