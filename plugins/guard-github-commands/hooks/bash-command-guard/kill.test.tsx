import { expect, test } from 'claude-code/testing'
import { arrange, HOME, verdict } from '../bash-command-common/testing'

const WORKTREE = `${HOME}/Code/myrepo-worktrees/a`
const NUMBERS = '/Applications/Numbers.app/Contents/MacOS/Numbers'
const CHROME = '/Applications/Google Chrome.app/Contents'

// PID 100 is the session making the call.
const TABLE: Record<number, [ppid: number, command: string, cwd?: string]> = {
  90: [1, '/opt/homebrew/bin/tmux -L main'],
  95: [90, '-zsh'],
  100: [95, 'claude --resume'],
  555: [100, '/bin/zsh -c x'],
  556: [555, 'cat'],
  777: [778, 'node other.js'],
  778: [1, 'node parent.js', '/elsewhere'],
  801: [1, 'bun src/main.ts', WORKTREE],
  802: [1, 'bun src/main.ts', '/elsewhere'],
  805: [1, NUMBERS],
  806: [1, 'build/focus-watch', '/private/tmp/claude-501/s/scratchpad'],
  808: [1, 'claude --resume', WORKTREE],
  809: [1, `${HOME}/.local/bin/claude --chrome-native-host`, WORKTREE],
  810: [1, `${HOME}/.local/share/claude/versions/2.1.0 --resume`, WORKTREE],
  811: [1, `${CHROME}/MacOS/Google Chrome`],
  812: [811, `${CHROME}/Frameworks/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper --type=renderer`],
  813: [1, `${CHROME}/MacOS/Google Chrome --headless=new`, WORKTREE],
  814: [813, `${CHROME}/Frameworks/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper --type=renderer`],
  815: [1, '/Applications/Xcode.app/Contents/Developer/usr/bin/xctest', WORKTREE],
}

const PGREP: Record<string, number[]> = { cat: [556, 805, 811, 812], Numbers: [805], server: [801], mine: [556] }

function proc(argv: readonly string[]) {
  if (argv[0] === 'ps') {
    return { stdout: Object.entries(TABLE).map(([pid, [ppid, command]]) => `  ${pid}  ${ppid}  ${pid === '805' ? 805 : 1} ${command}`).join('\n') }
  }
  if (argv[0] === 'pgrep') {
    return { stdout: [...new Set(argv.slice(1).flatMap(arg => PGREP[arg] ?? []))].join('\n') }
  }
  if (argv[0] === 'lsof') {
    const cwd = TABLE[Number(argv[argv.indexOf('-p') + 1])]?.[2]
    return argv.includes('-t') ? { stdout: '805\n' } : cwd ? { stdout: `p1\nn${cwd}\n` } : undefined
  }
  return argv[0] === 'git' && argv[2].startsWith(`${HOME}/Code/`) ? { stdout: argv[2] } : undefined
}

test('a loose pkill that reaches open apps is refused before it runs, and names the safe command', async ($, on) => {
  const { bash, ran } = arrange($, on, { proc })
  const result = await bash("pkill -f 'cat' -x")
  expect(ran).toEqual([])
  expect(result.deny).toMatch(/Nothing in this command ran/)
  expect(result.deny).toMatch(/Numbers \(PID 805\)/)
  expect(result.deny).toMatch(/Google Chrome \(2 processes/)
  expect(result.deny).toMatch(/`kill 556` \(cat\)/)
})

test('every way of writing the kill is refused when it hits an app, the terminal or a session', async ($, on) => {
  const { bash, ran } = arrange($, on, { proc })
  const commands = [
    'kill 805', 'kill -9 805', 'kill -s TERM 805', 'kill -- -805', 'kill -9 -1', 'sudo -n kill 805', 'env A=1 kill 805', 'timeout 5 pkill Numbers',
    'kill 811', 'kill 812', 'kill 100', 'kill 95', 'kill 90', 'kill 808', 'kill 810', 'killall Numbers', 'pkill -xf Numbers', 'pkill -TERM -f Numbers 2>/dev/null',
    'kill $(pgrep Numbers)', 'kill -9 `pgrep Numbers`', 'kill "$(pgrep Numbers | head -1)"', 'pgrep Numbers | xargs kill -9', 'pgrep Numbers | xargs -I {} kill {}',
    'pgrep Numbers | xargs -I{} sh -c "kill {}"', 'PID=$(pgrep Numbers); kill $PID', 'PID=$(pgrep Numbers || true) && kill "$PID"', 'P=(805); kill "${P[@]}"',
    'NAME=Numbers; pkill -f "$NAME"', 'for p in $(pgrep Numbers); do kill $p; done', 'for p in 556 805\ndo\n  kill "$p"\ndone', 'pgrep Numbers | while read -r p; do kill $p; done',
    "bash -c 'pkill Numbers'", 'zsh -lc "kill 805"', "# don't worry\nkill 805", 'lsof -ti:3000 | xargs kill', 'kill $(lsof -t -i :3000)',
    "ps aux | grep Numbers | grep -v grep | awk '{print $2}' | xargs kill", "ps aux | awk '/Numbers/ && !/awk/ {print $2}' | xargs kill", 'if true; then kill 805; fi', '(kill 805)', 'ls && kill 805 || true',
  ]
  const passed: string[] = []
  for (const command of commands) {
    if (verdict(await bash(command)) !== 'deny') {
      passed.push(command)
    }
  }
  expect(passed).toEqual([])
  expect(ran).toEqual([])
})

test('ordinary work passes without a word', async ($, on) => {
  const { bash } = arrange($, on, { proc })
  const commands = [
    'kill 556', 'kill 801', 'kill 806', 'kill 809', 'kill 813', 'kill 815', 'kill -0 805', 'kill -s 0 805', 'kill -CONT 805', 'kill -l', 'pkill -f mine', 'kill $(pgrep mine)', 'kill 99999',
    'echo "pkill -f cat"', 'git commit -m "kill 805"', 'ls # kill 805', 'echo hi # pkill cat', 'grep -rn "kill 805" .', 'kill $!', 'kill $(cat server.pid)', 'pkill -f "$UNSET"', "cat > x.sh <<'E'\nkill 805\nE",
    'kill 556 > 805', 'kill 556 2>&1', "ps aux | grep Numbers | awk '{print $2}'", 'pgrep Numbers; kill 556',
  ]
  const loud: string[] = []
  for (const command of commands) {
    const result = await bash(command)
    if (result.deny !== undefined || result.context?.length) {
      loud.push(`${command} -> ${result.deny ?? result.context?.join(' ')}`)
    }
  }
  expect(loud).toEqual([])
  expect((await bash('kill 814')).deny).toBeUndefined()
})

test('KILL_ANYWAY=1 anywhere in the command lets it through with a reminder', async ($, on) => {
  const { bash, ran } = arrange($, on, { proc })
  const commands = ['KILL_ANYWAY=1 kill 805', 'KILL_ANYWAY=1 cd /x && kill 805', 'cd /x && KILL_ANYWAY=1 kill 805', 'export KILL_ANYWAY=1; kill 805']
  for (const command of commands) {
    const result = await bash(command)
    expect(result.deny).toBeUndefined()
    expect(result.context?.join(' ')).toMatch(/let this close Numbers/)
  }
  expect(ran).toEqual(commands)
})

test("another session's ordinary process is killed with a warning", async ($, on) => {
  const { bash, ran } = arrange($, on, { proc })
  expect((await bash('kill 777')).context?.join(' ')).toMatch(/PID 777 was not started by this session/)
  expect((await bash('kill 802')).context?.join(' ')).toMatch(/working folder \/elsewhere/)
  expect(ran).toEqual(['kill 777', 'kill 802'])
})

test('a long list of apps is cut to five names', async ($, on) => {
  const rows = Array.from({ length: 40 }, (_, i) => `${1000 + i} 1 1 /Applications/App${i % 8}.app/Contents/MacOS/App`)
  const { bash } = arrange($, on, { proc: argv => (argv[0] === 'ps' ? { stdout: ['100 1 1 claude', ...rows].join('\n') } : argv[0] === 'pgrep' ? { stdout: rows.map(row => row.split(' ')[0]).join('\n') } : undefined) })
  const { deny } = await bash('pkill App')
  expect(deny).toMatch(/App4 \(5 processes, first PID 1004\) and 3 more/)
  expect(deny).toMatch(/None of the matches is yours/)
})

test('an unreadable process list lets the kill through and says so', async ($, on) => {
  const { bash, ran } = arrange($, on)
  expect((await bash('kill 805')).context?.join(' ')).toMatch(/could not be read/)
  expect(ran).toEqual(['kill 805'])
})
