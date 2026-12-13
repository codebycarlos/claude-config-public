# Learning from misses

A correction is a signal that a rule failed to fire, so the fix belongs in the setup and not only
in the reply.

## The prompt

When you type a message that reads like a correction ("this is wrong", "not what I asked"), the
past-misses mod tells Claude to load the `learn-from-misses` skill, and passes along the ledger's
repeats. Messages from tools, commands and other plugins never trigger it.

## The skill

The skill walks through the same steps each time: fix the work, name the miss in your words, check
whether a rule already exists, then pick the lowest layer that would have prevented it. The layers
run from judgement to memory, an instruction file, a skill, slopcheck and a hook. A miss that
repeats at one layer moves up to the next.

## The ledger

`hooks/lib/miss-ledger.py` keeps one JSON line per miss in `~/.claude/miss-ledger.jsonl`. It only
appends.

| Command | Result |
|---|---|
| `add --said "..." --layer <layer> --change "..." [--commit SHA] [--tag T]` | Records a miss |
| `list [--tag T] [--layer L] [--limit N]` | Shows past misses |
| `repeats [--since YYYY-MM-DD]` | Shows misses that happened more than once |

Storing the commit lets a later miss be read next to the rule change that came before it.
