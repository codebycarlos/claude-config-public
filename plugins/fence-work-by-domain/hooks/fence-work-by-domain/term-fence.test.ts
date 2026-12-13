import { expect, test } from 'claude-code/testing'
import { SPEC } from './cases'
import { ROOT, fixtureIo, withRoot } from './fixture'
import { load, otherOf, verdict } from './guard'

// Two made-up domains: acme (the session's own) and zeta. Text carrying zeta's terms is warned about
// for any target zeta does not own, and acme's terms the same way from a zeta session. The other
// domain reaches the guard as a declaration seen from outside (`otherOf`).
const spec = JSON.parse(withRoot(JSON.stringify(SPEC)))
const ZETA = { terms: ['\\bzeta\\b', '\\bZ-\\d+'], folders: [`${ROOT}/zeta`], repos: ['zeta-org/*'] }
const ACME = { terms: ['\\bacme\\b', '\\bAC-\\d+'], folders: [`${ROOT}/acme`], repos: ['acme-org/*'] }

async function acmeSession(command: string, where = 'acme') {
  const io = fixtureIo()
  const domain = await load(io, { ...spec, terms: ['\\bacme\\b'] }, [await otherOf(io, 'zeta', ZETA)])
  return verdict(domain, io, { tool: 'Bash', input: { command }, start: `${ROOT}/acme`, cwd: `${ROOT}/${where}` })
}

async function zetaSession(command: string, where = 'zeta') {
  const io = fixtureIo()
  const domain = await load(
    io,
    { folders: [`${ROOT}/zeta`], scratch: [`${ROOT}/scratch`], repos: ['zeta-org/*'], terms: ZETA.terms },
    [await otherOf(io, 'acme', ACME)],
  )
  return verdict(domain, io, { tool: 'Bash', input: { command }, start: `${ROOT}/zeta`, cwd: `${ROOT}/${where}` })
}

test('a commit carrying another domain term carries a warning in the session domain repo', async () => {
  expect(await acmeSession('git commit -m "fix Z-12 login"')).toBe(true)
})

test('a commit carrying another domain term carries a warning in a repo no domain owns', async () => {
  expect(await acmeSession('git commit -m "zeta rollout"', 'other')).toBe(true)
})

test('a commit with a neutral message goes through the domain repo', async () => {
  expect(await acmeSession('git commit -m "fix the login redirect"')).toBe(false)
})

test('a commit carrying a domain own term goes into the domain own repo', async () => {
  expect(await zetaSession('git commit -m "zeta rollout Z-9"')).toBe(false)
})

test('a commit carrying the first domain term carries a warning in the other domain repo', async () => {
  expect(await zetaSession('git commit -m "AC-4 follow-up"')).toBe(true)
})

test('a pull request title or body with another domain term carries a warning', async () => {
  expect(await acmeSession('gh pr create --title "Z-3: add export" --repo acme-org/app')).toBe(true)
  expect(await acmeSession('gh pr create --title "add export" --body "for zeta" --repo acme-org/app')).toBe(true)
  expect(await acmeSession('gh pr create --title "add export" --body "done" --repo acme-org/app')).toBe(false)
})

test('a pull request text with another domain term carries a warning when the repo cannot be told', async () => {
  expect(await acmeSession('gh pr create --title "Z-3: add export"', 'other')).toBe(true)
})

test('a branch or tag name with another domain term carries a warning', async () => {
  expect(await acmeSession('git checkout -b zeta-fix')).toBe(true)
  expect(await acmeSession('git switch -c Z-9-login')).toBe(true)
  expect(await acmeSession('git branch zeta-spike')).toBe(true)
  expect(await acmeSession('git tag zeta-1.0')).toBe(true)
  expect(await acmeSession('git push origin zeta-fix')).toBe(true)
})

test('a neutral branch name and a plain checkout carry no warning', async () => {
  expect(await acmeSession('git checkout -b fix-login-redirect')).toBe(false)
  expect(await acmeSession('git push origin fix-login-redirect')).toBe(false)
  expect(await acmeSession('git checkout main')).toBe(false)
})

test('a domain with no other domains declared warns about nothing extra', async () => {
  const io = fixtureIo()
  const domain = await load(io, { ...spec, terms: ['\\bacme\\b'] })
  const payload = { tool: 'Bash', input: { command: 'git commit -m "zeta rollout"' }, start: `${ROOT}/acme`, cwd: `${ROOT}/acme` }
  expect(await verdict(domain, io, payload)).toBe(false)
})
