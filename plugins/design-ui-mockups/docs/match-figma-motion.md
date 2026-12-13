# Matching Figma motion

A prototype animation built from variants and Smart Animate gives no keyframes to read. Guessing
from end-frame renders leaves gaps, so this skill fits the animation to your own screen recording.

## Steps

1. **Rebuild the visual from Figma's source.** A read-only script reads each node's fills, effects and the differences between variants. Smart Animate between variants that differ only in an image's transform is a pan of that image.
2. **Model the pipeline.** Pixels map to image coordinates through the transform. Per-pixel features, the blur and a least-squares colour fit cover the whole travel path.
3. **Fit the recording.** Frames come out at about 10 per second, the card is located in each, and the motion position that matches best is found. Per-frame error decides between candidate models, such as a pan and a crossfade, and a cubic-bezier fits the timing.
4. **Calibrate colours.** Figma's exported renders can come out lighter than what the app draws, so colours are checked against the recording, region by region.
5. **Implement the background.** A decorative moving background is a pseudo-element sized in container query units, animating `background-position`.
6. **Screenshot the animation.** Pause the animations and seek with the Web Animations API. Overriding `animation-delay` does not reliably reach a pseudo-element.
7. **Hand over the comparison.** A side-by-side video built from seeked frames, saved in your handover folder.

Plain CSS `alternate` reverses the easing on the way back. To ease out both ways, use keyframes at
0%, 50% and 100% with a timing function on each.

## What you provide

A screen recording of the prototype, and the Figma link. The skill loads the Figma skills it
needs before any script call.
