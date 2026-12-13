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
| `~/Code/acme` | a file or repo `zeta` owns | the main session asks you first; a subagent is refused at once |
| `~/Code/acme` | a commit, pull request, branch or tag carrying a `zeta` term, aimed at a repo `zeta` does not own | the same |
| `~/Code/zeta` | the same, with the roles swapped | the same |

When a declaration cannot be read, or no plugin declares a domain, the guard holds back every call that writes, by the same rule: the main session asks, a subagent is refused. A call that only reads still runs.

Only the main session asks, in the engine's own permission dialog. A subagent's call is never put to you, because the engine holds an asked call until someone answers, with no time limit, and a background agent would sit blocked on a dialog you may not see. The subagent reads a refusal at once. It names the rule, says only that one call is blocked, and tells the agent to carry on and list the call in its final report, so the main session can run it.

## Guides

- [Declare a domain](docs/declare-a-domain.md): every field of `domain.json`, with examples.
- [How the fence works](docs/how-the-fence-works.md): which domain a session belongs to, what counts as a write, and what fails closed.
