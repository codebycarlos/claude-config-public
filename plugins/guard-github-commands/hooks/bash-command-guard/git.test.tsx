import { expect, test } from 'claude-code/testing'
import { arrange, HOME, STRICT_POLICY, verdict, type Proc } from '../bash-command-common/testing'

type Scenario = {
  head: string
  trunk?: string
  branch?: string
  refs?: { name: string; tip: string; count: number }[]
  trunkCount?: number
  staged?: string[]
  owners?: Record<string, string>
}

function fakeRepo(s: Scenario) {
  return (argv: readonly string[]): Proc | undefined => {
    const args = argv.slice(argv.indexOf('-C') + 2)
    const key = args.join(' ')
    if (key === 'rev-parse --show-toplevel') {
      return { stdout: '/work/repo' }
    }
    if (key === 'rev-parse HEAD') {
      return { stdout: s.head }
    }
    if (key === 'merge-base HEAD origin/main') {
      return s.trunk ? { stdout: s.trunk } : undefined
    }
    if (args[0] === 'for-each-ref') {
      return { stdout: (s.refs ?? []).map(r => `refs/remotes/origin/${r.name}`).join('\n') }
    }
    if (key === 'symbolic-ref --short -q HEAD') {
      return { stdout: s.branch ?? 'branch' }
    }
    if (args[0] === 'rev-list') {
      const from = args[2].split('..')[0]
      const ref = (s.refs ?? []).find(r => r.tip === from || `refs/remotes/origin/${r.name}` === from)
      return { stdout: String(ref ? ref.count : (s.trunkCount ?? 1)) }
    }
    if (args[0] === 'rev-parse' && args[1].startsWith('refs/remotes/origin/')) {
      return { stdout: (s.refs ?? []).find(r => `refs/remotes/origin/${r.name}` === args[1])?.tip ?? '' }
    }
    if (key.startsWith('diff --cached --name-only')) {
      return { stdout: (s.staged ?? []).join('\n') }
    }
    if (args[0] === 'log') {
      return { stdout: s.owners?.[args[args.length - 1]] ?? '' }
    }
    return undefined
  }
}

const COMMIT = 'git commit -m "fix: tweak"'

const stacked: Scenario = { head: 'h3', trunk: 'm0', trunkCount: 2, refs: [{ name: 'lower', tip: 'l1', count: 1 }], owners: { y: 'aaa111 add y' } }

test('a commit that edits a file this branch already changed is told to fold', async ($, on) => {
  const { bash } = arrange($, on, { proc: fakeRepo({ ...stacked, staged: ['y'] }) })
  const result = await bash(COMMIT)
  expect(result.deny).toMatch(/These staged files were last changed by commits on this branch:\n\n  aaa111 add y\n    touches y/)
  expect(result.deny).toMatch(/git commit --fixup=<sha>/)
})




test('fixup, amend and the override skip the fold check', async ($, on) => {
  const { bash } = arrange($, on, { proc: fakeRepo({ head: 'h1', trunk: 'm0', staged: ['p'], owners: { p: 'bbb222 add p' } }) })
  for (const command of ['git commit --fixup=abc123', 'git commit --amend --no-edit', 'CLAUDE_ALLOW_NEW_COMMIT=1 git commit -m "fix: tweak"']) {
    expect(verdict(await bash(command))).toBe('allow')
  }
})



const TICKET_COMMIT = 'git commit -m "fix: ABC-12 stop the crash"'

test('a domain that denies ticket keys refuses one without the switch', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY })
  expect(verdict(await bash(TICKET_COMMIT))).toBe('deny')
})

test('the switch lets a ticket key through under a domain that denies it', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY, env: { CLAUDE_ALLOW_TICKET_KEYS: '1' } })
  expect(verdict(await bash(TICKET_COMMIT))).toBe('allow')
})

test('a ticket key passes in a session no domain owns', async ($, on) => {
  const { bash } = arrange($, on)
  expect(verdict(await bash(TICKET_COMMIT))).toBe('allow')
})

test('a ticket key passes in a domain that allows it', async ($, on) => {
  const { bash } = arrange($, on, { policy: { commit: { ticket_keys: 'allow' } } })
  expect(verdict(await bash(TICKET_COMMIT))).toBe('allow')
})

const DOGFOOD = {
  cwd: '/work/setup',
  files: {
    '/work/setup/WRITING.md': 'x',
    '/home/tester/.claude/settings.json': JSON.stringify({ extraKnownMarketplaces: { setup: { source: { source: 'directory', path: '/work/setup/plugins' } } } }),
  },
  proc: (argv: readonly string[]) => {
    if (argv.includes('--show-toplevel')) {
      return { stdout: '/work/setup' }
    }
    if (argv.includes('--cached')) {
      return { stdout: 'WRITING.md\nhooks/a.py' }
    }
    return undefined
  },
}

test('a commit staging a config instruction file with slopcheck hits is refused', async ($, on) => {
  const report = ['slopcheck (exit 1):', 'CONFIRMED (fix these)', '  WRITING.md:3 a banned phrase', '    detail', '', 'WATCHLIST'].join('\n')
  const { bash, slopCalls } = arrange($, on, { ...DOGFOOD, policy: STRICT_POLICY, slop: () => ({ result: report }) })
  const result = await bash(COMMIT)
  expect(result.deny).toMatch(/^1 confirmed check hit in the instruction files this commit stages\./)
  expect(result.deny).toMatch(/WRITING\.md:3 a banned phrase/)
  expect(slopCalls).toHaveLength(1)
  expect(slopCalls[0].file).toBe('/work/setup/WRITING.md')
})

test('a commit staging a config instruction file warns and goes ahead when the slopcheck tool is missing', async ($, on) => {
  const { bash } = arrange($, on, { ...DOGFOOD, policy: STRICT_POLICY, slop: () => 'missing' })
  const result = await bash(COMMIT)
  expect(result.deny).toBeUndefined()
  expect(result.context?.join(' ')).toMatch(/acme-writing plugin is missing or disabled/)
})

test('a commit staging a config instruction file warns and goes ahead when the slopcheck tool errors', async ($, on) => {
  const { bash } = arrange($, on, { ...DOGFOOD, policy: STRICT_POLICY, slop: () => ({ isError: true, result: 'Error: boom', text: 'boom' }) })
  const result = await bash(COMMIT)
  expect(result.deny).toBeUndefined()
  expect(result.context).toEqual(['check failed: boom'])
})

test('a rewrite after two relative cds is denied with the fix', async ($, on) => {
  const { bash, ran } = arrange($, on)
  const result = await bash('cd a && cd b && git reset --hard origin/main')
  expect(result.deny).toBe('This command moves the checkout and then runs git reset --hard, which takes its branch from wherever it ends up. Name the checkout instead: `git-on <branch> reset ...` or `git -C <path> reset ...`.')
  expect(ran).toEqual([])
})




test('plain git commands and a lone rewrite pass', async ($, on) => {
  const { bash } = arrange($, on)
  for (const command of ['git status', 'git commit --amend --no-edit', 'git log --oneline | head -3', 'git checkout feature', 'git fetch && git rebase origin/main']) {
    expect(verdict(await bash(command))).toBe('allow')
  }
})

const TRAILER = "git commit -m 'docs: x' -m 'Claude-Session: 8aa757f9'"


test('a trailer the domain declares is refused', async ($, on) => {
  const { bash } = arrange($, on, { policy: STRICT_POLICY })
  expect((await bash(TRAILER)).deny).toMatch(/^Commit message carries a trailer this domain refuses/)
})

test('the same trailer passes in a session no domain owns', async ($, on) => {
  const { bash } = arrange($, on, {})
  expect(verdict(await bash(TRAILER))).toBe('allow')
})

test('no checker tool declared means no instruction file check and no call', async ($, on) => {
  const { bash, slopCalls } = arrange($, on, { ...DOGFOOD, policy: { ...STRICT_POLICY, checker_tool: undefined }, slop: () => ({ result: 'CONFIRMED (fix these)\n  WRITING.md:3 x\n' }) })
  expect(verdict(await bash(COMMIT))).toBe('allow')
  expect(slopCalls).toEqual([])
})
