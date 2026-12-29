import { expect, test } from 'claude-code/testing'
import { arrange, verdict, type Proc, STRICT_POLICY } from '../bash-command-common/testing'
import { register } from './register'
import { exportedNames } from './lib/parse'
import { pushTargets } from './lib/parse'

const ROOT = '/work/repo'
const TIP = 'a'.repeat(40)
const OLD = 'b'.repeat(40)
const TRUNK = 'c'.repeat(40)
const REAL = 'd'.repeat(40)
const INVENTED = 'd'.repeat(10) + '0'.repeat(30)

type Answers = Record<string, string | Proc>

function world(answers: Answers = {}, login = 'me') {
  return (argv: readonly string[]): Proc | undefined => {
    if (argv[0] === 'gh') {
      const key = argv.join(' ')
      if (key === 'gh api user -q .login') {
        return { stdout: login }
      }
      const found = Object.entries(answers).find(([prefix]) => key.startsWith(`gh ${prefix}`))
      return found ? (typeof found[1] === 'string' ? { stdout: found[1] } : found[1]) : { exitCode: 1 }
    }
    const key = argv.slice(argv.indexOf('-C') + 2).join(' ')
    const found = answers[key]
    if (found === undefined) {
      return { exitCode: 1 }
    }
    return typeof found === 'string' ? { stdout: found } : found
  }
}

const theirs = { 'remote get-url --push origin': 'git@github.com:somebody-else/thing.git' }
const mine = { 'remote get-url --push origin': 'git@github.com:me/thing.git' }

test('read-only commands pass', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(), cwd: ROOT })
  expect(verdict(await bash('gh pr view 123'))).toBe('allow')
  expect(verdict(await bash('git push --dry-run origin HEAD'))).toBe('allow')
  expect(verdict(await bash('git push -n origin HEAD'))).toBe('allow')
  expect(verdict(await bash('echo hello'))).toBe('allow')
})

test('gh pr merge is refused in a repo that is not the author’s own', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  const result = await bash('gh pr merge 123 --squash')
  expect(result.deny).toMatch(/^Never merge from an agent/)
})

test('gh pr merge is refused when the remote cannot be read', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(), cwd: ROOT })
  expect(verdict(await bash('gh pr merge 123 --squash'))).toBe('deny')
})

test('gh pr merge with a repo flag is still a merge', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash('gh -R some/repo pr merge 123'))).toBe('deny')
})

test('gh pr merge passes in the author’s own repo', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(mine), cwd: ROOT })
  expect(verdict(await bash('gh pr merge 123 --squash'))).toBe('allow')
})

test('gh pr merge passes with CLAUDE_OWN_REPO in the environment', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT, env: { CLAUDE_OWN_REPO: '1' } })
  expect(verdict(await bash('gh pr merge 123 --squash'))).toBe('allow')
})

test('an override typed before the command counts like one in the environment', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash('CLAUDE_ALLOW_MERGE=1 gh pr merge 123 --squash'))).toBe('allow')
})

test('a merge in a later command is found', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash('echo done && gh pr merge 5'))).toBe('deny')
})

const leaseOn = (sha: string) => `push --force-with-lease=feature:${sha} origin HEAD:feature`

test('a push naming a hash the repo does not hold is refused', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world({ ...theirs, [`cat-file -e ${REAL.slice(0, 10)}^{commit}`]: '' }), cwd: ROOT })
  const full = await bash(`git push --force-with-lease=feature:${REAL.slice(0, 10)} origin ${INVENTED}:refs/heads/feature`)
  expect(full.deny).toMatch(new RegExp(`^\`${INVENTED}\` is not a commit this repo holds`))
  const lease = await bash(`git ${leaseOn(INVENTED)}`)
  expect(lease.deny).toMatch(/is not a commit this repo holds/)
})

test('a push naming a hash the repo holds passes the hash check', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world({ ...theirs, [`cat-file -e ${REAL}^{commit}`]: '' }), cwd: ROOT, env: { CLAUDE_ALLOW_EMPTYING_PUSH: '1' } })
  expect(verdict(await bash(`git push origin ${REAL}:feature`))).toBe('allow')
})

test('the hash check is silenced by its override', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash(`CLAUDE_ALLOW_UNCHECKED_HASH=1 git ${leaseOn(INVENTED)}`))).toBe('allow')
})

test('git -C picks the directory the hash is checked in', async ($, on) => {
  const { bash, processes } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT })
  await bash(`git -C /other/repo push origin ${INVENTED}:feature`)
  expect(processes.find(argv => argv.includes('cat-file'))?.slice(0, 3)).toEqual(['git', '-C', '/other/repo'])
})

const trunkAnswers: Answers = {
  ...theirs,
  'rev-parse --verify --quiet main': TRUNK,
  'rev-parse --verify --quiet origin/main': TRUNK,
}

test('a force push of the trunk commit to another branch is refused', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({ ...trunkAnswers, 'rev-parse --verify --quiet feature': TRUNK }),
    cwd: ROOT,
  })
  const result = await bash('git push --force-with-lease origin feature:feature')
  expect(result.deny).toMatch(/points at the trunk commit/)
})

test('a forced tag push of the trunk commit is not an emptying push', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({
      ...trunkAnswers,
      'rev-parse --verify --quiet refs/tags/v1': TRUNK,
      'rev-parse --symbolic-full-name refs/tags/v1': 'refs/tags/v1',
    }),
    cwd: ROOT,
  })
  expect(verdict(await bash('git push -f origin refs/tags/v1'))).toBe('allow')
})

test('a plain push of the trunk commit is not an emptying push', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({ ...trunkAnswers, 'rev-parse --verify --quiet feature': TRUNK }),
    cwd: ROOT,
  })
  expect(verdict(await bash('git push origin feature:feature'))).toBe('allow')
})

test('a force push that leaves a branch with no commits over its base is refused', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({
      ...trunkAnswers,
      'rev-parse --verify --quiet feature': TIP,
      'rev-parse --verify --quiet origin/feature': OLD,
      'rev-list --count origin/feature..feature': '0',
      'rev-list --count feature..origin/feature': '2',
      [`rev-list --count ${TRUNK}..feature`]: '0',
    }),
    cwd: ROOT,
  })
  const result = await bash('git push --force origin feature:feature')
  expect(result.deny).toMatch(/has no commits over the trunk/)
})

test('a force push that only drops commits off the top passes', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({
      ...trunkAnswers,
      'rev-parse --verify --quiet feature': TIP,
      'rev-parse --verify --quiet origin/feature': OLD,
      'rev-list --count origin/feature..feature': '0',
      'rev-list --count feature..origin/feature': '2',
      [`rev-list --count ${TRUNK}..feature`]: '3',
    }),
    cwd: ROOT,
  })
  expect(verdict(await bash('git push --force origin feature:feature'))).toBe('allow')
})

test('the emptying-push check is silenced by its override', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({ ...trunkAnswers, 'rev-parse --verify --quiet feature': TRUNK }),
    cwd: ROOT,
  })
  expect(verdict(await bash('CLAUDE_ALLOW_EMPTYING_PUSH=1 git push --force origin feature:feature'))).toBe('allow')
})

const leaking: Answers = {
  ...theirs,
  'rev-parse --show-toplevel': ROOT,
  'config user.name': 'Someone',
  'rev-list --max-count=40 --author=Someone feature --not --remotes=origin': 'e'.repeat(40),
  ['log -1 --format=%B ' + 'e'.repeat(40)]: 'f\n\nThe saga stays put: §10.1 puts sagas elsewhere.',
}

const HIT = "bare section reference: '§10.1' in 'x'"

test('a push is refused when a new commit message names the private setup', async ($, on) => {
  const { bash, slopCalls } = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT, slop: () => ({ result: HIT }) })
  const result = await bash('git push origin feature')
  expect(result.deny).toMatch(/^Commit eeeeeeeeee names the private setup in its message \(bare section reference/)
  expect(slopCalls[0]).toMatchObject({ mode: 'outward', text: 'f\n\nThe saga stays put: §10.1 puts sagas elsewhere.' })
})

test('a push is refused when the slopcheck tool is missing', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT, slop: () => 'missing' })
  const result = await bash('git push origin feature')
  expect(result.deny).toMatch(/^The acme-writing plugin is missing or disabled/)
  expect(result.deny).toMatch(/CLAUDE_ALLOW_LEAKING_PUSH=1/)
})

test('a push is refused when the slopcheck probe errors', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT, slop: () => ({ isError: true, result: 'Error: x', text: 'probe failed' }) })
  expect((await bash('git push origin feature')).deny).toMatch(/^check failed: probe failed/)
})

test('a push with a clean commit message passes', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT })
  expect(verdict(await bash('git push origin feature'))).toBe('allow')
})

test('the leak check is skipped in the author’s own repo session and by its override', async ($, on) => {
  const owned = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT, env: { CLAUDE_OWN_REPO: '1' }, slop: () => ({ result: HIT }) })
  expect(verdict(await owned.bash('git push origin feature'))).toBe('allow')
})

test('the leak check is silenced by its override', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(leaking), cwd: ROOT, slop: () => ({ result: HIT }) })
  expect(verdict(await bash('CLAUDE_ALLOW_LEAKING_PUSH=1 git push origin feature'))).toBe('allow')
})

test('the leak check skips the setup repos themselves', async ($, on) => {
  const files = { '/home/tester/.claude/settings.json': JSON.stringify({ extraKnownMarketplaces: { setup: { source: { source: 'directory', path: '/home/tester/Code/setup/plugins' } } } }) }
  const { bash } = arrange($, on, { policy: STRICT_POLICY, files, proc: world({ ...leaking, 'rev-parse --show-toplevel': '/home/tester/Code/setup' }), cwd: ROOT, slop: () => ({ result: HIT }) })
  expect(verdict(await bash('git push origin feature'))).toBe('allow')
})

test('the leak check still runs in a repo that is not a registered setup repo', async ($, on) => {
  const files = { '/home/tester/.claude/settings.json': JSON.stringify({ extraKnownMarketplaces: { setup: { source: { source: 'directory', path: '/home/tester/Code/setup/plugins' } } } }) }
  const { bash } = arrange($, on, { policy: STRICT_POLICY, files, proc: world({ ...leaking, 'rev-parse --show-toplevel': '/home/tester/Code/other' }), cwd: ROOT, slop: () => ({ result: HIT }) })
  expect(verdict(await bash('git push origin feature'))).not.toBe('allow')
})

const stranding: Answers = {
  ...theirs,
  'rev-parse --verify -q origin/feature': OLD,
  'diff --no-ext-diff origin/feature feature': '-export const gone = 1\n+export const kept = 2',
  'pr list --base feature': JSON.stringify([{ number: 9, headRefName: 'above' }]),
  'rev-parse --verify -q origin/above': TIP,
  'diff --no-ext-diff --name-only origin/feature origin/above': 'src/use.ts',
  'grep -l -w -F -e gone origin/above -- src/use.ts': 'origin/above:src/use.ts',
}

test('a push that deletes an export a stacked branch calls carries a notice and still runs', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(stranding), cwd: ROOT })
  const result = await bash('git push origin feature')
  expect(verdict(result)).toBe('allow')
  expect(result.context?.join('\n')).toMatch(/This push deletes `gone`, and #9 on above, stacked above feature, still calls it in src\/use\.ts/)
})

test('the stranding notice is silenced by its override', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(stranding), cwd: ROOT })
  const result = await bash('CLAUDE_ALLOW_STRANDING_PUSH=1 git push origin feature')
  expect(result.context?.join('\n') ?? '').not.toMatch(/This push deletes/)
})

test('a push with unchecked layers above it carries a notice', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({ ...theirs, 'pr list --base feature': JSON.stringify([{ number: 9, headRefName: 'above' }]), 'rev-parse above': TIP }),
    cwd: ROOT,
    files: { '/home/tester/.claude/state/stack-checks/repo.json': JSON.stringify({ above: OLD }) },
  })
  const result = await bash('git push origin feature')
  expect(verdict(result)).toBe('allow')
  expect(result.context?.join('\n')).toMatch(/feature has layers stacked on it that nobody has compiled since this change: above/)
})

test('a push whose layers were checked at their current commit stays silent', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY,
    proc: world({ ...theirs, 'pr list --base feature': JSON.stringify([{ number: 9, headRefName: 'above' }]), 'rev-parse above': TIP }),
    cwd: ROOT,
    files: { '/home/tester/.claude/state/stack-checks/repo.json': JSON.stringify({ above: TIP }) },
  })
  const result = await bash('git push origin feature')
  expect(result.context ?? []).toEqual([])
})

test('a cd before the push moves the directory the checks run in', async ($, on) => {
  const { bash, processes } = arrange($, on, { policy: STRICT_POLICY, proc: world(theirs), cwd: ROOT, dirs: ['/other/repo'] })
  await bash(`cd /other/repo && git push origin ${INVENTED}:feature`)
  expect(processes.find(argv => argv.includes('cat-file'))?.slice(0, 3)).toEqual(['git', '-C', '/other/repo'])
})

test('a push inside a pipeline is parsed up to its own redirect and pipe', () => {
  const cases: Record<string, [string, [string, string][]]> = {
    'git push -q 2>&1 | tail -2': ['origin', []],
    'git push origin main 2>/dev/null': ['origin', [['main', 'main']]],
    'git push origin main >out.log': ['origin', [['main', 'main']]],
    'git push origin main > out.log': ['origin', [['main', 'main']]],
    'git push origin main >> out.log': ['origin', [['main', 'main']]],
    'git push origin main &>log': ['origin', [['main', 'main']]],
    'git push origin +feat:refs/heads/x': ['origin', [['feat', 'refs/heads/x']]],
  }
  expect(Object.keys(cases).length).toBe(7)
  for (const [command, want] of Object.entries(cases)) {
    expect([command, pushTargets(command.split(' ').filter(Boolean))]).toEqual([command, want])
  }
})

test('exported names are read from declarations and export lists', () => {
  expect([...exportedNames('export const a = 1')]).toEqual(['a'])
  expect([...exportedNames('export default async function run() {}')]).toEqual(['run'])
  expect([...exportedNames('export { x, y as z }')].sort()).toEqual(['x', 'z'])
})

test('a parse failure lets the command through', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, proc: world(), cwd: ROOT })
  expect(verdict(await bash('git push "origin'))).toBe('allow')
})

test('a failure inside the guard refuses the command', async () => {
  let hook: any
  register((_event: string, _matcher: unknown, fn: unknown) => {
    hook = fn
  })
  const broken = { env: { get: () => Promise.reject(new Error('boom')) } }
  const result = await hook(broken, { command: 'git push origin feature' }, async () => ({}))
  expect(result.deny).toMatch(/^git-push-guard failed \(boom\)/)
})

test('gh pr merge passes in a session no domain owns', async ($, on) => {
  const { bash } = arrange($, on, { proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash('gh pr merge 123 --squash'))).toBe('allow')
})

test('gh pr merge passes in a domain that sets no merge rule', async ($, on) => {
  const { bash } = arrange($, on, { policy: { branch: { pattern: '^x$' } }, proc: world(theirs), cwd: ROOT })
  expect(verdict(await bash('gh pr merge 123 --squash'))).toBe('allow')
})

test('the merge refusal shows the reason the domain declares', async ($, on) => {
  const { bash } = arrange($, on, { policy: { merge: { deny_gh_merge: true, reason: 'Merging happens in the merge queue.' } }, proc: world(theirs), cwd: ROOT })
  expect((await bash('gh pr merge 123')).deny).toBe('Merging happens in the merge queue.')
})

test('the leak check does nothing when no checker tool is declared', async ($, on) => {
  const { bash, slopCalls } = arrange($, on, { policy: { ...STRICT_POLICY, checker_tool: undefined }, proc: world(leaking), cwd: ROOT, slop: () => ({ result: HIT }) })
  expect(verdict(await bash('git push origin feature'))).toBe('allow')
  expect(slopCalls).toEqual([])
})
