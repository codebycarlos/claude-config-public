# check-writing-rules

Makes Claude follow a set of writing rules. The writing guide sits in every session, and checks catch
banned phrasing and over-long text in replies and in anything that leaves the session: commit
messages, pull request text, tickets, Slack messages. A critic agent and a fact-checker agent give
a draft a fresh read.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Tool | `slopcheck` | Checks a draft against the rules and returns each hit with its fix |
| Agent | `writing-critic` | Reads a draft cold and fixes it; its pass is what outgoing copy needs |
| Agent | `fact-checker` | Checks every number, name and quote in a finished document |
| Skill | `document-style` | The extra rules a long document needs |
| Skill | `learn-from-misses` | Turns a correction into a lasting fix and keeps a ledger of misses |
| Command | `/copy-draft` | Copies the last quoted or fenced draft to the clipboard |
| Mods | reply guard, outgoing-copy guard, concision warning, past-misses prompt, ticket-key follow-up, writing guide | See the guides |

## Install

```text
/plugin install check-writing-rules --marketplace codebycarlos/claude-config-public
```

## Try it

```sh
python3 hooks/lib/slopcheck.py --for commit message.txt
```

The first line says how many confirmed hits the file has, for example
`message.txt: clean of rule hits, 45 words`. Each hit comes with the wording to use instead.
Destinations are `chat`, `slack`, `commit`, `pr`, `ticket`, `doc`, `notion` and `setup`.

## Guides

- [Slopcheck and the outgoing-copy guard](docs/slopcheck.md): what the check runs, the word ceilings, the critic stamp and the overrides.
- [Reply checks](docs/reply-checks.md): the length budget, draft checks, the concision warning, the ticket-key follow-up and `/copy-draft`.
- [Learning from misses](docs/learn-from-misses.md): the ledger and the prompt that loads the skill.
- [Agents, skills and models](docs/agents-and-skills.md): the critic, the fact-checker, the two skills and the pinned models.
- [Setup](docs/setup.md): the voice folder, the guide file and the switches.
