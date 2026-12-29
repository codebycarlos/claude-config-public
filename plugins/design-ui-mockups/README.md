# design-ui-mockups

Two skills for design work a guard for what the work puts on your screen, and a warning for mock briefs. One skill mocks up a
feature on a design canvas until you approve every screen, then hands a written plan to a smaller
model to build. The other matches a Figma animation in code by fitting your screen recording.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Skill | `design-canvas-mockup` | Mock up, plan, then build, with your approval between steps |
| Skill | `match-figma-motion` | Rebuild a Figma prototype animation from your screen recording |
| Mod | screen guard | Warns when something opens on your screen, and refuses code that forces a window in front of your apps |
| Mod | mock brief warning | Warns, once per compaction, when an agent is briefed to mock before the mock-up skill is loaded |

## Install

```text
/plugin install design-ui-mockups --marketplace <owner>/claude-config-public
```

## Try it

Ask in plain words:

```text
Mock up the settings screen before we build it.
Match the card animation from this Figma prototype.
```

Claude loads the skill that fits and follows it.

## Guides

- [The mockup flow](docs/mockup-flow.md): the three stages and what Claude asks of you in each.
- [Matching Figma motion](docs/match-figma-motion.md): why it fits a recording, and the steps.
- [The screen guard](docs/screen-guard.md): what it warns about, what it refuses, and how it fails.
- [Models](docs/models.md): the builder model and how to change it.

## Settings

- `codeFolder`: the folder under your home that holds your code, `Code` by default. The screen guard treats paths outside it as scratch.
