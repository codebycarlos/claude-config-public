# Agents, skills and models

## writing-critic

A fresh-context agent that reads a draft against the writing rules and fixes it, including
slopcheck hits. It is the only thing that adds a critic stamp. Pass it a file path and send the
text it hands back unchanged, since any edit after its pass needs another one.

## fact-checker

A fresh-context agent that checks every number, name and quote in a finished document and returns
a claim table. Use it before publishing a page, ticket body or write-up.

It checks facts only. For wording, use the critic. To try to break code or an argument, use a
review agent built for that.

## document-style

The rules a long document needs on top of the always-on guide: name the reader first, structure,
formatting for each destination, procedures, and editing a document that already exists. It does
not repeat the guide.

## learn-from-misses

See [Learning from misses](learn-from-misses.md).

## Models

`models.json` names each model once.

| Key | Used by |
|---|---|
| `default` | The agents and skills, stamped into their `model:` line |
| `grader` | The concision warning |

Change a model in `models.json`, then run the stamping script in the maintenance plugin so the
agent files follow.
