import { expect, test } from 'claude-code/testing'
import { splitWords, tokens } from './shell-words'

// The cases of the Python shell-words test: an operator never stays glued to its neighbour.
const SPLIT: [string, string[]][] = [
  ['git push origin br; git status', ['git', 'push', 'origin', 'br', ';', 'git', 'status']],
  ['a && b || c | d & e', ['a', '&&', 'b', '||', 'c', '|', 'd', '&', 'e']],
  ['echo "a;b" 2>/dev/null', ['echo', 'a;b', '2>/dev/null']],
  ['X=1 git push -q origin br;', ['X=1', 'git', 'push', '-q', 'origin', 'br', ';']],
  ['eslint a 2>&1 | tail', ['eslint', 'a', '2>&1', '|', 'tail']],
  ['cmd &>log && x', ['cmd', '&>log', '&&', 'x']],
  ['cmd >&2; y &', ['cmd', '>&2', ';', 'y', '&']],
]

for (const [command, expected] of SPLIT) {
  test(`split ${command}`, () => {
    expect(splitWords(command)).toEqual(expected)
  })
}

test('tokens ends a command at a newline and reads a here-document apart', () => {
  const [toks, subs] = tokens("cat > a <<'EOF'\nx > b\nEOF\nls $(pwd)")
  expect(toks.map(t => `${t.kind}:${t.text}`)).toEqual([
    'word:cat', 'op:>', 'word:a', 'op:<<', 'word:EOF', 'heredoc:x > b', 'op:\n', 'word:ls', 'word:$(pwd)',
  ])
  expect(subs).toEqual(['pwd'])
})
