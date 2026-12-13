# learn-from-misses

Turns a correction into a lasting fix. When you say work missed the mark, Claude fixes the work first, then finds which layer failed and where the lesson should live.

```text
That's horrific, why did you write it like that?
```

| Step | What happens |
|---|---|
| Name the miss | One sentence, quoting your words |
| Check the ledger | Whether the miss already has a rule, and what was tried last time |
| Find the failed layer | Instruction file, memory, phrase check, hook or skill |
| Recommend the fix | The lightest layer that would have caught it, escalating when a repeat has a rule |

It also traces what a past session did, such as an unexplained post or commit.

The steps are in [`SKILL.md`](SKILL.md). The ledger is described in [`docs/learn-from-misses.md`](../../docs/learn-from-misses.md).
