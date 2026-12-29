# Design QA

final result: passed

## Comparison target

- Source visual: `C:\Users\patan\.codex\generated_images\01a2c09a-e7aa-7de3-8cc5-73d2289c18f1\exec-aff62e62-9387-4f53-86d3-d6f2923ee180.png` (1487 × 1058 px, revised selected concept).
- Implementation: `http://localhost:4321/projects/harbour/`.
- Implementation screenshot: `C:\Users\patan\.codex\visualizations\2026\12\29\01a2c09a-e7aa-7de3-8cc5-73d2289c18f1\harbour-project-time-machine.png` (1440 × 1024 CSS px, device scale factor 1).
- State: Harbour exhibit, Need stage selected. Build and Boundaries controls were also opened and their content updates were confirmed.

## Evidence and review

- Desktop screenshot comparison confirms the graph and ribbon form the visual focus, with the heading and project metadata above and evidence columns below.
- The implementation adapts the concept to Harbour's documented project details. It does not claim the sample design's fictional project history, code diff, interface, or shipped iterations.
- The Lab route shows the Kinetic Hourglass and ASCII Whirlpool only. Camera access remains an explicit opt-in inside the ASCII experiment.
- The first desktop pass showed a dim graph and excessive vertical offset. The graph contrast and exhibit spacing were adjusted, then the final screenshot was recaptured and reviewed at 1440 × 1024.
- No P0, P1, or P2 visual issue remains in the reviewed desktop capture.

## Fidelity surfaces

- Typography: existing Geist and monospace tokens, with an italic serif accent, retain the site's type system.
- Spacing: heading, three-stage rail, and evidence columns fit in the 1440 × 1024 capture; the exhibit scales through responsive CSS and includes reduced-motion handling.
- Color: the dark graphite surface and moss/indigo graph accents follow the selected direction and keep text readable.
- Asset: the generated graph/ribbon image is visible behind the exhibit without covering its copy.
- Content: all stage notes are based on Harbour's existing problem, approach, and project notes; they are not presented as historical version records.

## Verification

- `npm run build` completed successfully. Vite emitted its existing warning about chunks larger than 500 kB after minification.
- `git diff --check` reported no whitespace errors. Git reported line-ending conversion notices for the two Astro files.

## Responsive follow-up

- Added shared layout guardrails in `src/styles/responsive.css`, imported by `BaseLayout.astro`. The exhibit stacks its stage rail and readout on narrow screens and keeps text and metadata from forcing page overflow.
- Swept 10 routes at widths from 240 px through 3840 px (including 320, 375, 768, 1024, 1440, and 2560 px). No horizontal overflow was detected.
- Rebuilt after the final Lab page change. `npm run build` passed; Vite still reports the existing chunk-size warning above 500 kB.
- The Lab page contains the Kinetic Hourglass and ASCII portal, as requested.
