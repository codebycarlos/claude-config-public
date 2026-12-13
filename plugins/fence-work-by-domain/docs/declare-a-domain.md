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
| `deny_unowned_start` | `false` | turns off the warning on writes from a session started in a folder no domain owns. Absent leaves the warning on, and no declaration needs to set `true`. Nothing is blocked either way |
| `plugins` | `name@marketplace` strings | plugins the domain's own tooling enables for sessions started in it. The guard does not read the list |
| `ticket_prefixes` | ticket-key prefixes | the domain's tracker keys, for that domain's own plugins. The guard does not read the list: put a key pattern that should fence in `terms` |

A path that is both owned and neutral counts as neutral, which keeps the domain's terms out of it. The guard ignores other fields in the file, which lets a plugin keep its own settings there.

## A shared declaration

Entries that are neutral to every domain, such as a folder every session may edit or a repo every domain may push to, belong in one declaration instead of in each domain's own. A `domain.json` with `"shared": true` lists only `neutral_servers`, `neutral_folders`, `neutral_repos` and `neutral_starts`. The guard adds those entries to whichever domain the session starts in.

```json
{ "name": "everywhere", "shared": true, "neutral_folders": ["~/.claude/settings.json"] }
```

A shared declaration owns nothing and has no terms, so it never fences anything. The guard cannot use one that also lists `folders`, `scratch`, `repos`, `servers`, `terms`, `plugins` or `deny_unowned_start`: every call that writes then carries a warning that the guard could not check it, until the file is fixed. A shared file that cannot be read does the same. With no domain declared, a shared declaration does nothing.

## An example with two domains

```json
{ "name": "acme", "folders": ["~/Code/acme"], "repos": ["acme-org/*"], "terms": ["acme"] }
```

```json
{ "name": "zeta", "folders": ["~/Code/zeta"], "repos": ["zeta-org/*"], "terms": ["zeta"] }
```

With both plugins enabled, an `acme` session warns on a commit that mentions `zeta` and a `zeta` session warns on one that mentions `acme`. Neither file mentions the other.

## Terms

Write a term as a regex fragment. The guard wraps it so it matches only as a whole word, so `acme` does not match `acmeology`. Escape dots and use `\\b` inside JSON, as in `"caption\\.ed"` or `"\\bAC-\\d+"`.

A domain's own terms are allowed in its own repos. They carry a warning in a neutral folder or repo, and another domain's terms carry one in every repo that domain does not own.
