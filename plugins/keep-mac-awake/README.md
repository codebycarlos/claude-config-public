# keep-mac-awake

Keeps the Mac awake while a Claude Code session is working, with the lid open or closed, on
charger or battery. Several sessions share one hold.

## Set up

Install the plugin with `/plugin install keep-mac-awake --marketplace <owner>/claude-config-public`,
then install the helper once. It needs the Swift compiler from the Command
Line Tools.

```text
sudo <plugin folder>/scripts/install.sh
```

To remove it, run `sudo <plugin folder>/scripts/uninstall.sh` before uninstalling the plugin.

## When it lets the Mac sleep

- 60 seconds after the last session stops working or starts waiting on you.
- When a session ends, its process dies or it stops reporting for two minutes.
- When the Mac runs hot, and for 10 minutes after.
- On battery at 20% or lower.
- After the hold limit (the `holdHours` setting, 1 to 24, default 24) of work. Only 10 minutes with no session working restarts the count.
- When the helper stops.

With the lid closed, on battery or when hot, the helper also puts the Mac to sleep at once. A
background command on its own does not count as work.

The plugin warns you when it holds the Mac awake on battery and when the charger is unplugged.

## Safety

The helper runs as root and only ever changes `pmset disablesleep`, restoring only what it set.
It reads a request only from a private file its user owns, naming a live process of that user,
and reads only the hold limit from it.

Another tool that turns `disablesleep` off can undo this hold until the next check, 10 seconds
at most.

## Tests

`scripts/test.sh` runs the helper's rules against a fake, and `claude plugin test <plugin folder>`
runs the session side.
