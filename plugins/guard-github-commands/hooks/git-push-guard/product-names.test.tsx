import { expect, test } from 'claude-code/testing'
import { arrange, HOME, verdict, type Proc } from '../bash-command-common/testing'

const REPO = `${HOME}/setup`
const files = { [`${HOME}/.claude/settings.json`]: JSON.stringify({ extraKnownMarketplaces: { mine: { source: { source: 'directory', path: `${REPO}/plugins` } } } }) }
const terms = { domains: [{ name: 'acme', pattern: '(?<![A-Za-z0-9])(?:acme|\\bAC-\\d+)(?![A-Za-z0-9])' }], problems: [] as string[] }

const commit = (message: string, patch = '') => `\u0001abc1234\n${message}\n\u0002\n${patch}`
const added = (line: string) => `diff --git a/x.md b/x.md\n--- a/x.md\n+++ b/x.md\n@@ -3,0 +4,2 @@\n+plain\n+${line}\n`

function proc(log: string | null, visibility = 'PUBLIC', top = REPO, url = 'git@github.com:me/setup.git') {
  return (argv: readonly string[]): Proc | undefined => {
    if (argv[0] === 'gh') {
      return argv[1] === 'repo' && visibility ? { stdout: visibility } : { exitCode: 1 }
    }
    const args = argv.slice(3)
    if (argv[2] === REPO && args[0] === 'remote') {
      return { stdout: 'https://github.com/Me/setup' }
    }
    if (args[0] === 'log' && args.includes('-p')) {
      return log === null ? { exitCode: 1 } : { stdout: log }
    }
    const answers: Record<string, string> = { 'rev-parse --show-toplevel': top, 'remote get-url --push origin': url, 'symbolic-ref --short -q HEAD': 'main' }
    const found = answers[args.join(' ')]
    return found === undefined ? { exitCode: 1 } : { stdout: found }
  }
}

const NEW_FILE = 'diff --git a/acme.md b/acme.md\nnew file mode 100644\n--- /dev/null\n+++ b/acme.md\n@@ -0,0 +1 @@\n+hello\n'
const HITS: [string, string, RegExp][] = [
  ['a new line', commit('fix', added('the Acme app')), /"Acme" in x\.md:5 \(abc1234\)/],
  ['a message', commit('fix AC-12'), /"AC-12" in the message of abc1234/],
  ['a file name', commit('fix', NEW_FILE), /the file name acme\.md/],
]
for (const [place, log, where] of HITS) {
  test(`a product name in ${place} stops the push and says where`, async ($, on) => {
    const { bash, ran } = arrange($, on, { proc: proc(log), files, terms, cwd: REPO })
    const result = await bash('git push origin main')
    expect(result.deny).toMatch(where)
    expect(ran).toEqual([])
  })
}

test('a removed or ordinary line passes', async ($, on) => {
  const log = commit('fix', 'diff --git a/acme.md b/acme.md\n--- a/acme.md\n+++ b/acme.md\n@@ -1 +1 @@\n-the acme app\n+the pacmen app\n')
  const { bash } = arrange($, on, { proc: proc(log), files, terms, cwd: REPO })
  expect(verdict(await bash('git push'))).toBe('allow')
})

const PASSES = {
  'a private repo': { proc: proc(commit('acme'), 'PRIVATE'), terms },
  'a repo that is not a setup repo': { proc: proc(commit('acme'), 'PUBLIC', '/elsewhere', 'git@github.com:me/other.git'), terms },
  'a machine with no domain plugin': { proc: proc(commit('acme')) },
}
for (const [label, host] of Object.entries(PASSES)) {
  test(`${label} passes`, async ($, on) => {
    const { bash } = arrange($, on, { ...host, files, cwd: '/elsewhere' })
    expect(verdict(await bash('git push origin main'))).toBe('allow')
  })
}

test('a second clone of a setup repo is checked too', async ($, on) => {
  const { bash } = arrange($, on, { proc: proc(commit('acme'), 'PUBLIC', '/elsewhere'), files, terms, cwd: '/elsewhere' })
  expect((await bash('git push origin main')).deny).toMatch(/is public/)
})

test('a repo whose visibility cannot be read is treated as public', async ($, on) => {
  const { bash } = arrange($, on, { proc: proc(commit('acme'), ''), files, terms, cwd: REPO })
  expect((await bash('git push origin main')).deny).toMatch(/may be public/)
})

test('the switch in front of the push lets it through', async ($, on) => {
  const { bash } = arrange($, on, { proc: proc(commit('acme')), files, terms, cwd: REPO })
  expect(verdict(await bash('CLAUDE_ALLOW_PRODUCT_NAMES=1 git push origin main'))).toBe('allow')
})

test('new commits that cannot be read carry a note', async ($, on) => {
  const { bash } = arrange($, on, { proc: proc(null), files, terms, cwd: REPO })
  expect((await bash('git push origin main')).context?.join(' ')).toMatch(/could not be read/)
})

test('a declaration that cannot be read carries a note', async ($, on) => {
  const { bash } = arrange($, on, { proc: proc(commit('fine')), files, terms: { ...terms, problems: ['zeta: broken'] }, cwd: REPO })
  expect((await bash('git push origin main')).context?.join(' ')).toMatch(/zeta: broken/)
})
