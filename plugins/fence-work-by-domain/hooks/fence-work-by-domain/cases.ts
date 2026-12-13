// Generated from the Python domain guard test cases; `@ROOT@` stands for the fixture folder.
export type Case = {
  name: string
  block: 1 | 2
  start: string
  cwd: string
  tool: string
  input: Record<string, unknown>
  expected: boolean
}

export const SPEC = {
  "folders": [
    "@ROOT@/acme"
  ],
  "scratch": [
    "@ROOT@/scratch"
  ],
  "repos": [
    "acme-org/*"
  ],
  "servers": [
    "linear-acme"
  ],
  "neutral_servers": [
    "shared-writing"
  ],
  "neutral_folders": [
    "@ROOT@/setup"
  ],
  "neutral_repos": [
    "me/setup"
  ]
}

export const TERMS: Record<1 | 2, string[]> = {"1": ["\\bacme\\b", "\\bAC-\\d+"], "2": ["\\bacme\\b", "\\bAC-\\d+", "zeta"]}

export const CASES: Case[] = [
  {
    "name": "inside edits its own file",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/acme/a.txt",
      "content": "acme"
    },
    "expected": false
  },
  {
    "name": "a checkout of a domain repo counts as inside",
    "block": 1,
    "start": "@ROOT@/elsewhere",
    "cwd": "@ROOT@/elsewhere",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/other/a.md",
      "content": "hello"
    },
    "expected": true
  },
  {
    "name": "worktree counts as inside",
    "block": 1,
    "start": "@ROOT@/acme-wt",
    "cwd": "@ROOT@/acme-wt",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/acme-wt/a.txt",
      "content": "AC-1"
    },
    "expected": false
  },
  {
    "name": "inside writes scratch",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/scratch/n.md",
      "content": "acme"
    },
    "expected": false
  },
  {
    "name": "inside writes a neutral folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/setup/a.md",
      "content": "hello"
    },
    "expected": false
  },
  {
    "name": "inside writes terms to a neutral folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/setup/a.md",
      "content": "AC-12"
    },
    "expected": true
  },
  {
    "name": "inside writes another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/other/a.md",
      "content": "hello"
    },
    "expected": true
  },
  {
    "name": "old text is not judged",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Edit",
    "input": {
      "file_path": "@ROOT@/setup/a.md",
      "old_string": "acme",
      "new_string": ""
    },
    "expected": false
  },
  {
    "name": "inside writes to its server",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__linear-acme__save_issue",
    "input": {
      "title": "x"
    },
    "expected": false
  },
  {
    "name": "inside writes to a foreign server",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__send_message",
    "input": {
      "body": "x"
    },
    "expected": true
  },
  {
    "name": "inside writes to a neutral server",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__shared-writing__slopcheck",
    "input": {
      "text": "x"
    },
    "expected": false
  },
  {
    "name": "inside reads a foreign server",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__search_threads",
    "input": {
      "q": "x"
    },
    "expected": false
  },
  {
    "name": "unknown verb counts as a write",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__frobnicate",
    "input": {},
    "expected": true
  },
  {
    "name": "inside gh on its repo",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment 1 --body 'AC-3 done'"
    },
    "expected": false
  },
  {
    "name": "inside gh on a foreign repo",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment 1 --repo you/x --body hi"
    },
    "expected": true
  },
  {
    "name": "inside gh on a neutral repo",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment 1 --repo me/setup --body hi"
    },
    "expected": false
  },
  {
    "name": "inside gh terms on a neutral repo",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr create --repo me/setup --title 'from acme'"
    },
    "expected": true
  },
  {
    "name": "inside pushes a foreign checkout",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other push"
    },
    "expected": true
  },
  {
    "name": "inside pushes a neutral checkout",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/setup push"
    },
    "expected": false
  },
  {
    "name": "a variable set earlier names the checkout",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "R=@ROOT@/acme; git -C $R commit -m x"
    },
    "expected": false
  },
  {
    "name": "a variable set earlier names a foreign checkout",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "R=@ROOT@/other; git -C ${R} push"
    },
    "expected": true
  },
  {
    "name": "read-only commands pass",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other log; gh pr view 1 --repo you/x"
    },
    "expected": false
  },
  {
    "name": "inside cp into another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp a @ROOT@/other/"
    },
    "expected": true
  },
  {
    "name": "inside cp into itself",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp a @ROOT@/acme/b"
    },
    "expected": false
  },
  {
    "name": "inside cp into scratch",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp a @ROOT@/scratch/"
    },
    "expected": false
  },
  {
    "name": "inside mv into another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "mv a @ROOT@/other/b"
    },
    "expected": true
  },
  {
    "name": "inside mkdir another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "mkdir -p @ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "inside redirect to another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hi > @ROOT@/other/a.txt"
    },
    "expected": true
  },
  {
    "name": "inside append redirect",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hi >> @ROOT@/other/a.txt"
    },
    "expected": true
  },
  {
    "name": "inside attached redirect",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hi >@ROOT@/other/a.txt"
    },
    "expected": true
  },
  {
    "name": "inside stderr merge passes",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls 2>&1 | head"
    },
    "expected": false
  },
  {
    "name": "inside tee to another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hi | tee @ROOT@/other/a.txt"
    },
    "expected": true
  },
  {
    "name": "inside -o flag to another folder",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "curl -o @ROOT@/other/a.png http://x"
    },
    "expected": true
  },
  {
    "name": "inside --output flag",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "tool --output=@ROOT@/other/a.png"
    },
    "expected": true
  },
  {
    "name": "inside --out flag",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "tool --out @ROOT@/other/a.png"
    },
    "expected": true
  },
  {
    "name": "inside relative redirect stays inside",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hi > a.txt"
    },
    "expected": false
  },
  {
    "name": "inside HOME expansion crosses",
    "block": 1,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp a $HOME/__no_such_domain__/"
    },
    "expected": true
  },
  {
    "name": "outside cp does nothing",
    "block": 1,
    "start": "@ROOT@/other",
    "cwd": "@ROOT@/other",
    "tool": "Bash",
    "input": {
      "command": "cp a @ROOT@/acme/"
    },
    "expected": false
  },
  {
    "name": "outside does nothing",
    "block": 1,
    "start": "@ROOT@/other",
    "cwd": "@ROOT@/other",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/acme/a.txt",
      "content": "AC-1"
    },
    "expected": false
  },
  {
    "name": "outside server write passes",
    "block": 1,
    "start": "@ROOT@/other",
    "cwd": "@ROOT@/other",
    "tool": "mcp__linear-acme__save_issue",
    "input": {
      "title": "acme"
    },
    "expected": false
  },
  {
    "name": "outside push passes",
    "block": 1,
    "start": "@ROOT@/other",
    "cwd": "@ROOT@/other",
    "tool": "Bash",
    "input": {
      "command": "cd @ROOT@/acme && git push"
    },
    "expected": false
  },
  {
    "name": "a newline ends a command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "mkdir -p out\nls @ROOT@/other"
    },
    "expected": false
  },
  {
    "name": "a heredoc body is not part of the command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "D=@ROOT@/scratch/x; mkdir -p $D\ncat > $D/a <<'EOF'\nsee //x and > @ROOT@/other/y | tee @ROOT@/other/z\nEOF"
    },
    "expected": false
  },
  {
    "name": "a comment writes nothing",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls # > @ROOT@/other/x"
    },
    "expected": false
  },
  {
    "name": "grep -o takes a pattern",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "grep -o '@ROOT@/other/.*' f"
    },
    "expected": false
  },
  {
    "name": "rg -o takes no value",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "rg -o '@ROOT@/other' src"
    },
    "expected": false
  },
  {
    "name": "find -o is an or",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "find . -name a -o -name b"
    },
    "expected": false
  },
  {
    "name": "cd - returns to the last folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cd @ROOT@/other && cd - && touch x"
    },
    "expected": false
  },
  {
    "name": "cp -t names the destination",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp -t @ROOT@/acme/d @ROOT@/other/a @ROOT@/other/b"
    },
    "expected": false
  },
  {
    "name": "touch -r reads its reference",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "touch -r @ROOT@/other/ref new"
    },
    "expected": false
  },
  {
    "name": "a quoted > is text",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment 1 --body '>@ROOT@/other/q'"
    },
    "expected": false
  },
  {
    "name": "a [[ comparison is not a redirect",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "[[ $a > @ROOT@/other ]] && echo y"
    },
    "expected": false
  },
  {
    "name": "gh placeholders mean the current repo",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh api repos/{owner}/{repo}/pulls/1/comments -f body=x"
    },
    "expected": false
  },
  {
    "name": "gh --repo given as a URL",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment 1 --repo https://github.com/acme-org/app --body ok"
    },
    "expected": false
  },
  {
    "name": "gh -X GET after a field is a read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh api repos/you/x/pulls -f state=open -X GET"
    },
    "expected": false
  },
  {
    "name": "a worktree made in the same command is the domain's",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/acme worktree add @ROOT@/scratch/wt -b y && git -C @ROOT@/scratch/wt commit -m z"
    },
    "expected": false
  },
  {
    "name": "an environment variable expands",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "touch $GUARD_TEST_SCRATCH/a"
    },
    "expected": false
  },
  {
    "name": "$_ is the last argument, not the guard's own",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "mkdir -p @ROOT@/scratch/u && cd $_ && touch a"
    },
    "expected": false
  },
  {
    "name": "a commit in a scratch repo passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git init -q @ROOT@/scratch/r && cd @ROOT@/scratch/r && git commit -qm i"
    },
    "expected": false
  },
  {
    "name": "a loop over neutral folders passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "for d in @ROOT@/setup @ROOT@/scratch; do touch $d/a; done"
    },
    "expected": false
  },
  {
    "name": "echo of a term into a neutral folder warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo AC-12 >> @ROOT@/setup/a"
    },
    "expected": true
  },
  {
    "name": "echo of plain text into a neutral folder passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo hello >> @ROOT@/setup/a"
    },
    "expected": false
  },
  {
    "name": "a heredoc carrying a term into a neutral folder warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cat > @ROOT@/setup/a <<'X'\nthe zeta app\nX"
    },
    "expected": true
  },
  {
    "name": "sed writing a term into a neutral folder warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "sed -i '' 's/a/AC-12/' @ROOT@/setup/a"
    },
    "expected": true
  },
  {
    "name": "a copy from the domain into a neutral folder passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cp @ROOT@/acme/a @ROOT@/setup/a"
    },
    "expected": false
  },
  {
    "name": "a subshell cd does not carry over",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "(cd @ROOT@/other) && touch a"
    },
    "expected": false
  },
  {
    "name": "sed -i inside passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "sed -i '' 's/a/b/' f"
    },
    "expected": false
  },
  {
    "name": "a term inside a longer word is not the term",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/setup/a.md",
      "content": "zetabyte"
    },
    "expected": false
  },
  {
    "name": "a term on its own still counts",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Write",
    "input": {
      "file_path": "@ROOT@/setup/a.md",
      "content": "the zeta app"
    },
    "expected": true
  },
  {
    "name": "a get tool is a read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__get_draft",
    "input": {},
    "expected": false
  },
  {
    "name": "recall is a read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__Recall-Context",
    "input": {},
    "expected": false
  },
  {
    "name": "a camelCase read is a read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__getJiraIssue",
    "input": {},
    "expected": false
  },
  {
    "name": "signing in is not a write",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__complete_authentication",
    "input": {},
    "expected": false
  },
  {
    "name": "certify is a write",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__certify_query",
    "input": {},
    "expected": true
  },
  {
    "name": "the first verb decides",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "mcp__mail__Bulk-Edit-Events",
    "input": {},
    "expected": true
  },
  {
    "name": "a write inside a loop",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "for f in a b; do cp $f @ROOT@/other/; done"
    },
    "expected": true
  },
  {
    "name": "a write inside an if",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "if true; then touch @ROOT@/other/z; fi"
    },
    "expected": true
  },
  {
    "name": "a cd inside a subshell",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "(cd @ROOT@/other && touch a)"
    },
    "expected": true
  },
  {
    "name": "pushd changes folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "pushd @ROOT@/other && touch a"
    },
    "expected": true
  },
  {
    "name": "bash -c is read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "bash -c 'echo x > @ROOT@/other/f'"
    },
    "expected": true
  },
  {
    "name": "a command substitution is read",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo $(cp a @ROOT@/other/b)"
    },
    "expected": true
  },
  {
    "name": "sudo wraps a command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "sudo tee @ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "env wraps a command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "env X=1 cp a @ROOT@/other/b"
    },
    "expected": true
  },
  {
    "name": "xargs wraps a command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls | xargs -I{} cp {} @ROOT@/other/"
    },
    "expected": true
  },
  {
    "name": "find -exec runs a command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "find . -exec cp {} @ROOT@/other/ \\;"
    },
    "expected": true
  },
  {
    "name": "rm writes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "rm -rf @ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "sed -i writes its files",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "sed -i '' 's/a/b/' @ROOT@/other/f"
    },
    "expected": true
  },
  {
    "name": "python -c writes a file",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "python3 -c \"open('@ROOT@/other/x', 'w')\""
    },
    "expected": true
  },
  {
    "name": "a redirect glued to a word",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "echo a>@ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "a redirect before the command",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "> @ROOT@/other/x ls"
    },
    "expected": true
  },
  {
    "name": "a clobber redirect",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls >|@ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "a >& file redirect",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls >& @ROOT@/other/x"
    },
    "expected": true
  },
  {
    "name": "export sets a variable",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "export D=@ROOT@/other; cp a $D/x"
    },
    "expected": true
  },
  {
    "name": "a command on a later line",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "ls\ncp a @ROOT@/other/b"
    },
    "expected": true
  },
  {
    "name": "an apostrophe in a heredoc body",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "cat <<EOF > @ROOT@/other/out\ndon't\nEOF"
    },
    "expected": true
  },
  {
    "name": "tar -C extracts into a folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "tar -xzf x.tgz -C @ROOT@/other/d"
    },
    "expected": true
  },
  {
    "name": "unzip -d extracts into a folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "unzip x.zip -d @ROOT@/other/d"
    },
    "expected": true
  },
  {
    "name": "wget -O writes a file",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "wget -O @ROOT@/other/a.zip http://x"
    },
    "expected": true
  },
  {
    "name": "gcc -o joined to its value",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gcc -o@ROOT@/other/out a.c"
    },
    "expected": true
  },
  {
    "name": "gh --method=POST is a write",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh api repos/you/x/issues --method=POST"
    },
    "expected": true
  },
  {
    "name": "gh run rerun is a write",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh run rerun 1 --repo you/x"
    },
    "expected": true
  },
  {
    "name": "gh download into another folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh release download v1 -R acme-org/app -D @ROOT@/other/rel"
    },
    "expected": true
  },
  {
    "name": "GH_REPO names the repo",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "GH_REPO=you/x gh pr comment 3 -b hi"
    },
    "expected": true
  },
  {
    "name": "a PR URL names the repo",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "gh pr comment https://github.com/you/x/pull/3 -b hi"
    },
    "expected": true
  },
  {
    "name": "git clone into another folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git clone https://github.com/acme-org/app @ROOT@/other/app"
    },
    "expected": true
  },
  {
    "name": "git worktree add into another folder",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git worktree add @ROOT@/other/wt"
    },
    "expected": true
  },
  {
    "name": "a loop reaching another folder warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "for d in @ROOT@/scratch @ROOT@/other; do f=$d/a; touch $f; done"
    },
    "expected": true
  },
  {
    "name": "find -exec rm reaches the folder find searches",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "find @ROOT@/other -name x -exec rm {} \\;"
    },
    "expected": true
  },
  {
    "name": "find -exec grep in another folder passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "find @ROOT@/other -name x -exec grep y {} \\;"
    },
    "expected": false
  },
  {
    "name": "a push to another repo's URL warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git push https://github.com/foo/bar main"
    },
    "expected": true
  },
  {
    "name": "git pull in another repo warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other pull"
    },
    "expected": true
  },
  {
    "name": "git checkout in another repo warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other checkout -b x"
    },
    "expected": true
  },
  {
    "name": "git stash list in another repo passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other stash list"
    },
    "expected": false
  },
  {
    "name": "git branch in another repo passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "git -C @ROOT@/other branch --show-current"
    },
    "expected": false
  },
  {
    "name": "python writing through a literal variable warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "python3 -c \"p='@ROOT@/other/y'; open(p,'w')\""
    },
    "expected": true
  },
  {
    "name": "python writing to scratch through a variable passes",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "python3 -c \"p='@ROOT@/scratch/y'; open(p,'w')\""
    },
    "expected": false
  },
  {
    "name": "os.system with a literal command warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "python3 -c \"import os; os.system('rm @ROOT@/other/y')\""
    },
    "expected": true
  },
  {
    "name": "subprocess with a literal list warns",
    "block": 2,
    "start": "@ROOT@/acme",
    "cwd": "@ROOT@/acme",
    "tool": "Bash",
    "input": {
      "command": "python3 -c \"import subprocess; subprocess.run(['touch', '@ROOT@/other/y'])\""
    },
    "expected": true
  }
]
