# design-canvas-mockup

Mocks up a feature on a Claude Design canvas until you approve every screen, writes a plan holding every technical decision, then hands the build to a smaller model.

```text
Mock up the settings screen before we build it.
```

| Stage | Result | You decide |
|---|---|---|
| 1. Mock up | A canvas link, one row per round of feedback | Approve every board |
| 2. Plan | Each frame mapped to files and components | Approve the plan |
| 3. Build | The builder model implements the plan | Review the result |

The steps are in [`SKILL.md`](SKILL.md). The flow is in [`docs/mockup-flow.md`](../../docs/mockup-flow.md), and the builder model in [`docs/models.md`](../../docs/models.md).
