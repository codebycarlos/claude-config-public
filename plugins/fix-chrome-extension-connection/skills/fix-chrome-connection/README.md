# fix-chrome-connection

Fixes a Claude in Chrome connection that fails with "Browser extension is not connected", then says what is left for you.

```sh
python3 -I scripts/diagnose-chrome-connection.py          # diagnose
python3 -I scripts/diagnose-chrome-connection.py --fix    # apply the reversible repairs
```

| Step | What happens |
|---|---|
| Diagnose | One finding per line |
| Fix | Reversible repairs only; rename a manifest back or restore the `.bak` file to undo |
| Report | A line starting "Tried:" |
| Ask | Only for what is yours: reload the extension, check the account |

The steps are in [`SKILL.md`](SKILL.md). Each finding is in [`docs/diagnostic.md`](../../docs/diagnostic.md).
