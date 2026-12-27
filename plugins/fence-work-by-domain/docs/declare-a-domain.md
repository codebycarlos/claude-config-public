# Declare a domain

A plugin declares a domain with a file named `domain.json` at its root. The plugin has to be installed and enabled, and it can ship anything else too. A plugin that exists only to declare a domain needs no code.

## Fields

Only `folders` is required. Every list holds strings.

| Field | Holds | Used for |
|---|---|---|
| `name` | the domain's name | messages. The plugin's name when absent |
| `folders` | paths and globs, with `~` allowed | what the domain owns. A git worktree whose main checkout sits in one belongs to it too |
| `repos` | GitHub `owner/name` globs | a checkout whose `origin` matches belongs to the domain wherever it sits on disk |
| `scratch` | paths | places the domain's sessions may write anything into |
| `servers` | connector (MCP server) names | connectors the domain owns |
| `neutral_servers` | connector names | connectors its sessions may also write to |
| `neutral_folders` | paths | places its sessions may write into, with none of its own terms |
| `neutral_repos` | GitHub globs | the same, for repos |
| `terms` | case-insensitive regexes, matched as whole words | the words that belong to the domain: product names, ticket prefixes |
| `precedence` | a whole number, 0 when absent | which domain applies when two own the start folder |
| `neutral_starts` | paths | start folders no domain owns that carry no warning |
| `deny_unowned_start` | `true` | opts in to a warning on writes from a session started in a folder no domain owns, outside scratch and outside the session's own start folder. Absent or `false` leaves such a session unguarded, and `false` in one declaration never cancels another's `true`. Nothing is blocked either way |
| `policy` | an object | the domain's own rules for other plugins to read: branch names, commits, merging, pushing, the workflow and the writing checker. Every key is optional and absent means no rule. See "Policy" below |
| `guide` | a path, `~` allowed | the domain's ways-of-working document. A session that started outside the domain and works in its folders is pointed at it once. See "Guide and forbidden commands" |
| `forbidden_commands` | a list of `{ "pattern", "reason" }` | shell commands that warn with the reason when run in the domain. `pattern` is a regex tested against the whole command |
| `plugins` | `name@marketplace` strings | plugins the domain's own tooling enables for sessions started in it. The guard does not read the list |
| `ticket_prefixes` | ticket-key prefixes | the domain's tracker keys, for that domain's own plugins. The guard does not read the list: put a key pattern that should fence in `terms` |

A path that is both owned and neutral counts as neutral, which keeps the domain's terms out of it. The guard ignores other fields in the file, which lets a plugin keep its own settings there.

## A shared declaration

Entries that are neutral to every domain, such as a folder every session may edit or a repo every domain may push to, belong in one declaration instead of in each domain's own. A `domain.json` with `"shared": true` lists only `neutral_servers`, `neutral_folders`, `neutral_repos` and `neutral_starts`. The guard adds those entries to whichever domain the session starts in.

```json
{ "name": "everywhere", "shared": true, "neutral_folders": ["~/.claude/settings.json"] }
```

A shared declaration owns nothing and has no terms, so it never fences anything. The guard cannot use one that also lists `folders`, `scratch`, `repos`, `servers`, `terms`, `plugins`, `policy` or `deny_unowned_start`: every call that writes then carries a warning that the guard could not check it, until the file is fixed. A shared file that cannot be read does the same. With no domain declared, a shared declaration does nothing.

## Policy

The rules about how a domain's people work live in its declaration. The core plugin carries the mechanism and never the rule: it reads `policy` from the domain that owns the session's start folder. An unowned folder has an empty policy, and so does a domain that sets none. Every key is optional and every default is open: an absent key, or one with the wrong type, adds no rule.

```json
{
  "folders": ["~/Code/acme"],
  "policy": {
    "branch": { "pattern": "^[a-z]+/[a-z0-9-]+$", "release_pattern": "^release/", "deny_prefixes": ["wip/"] },
    "commit": {
      "ticket_keys": "deny",
      "deny_trailers": ["^Co-Authored-By:"],
      "require_critic_stamp": true,
      "style_patterns": [{ "pattern": "\\.$", "label": "full stop", "message": "End the subject without a full stop." }]
    },
    "merge": { "deny_gh_merge": true, "reason": "Merging happens in the merge queue." },
    "push": { "lint_command": "bun run lint", "lint_files_glob": "**/*.ts" },
    "workflow": { "required_skill": { "plugin": "acme-workflow@acme-config", "skill": "ship-changes" } },
    "checker_tool": "mcp__acme-writing__check"
  }
}
```

| Key | Holds | Means when set |
|---|---|---|
| `branch.pattern` | a regex string | a new branch name has to match it |
| `branch.release_pattern` | a regex string | a branch name matching it is a release branch and is exempt from `pattern` |
| `branch.deny_prefixes` | strings | a new branch name may not start with any of them |
| `commit.ticket_keys` | `"deny"` or `"allow"` | `"deny"` refuses a ticket key in a commit message, `"allow"` and absent permit one |
| `commit.require_critic_stamp` | `true` | a commit message needs the writing-critic stamp before the commit runs. Absent means the commit needs none, and the slopcheck and length checks still apply |
| `commit.deny_trailers` | regex strings | a commit message line matching one is refused |
| `commit.style_patterns` | `{ pattern, label, message }` objects | a commit message matching `pattern` is flagged with `label` and `message` |
| `merge.deny_gh_merge` | `true` | `gh pr merge` is refused |
| `merge.reason` | a string | the sentence shown with that refusal |
| `push.lint_command` | a command string | run before a push |
| `push.lint_files_glob` | a glob | the changed files that make `lint_command` run. Absent means every push |
| `workflow.required_skill` | `{ plugin, skill }` | the skill, as a `name@marketplace` plugin key and a skill name, that has to be enabled before the enforcing plugin treats its workflow rules as met |
| `checker_tool` | an MCP tool name | the writing checker tool a plugin points people at |

### Reading it

The reader is `readPolicy($)` in `hooks/fence-work-by-domain/policy.ts` of this plugin. It picks the domain that owns the session's start folder, as the guard does, and returns that declaration's `policy` with each wrong-typed key dropped. `policyOf(data)` does the same for one declaration's data. A shared declaration cannot carry `policy`.

Another installed plugin cannot import the reader, so the plugin also registers a tool. Call `mcp__fence-work-by-domain__policy` with no input through `$.tool.call`. It returns the policy as a JSON string: the owning domain's, or `{}` for a session in no domain. A plugin that finds the tool missing treats it as an empty policy.

A plugin that should act only in its own domain calls `mcp__fence-work-by-domain__owns` with `{ "plugin": "name@marketplace" }`. It returns `{"declared": ..., "owned": ...}` as a JSON string: `declared` says some domain lists the plugin in `plugins`, and `owned` says the domain that owns the session's start folder lists it. A plugin that is declared and not owned has no business in this session. One that is not declared, or a missing tool, means no domain claims it, so it acts as before.

A plugin that keeps product names out of a repo calls `mcp__fence-work-by-domain__foreign_terms` with `{ "repo": "owner/name" }`. It returns `{"domains": [{"name": ..., "pattern": ...}], "problems": [...]}` as a JSON string: one case-insensitive pattern for each domain that does not own the repo, and the declarations that could not be read.

## Guide and forbidden commands

Both keys are optional, and a declaration that sets neither says nothing extra. Both add a note after the call and block nothing.

```json
{
  "folders": ["~/Code/acme"],
  "guide": "~/Code/acme/docs/ways-of-working/AGENTS.md",
  "forbidden_commands": [
    { "pattern": "\\bgit\\s+push\\b[^;&|]*\\bmain\\b", "reason": "Branches reach main through the merge queue." }
  ]
}
```

- **Guide:** a call whose folder or file path is in the domain, from a session that started outside it, adds one line pointing at the guide. It appears once for each domain in a session. A session that started in the domain gets nothing, since its own instructions already load the guide.
- **Forbidden commands:** a Bash command that matches a pattern warns with its reason when the session started in the domain or the command runs in the domain's folders. A pattern that is not a valid regex, and an entry with no reason, add no rule.
- **Where they apply:** a shared declaration may not set either key. `CLAUDE_DOMAIN_OVERRIDE=1` silences them with the rest of the guard.

## An example with two domains

```json
{ "name": "acme", "folders": ["~/Code/acme"], "repos": ["acme-org/*"], "terms": ["acme"] }
```

```json
{ "name": "zeta", "folders": ["~/Code/zeta"], "repos": ["zeta-org/*"], "terms": ["zeta"] }
```

With both plugins enabled, an `acme` session warns on a commit that mentions `zeta` and a `zeta` session warns on one that mentions `acme`. Neither file mentions the other.

## Terms

Write a term as a regex fragment. The guard wraps it so it matches only as a whole word, so `acme` does not match `acmeology`. Escape dots and use `\\b` inside JSON, as in `"acme\\.app"` or `"\\bAC-\\d+"`.

A domain's own terms are allowed in its own repos. They carry a warning in a neutral folder or repo, and another domain's terms carry one in every repo that domain does not own.
