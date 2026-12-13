# Policy

The guards carry mechanisms. The rules about how a team works come from the declaration of the domain that owns the session's start folder, in its `policy` section. The domain-declaration guide of the plugin that reads the declarations describes the declaration and the layout of the policy.

A session in a folder no domain owns has an empty policy, and a domain that declares none has the same. Every key is optional, and an absent key means no rule: each guard below does nothing until a domain asks for it.

| Key | Guard | What it does when set |
|---|---|---|
| `branch.pattern` | Branch guard | Refuses a new branch whose name does not match |
| `branch.release_pattern` | Branch guard | Exempts a matching name from `branch.pattern` and `branch.deny_prefixes` |
| `branch.deny_prefixes` | Branch guard | Refuses a new branch whose name starts with one of them |
| `commit.ticket_keys` | Commit guard | `"deny"` refuses a ticket key in a message. `CLAUDE_ALLOW_TICKET_KEYS=1` lifts it |
| `commit.deny_trailers` | Commit guard | Refuses a message with a line matching one of the regexes (case-insensitive) |
| `commit.style_patterns` | Commit guard | Refuses a message matching `pattern` (case-insensitive, `^` and `$` match at each line) and shows `message` |
| `merge.deny_gh_merge` | Push guard | Refuses `gh pr merge` unless `CLAUDE_ALLOW_MERGE=1` or the repo is yours |
| `merge.reason` | Push guard | The sentence shown with that refusal |
| `push.lint_command` | Lint before push | The linter, relative to the checkout, run on the changed files before a push. It has to print ESLint's JSON format |
| `push.lint_files_glob` | Lint before push | Limits the changed files that are linted |
| `workflow.required_skill` | Workflow guard | Refuses a push or a write to GitHub until the skill has been loaded, in a project that enables its plugin |
| `checker_tool` | Commit and push guards | The writing checker tool that instruction files and new commit messages go through. With none declared, those checks do not run |

The guards read the policy through the `policy` tool that the plugin reading domain declarations registers. Without that plugin every policy is empty.

Some rules never depend on a domain: agent attribution in a commit message (`Co-Authored-By`, "Generated with", the claude.ai link), an agent as author or committer, `git branch -f` with no start point, repo identity writes and the push checks on hashes, emptying and stranding.
