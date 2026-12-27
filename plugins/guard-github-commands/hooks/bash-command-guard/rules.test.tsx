import { expect, test } from 'claude-code/testing'
import type { Policy } from '../bash-command-common/policy'
import { arrange, STRICT_POLICY, verdict } from '../bash-command-common/testing'

const OVERRIDE = 'CLAUDE_ALLOW_REPO_GIT_IDENTITY'
const STAR = '*'

async function table(on: unknown, $: unknown, cases: string[], want: 'allow' | 'deny', policy?: Policy) {
  const { bash } = arrange($, on, { policy })
  const failures: string[] = []
  for (const command of cases) {
    const result = await bash(command)
    if (verdict(result) !== want) {
      failures.push(`${command} -> ${result.deny ?? 'allowed'}`)
    }
  }
  return failures
}

const BRANCH_ALLOW = [
  'git checkout -b abc-101-scroll-anchor',
  'git switch -c abc-102-list-selection',
  'git branch abc-103-retry-timeouts',
  'git checkout main',
  'git switch release/2026-08',
  'git branch --list',
  'git branch -d abc-103-old-thing',
  'git branch --show-current',
  'git checkout -- src/index.ts',
  'git worktree add ../repo-worktree-scroll-fixes abc-104-cache-warmup',
  'git worktree add ../wt-x -b abc-104-cache-warmup-anchor',
  'grep -rn "claude/" AGENTS.md',
  'git branch -a --contains HEAD',
  'git checkout -b release-2026-08-hotfix-notes',
  'git checkout -b release/app-desktop/3.8.0',
  'git worktree add ../wt -b release/editor-desktop/3.4.1',
]

const BRANCH_DENY = [
  'git checkout -b abc-105/dashboard-port',
  'git switch -c claude/abc-101-scroll',
  'git checkout -b claude-hooks-guard',
  'git branch abc-103',
  'git checkout -b abc-101',
  'git switch -c gifted-goldwasser-acca5f',
  'git checkout -b session-fierce-stork-77fa',
  'git branch ABC-101-scroll-anchor',
  'git switch -c ABC-102-list',
  'git worktree add ../wt -b abc-104/cache-warmup',
  'git worktree add ../wt -b claude/scratch',
  'git checkout -b agent-abc-101-scroll',
  'git branch codex/experiment',
  'git checkout -b abc-102',
  'git checkout -b release/app-desktop/next',
  'git checkout -b release/App-Desktop/3.8.0',
  'git checkout -b release/app-desktop/3.8.0/notes',
  'git branch -f abc-101-scroll-anchor',
  'git branch -f abc-101-scroll-anchor ""',
]

test('branch names that follow the rule pass', async ($, on) => {
  expect(await table(on, $, BRANCH_ALLOW, 'allow', STRICT_POLICY)).toEqual([])
})

test('branch names that break the rule are denied', async ($, on) => {
  expect(await table(on, $, BRANCH_DENY, 'deny', STRICT_POLICY)).toEqual([])
})

test('a branch name passes in a session no domain owns', async ($, on) => {
  const { bash } = arrange($, on)
  for (const command of ['git checkout -b feature/login', 'git switch -c claude/scratch', 'git checkout -b abc-101']) {
    expect([command, verdict(await bash(command))]).toEqual([command, 'allow'])
  }
})

test('a branch name is judged by the pattern the domain declares', async ($, on) => {
  const { bash } = arrange($, on, { policy: { branch: { pattern: '^[a-z]+/[a-z0-9-]+$', release_pattern: '^release/', deny_prefixes: ['wip/'] } } })
  expect(verdict(await bash('git checkout -b feature/login'))).toBe('allow')
  expect(verdict(await bash('git checkout -b release/anything-at-all'))).toBe('allow')
  expect(verdict(await bash('git checkout -b wip/login'))).toBe('deny')
  expect(verdict(await bash('git checkout -b login'))).toBe('deny')
})

test('git branch -f with no start point is denied whatever the domain', async ($, on) => {
  const { bash } = arrange($, on)
  expect(verdict(await bash('git branch -f some-branch'))).toBe('deny')
})


const IDENTITY: [string, 'allow' | 'deny'][] = [
  ['cd /tmp/wt && git config user.email a@b && git config user.name x', 'deny'],
  [`${OVERRIDE}=1 git config user.email a@b`, 'allow'],
]

for (const [command, want] of IDENTITY) {
  test(`identity write ${want}: ${command}`, async ($, on) => {
    const { bash } = arrange($, on)
    expect(verdict(await bash(command))).toBe(want)
  })
}




for (const command of [
  `cat > n.md <<'EOF'\ndocs\nEOF\ngrep -rn foo --include=${STAR}.ts .`,
]) {
  test(`an uncertain glob rewrite is denied with the fix: ${command.slice(0, 30)}`, async ($, on) => {
    const { bash, ran } = arrange($, on)
    const result = await bash(command)
    expect(result.deny).toMatch(/Quote it/)
    expect(ran).toEqual([])
  })
}



const STATUS: [string, 'allow' | 'deny'][] = [
  ['bun run eslint a.tsx --max-warnings=0 2>&1 | tail -4; echo "eslint exit: $?"', 'deny'],
  ['bun run eslint a.tsx > out.txt 2>&1; echo "exit=$?"', 'allow'],
]

for (const [command, want] of STATUS) {
  test(`check status ${want}: ${command}`, async ($, on) => {
    const { bash } = arrange($, on)
    expect(verdict(await bash(command))).toBe(want)
  })
}


const TEST_RUN: [string, string, Record<string, unknown>, 'allow' | 'deny'][] = [
  ['a seven-minute foreground run', 'cd repo && NODE_ENV=test bun jest ./test/', { timeout: 420000 }, 'deny'],
  ['a mention is not a run', 'grep -rn jest package.json', { timeout: 300000 }, 'allow'],
]

for (const [name, command, extra, want] of TEST_RUN) {
  test(`test run ${want}: ${name}`, async ($, on) => {
    const { bash } = arrange($, on)
    expect(verdict(await bash(command, extra))).toBe(want)
  })
}


test('keystroke input carries a warning and still runs', async ($, on) => {
  const { bash, ran } = arrange($, on)
  const command = 'osascript -e \'tell application "System Events" to key code 13\''
  const result = await bash(command)
  expect(result.deny).toBeUndefined()
  expect(result.context?.join('\n')).toMatch(/Synthetic input \(key code\) goes to whatever app is frontmost\. Nothing was blocked/)
  expect(ran).toEqual([command])
})

test('a review fetch filtered to one author carries a warning and still runs', async ($, on) => {
  const { bash, ran } = arrange($, on)
  const command = "gh api repos/o/r/pulls/5/comments --jq '.[] | select(.user.login == \"x\")'"
  const result = await bash(command)
  expect(result.context?.join('\n')).toMatch(/fetch its whole thread/)
  expect(ran).toEqual([command])
})


test('a slopcheck run piped through head carries a warning and still runs', async ($, on) => {
  const { bash, ran } = arrange($, on)
  const command = 'python3 ${CLAUDE_PLUGIN_ROOT}/hooks/lib/slopcheck.py --for pr draft.md | head -3'
  const result = await bash(command)
  expect(result.context?.join('\n')).toMatch(/hide its hits/)
  expect(ran).toEqual([command])
})
