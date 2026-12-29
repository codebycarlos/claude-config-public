---
name: design-canvas-mockup
description: >-
  Mocks up a feature on a Claude Design canvas until the user approves every
  screen, writes a plan holding every technical decision, then hands the build
  to a smaller model. Use whenever asked for a design mock, a mock-up or visual
  mocks of any size, including a small change to one control, to mock up a
  feature or screens, design something before building it, or iterate on a
  design with Claude. Mocks are canvases, not screenshots; an interactive demo that hinges on
  hover or text selection can be an HTML file.
metadata:
  version: "4.3.0"
---

# Claude mockup

A change to a mockup needs seconds, but a change to a real build needs minutes of fixing.
Make every visual decision on the canvas first, and build once.

## Canvas, not screenshots

A design mock is a Design canvas, even for one small control. Don't mock it by patching a
copy of the real code and rendering images, unless the user asks for images.

The reason is speed. One side-by-side test mocked one small control, once each way:

| Step | Canvas | Rendered images |
|---|---|---|
| First mock | 40 seconds | 66 seconds |
| One tweak | 13 seconds | 89 seconds |

Both used about the same number of tokens. A mock goes through many rounds of tweaks.

Render from the real code only to check the approved design once it is built.

## When an HTML mock fits better

Some ideas can only be judged by using them: hover effects, selecting text, a popup that
follows the pointer. For those, build a self-contained interactive HTML file in
`~/Downloads/<topic>/`, and say that you chose HTML and why. This also goes into the brief
of any agent asked to mock. Layout, states and side-by-side options stay on the canvas.

## 1. Mock up

Open a Design canvas: the Artifact tool's `quickstart` with `intent: "design"`, or
`/design <brief>` in Claude Code. Give the user its link.

- **Start from the codebase.** Before drawing anything, read the components, tokens and
  screens the feature touches, and evolve them. Don't invent new components. Name the
  component each frame reuses.
- **One row per version.** Each round of feedback adds a new row under the last one, with
  the changes made. Keep every older row, since comparing versions is how the user spots a regression.
- **Show options side by side.** Where the user hasn't picked a direction, put two or three
  options in one row and label each one.
- **Handle feedback per frame.** The user may paste a screenshot of a frame or comment on the
  canvas. Answer each point against the frame it names.
- **Quiz the user.** Ask numbered questions about the open decisions, so they can reply
  "2 -> yes" without rereading the boards.
- **Review before the plan.** When the user thinks the boards are done, send the canvas link
  to a few fresh agents, each one reviewing as a designer from a different angle (layout,
  accessibility, consistency with the codebase). Add a new row with any fixes the user
  accepts.

Move on only when the user approves the boards.
- **Build from the real sources.** When the work has Figma frames, read them through the Figma MCP, and reuse the design system and the components in the repo's UI libraries (for example a shared `components/Pill`). Where there are frames and the Figma MCP is not signed in, stop and get it signed in before drawing. Before the first board, confirm the Figma read succeeded (when there are frames) and list the repo components you reuse.

## 2. Plan

Write a plan holding every technical decision, so the build needs no judgement calls:

- each frame mapped to the files and components it changes
- data, state and API changes
- edge states the boards show (empty, loading, error)
- what is out of scope

Link the approved row of the canvas from the plan. The user approves the plan.

## 3. Build

Hand the plan and the canvas link to a smaller model: the `builder` model in this plugin's `models.json`. When it
finishes, compare the running build against the approved row, and send any differences
back to the same agent.
