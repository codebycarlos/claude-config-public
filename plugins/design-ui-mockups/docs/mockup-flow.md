# The mockup flow

`design-canvas-mockup` keeps visual decisions on the canvas, where a change is quick, and
builds once at the end.

## 1. Mock up

Claude opens a design canvas and gives you the link. It starts from the codebase: it reads the
components, tokens and screens the feature touches and reuses them, naming the component each frame
reuses.

- Each round of feedback adds a row under the last one and keeps the older rows, so you can compare versions.
- Where you have not picked a direction, a row shows two or three labelled options side by side.
- Feedback is answered frame by frame, whether you paste a screenshot or comment on the canvas.
- Open decisions come as numbered questions, so a reply can be as short as `2 -> yes`.
- Before the plan, fresh agents review the canvas, each as a designer from one angle: layout, accessibility, consistency with the codebase.

Claude moves on only when you approve the boards. When the work has Figma frames, it reads them
through the Figma connector and reuses the design system in the repo.

## 2. Plan

Claude writes a plan with every technical decision, so the build needs no judgement calls: each
frame mapped to the files it changes, the data and API changes, every empty, loading and error
state, and what is out of scope. The plan links the approved row. You approve the plan.

## 3. Build

A smaller model builds from the plan and the canvas link. See [Models](models.md). Claude then
compares the running build with the approved row and sends any difference back to the same agent.
