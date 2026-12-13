# fence-work-by-domain

Keeps work for one domain (a company, a client, a personal project) from leaking into another. A session writes only inside the domain it started in, and one domain's words stay out of the commits, pull requests and branches that belong to another.

## What it adds

A call that crosses the fence still runs. The agent that made it reads a warning after the result, so no prompt appears and nothing waits on you.

| Session started in | A write to | Result |
|---|---|---|
| `~/Code/acme` | a file or repo `acme` owns | no warning |
| `~/Code/acme` | a file, repo, commit, branch or pull request that belongs to `zeta` | runs, with a warning |
| a folder no domain owns | anything outside scratch | runs, with a warning |

## Install

```text
/plugin install fence-work-by-domain --marketplace codebycarlos/claude-config-public
```

## Try it

The plugin holds no domain data. Any enabled plugin declares a domain in a `domain.json` at its root:

```json
{
  "name": "acme",
  "folders": ["~/Code/acme", "~/Code/acme-*"],
  "repos": ["acme-org/*"],
  "terms": ["acme", "\\bAC-\\d+"]
}
```

Start a session in `~/Code/acme`, write a file under another domain's folder, and the result carries a warning.

## Guides

- [Declare a domain](docs/declare-a-domain.md): every field of `domain.json`, shared declarations and examples.
- [How the fence works](docs/how-the-fence-works.md): which domain a session belongs to, what counts as a write, and what happens when the guard cannot tell.
