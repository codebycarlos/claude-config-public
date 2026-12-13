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

A call that crosses the fence still runs. The agent that made it reads a warning after the result, naming the call and what to do about it. No prompt appears, so nothing waits on you.

| Session started in | A write to | Result |
|---|---|---|
| `~/Code/acme` | a file or repo `acme` owns | no warning |
| `~/Code/acme` | a file or repo `zeta` owns | runs, with a warning |
| `~/Code/acme` | a commit, pull request, branch or tag carrying a `zeta` term, aimed at a repo `zeta` does not own | the same |
| `~/Code/zeta` | the same, with the roles swapped | the same |
| a folder no domain owns | anything outside scratch | runs, with a warning, unless a declaration sets `deny_unowned_start` to `false` |

When a declaration cannot be read, or no plugin declares a domain, every call that writes carries a warning saying the guard could not check it. A call that only reads carries none.

The warning reaches a subagent in the same way. Because nothing is asked, no call can sit waiting on a dialog you may not see.

## Guides

- [Declare a domain](docs/declare-a-domain.md): every field of `domain.json`, with examples.
- [How the fence works](docs/how-the-fence-works.md): which domain a session belongs to, what counts as a write, and what happens when the guard cannot tell.
