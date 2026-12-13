# fence-work-by-domain

Keeps work for one domain (a company, a client, a personal project) from leaking into another. A session writes only inside the domain it started in, and one domain's words stay out of the commits, pull requests and branches that belong to another.

The plugin holds no domain data. Any plugin you enable can declare a domain in a `domain.json` at its root, and the guard reads all of them. Add a plugin that declares a new domain and every other domain fences it, with no change to their files.

## A declaration

```json
{
  "name": "acme",
  "folders": ["~/Code/acme", "~/Code/acme-*"],
  "repos": ["acme-org/*"],
  "scratch": ["/tmp", "~/Downloads"],
  "servers": ["linear-acme"],
  "neutral_servers": ["claude-in-chrome"],
  "terms": ["acme", "\\bAC-\\d+"]
}
```

A declaration with `"shared": true` lists only neutral entries and adds them to every domain, so a folder every domain may write to is declared once. See [declare a domain](docs/declare-a-domain.md).

## What it does

| Session started in | A write to | Result |
|---|---|---|
| `~/Code/acme` | a file or repo `acme` owns | allowed |
| `~/Code/acme` | a file or repo `zeta` owns | asks you first, whoever makes the call |
| `~/Code/acme` | a commit, pull request, branch or tag carrying a `zeta` term, aimed at a repo `zeta` does not own | asks you first, whoever makes the call |
| `~/Code/zeta` | the same, with the roles swapped | the same |

When a declaration cannot be read, or no plugin declares a domain, the guard asks instead of letting the call through.

The question is the engine's own permission dialog, so a subagent's call reaches you the same way the main session's does. If you refuse, or nobody can be asked, the agent is told that one call is refused, not the task, and to list that call in its final report.

## Guides

- [Declare a domain](docs/declare-a-domain.md): every field of `domain.json`, with examples.
- [How the fence works](docs/how-the-fence-works.md): which domain a session belongs to, what counts as a write, and what fails closed.
