# Roadmap to v1.0

v0.1.0 (Dec 9, 2026) covers SPEC Phases 1–5. This file plans the versions after it. Each version is specced (in SPEC.md or its own section) before it's built, and the same rules apply: tests, build, CHANGELOG, review.

The guiding question: **where does a scale live?** That decision (v0.3) comes before the features that depend on it.

## Decisions
- **"Library" means this file's local variables** (Dec 10, 2026). They can be read and written. Variables from published libraries in other files stay read-only and are out of scope for now.

## Open questions
- ~~Playground storage~~ **Answered (Dec 11, 2026):** in the file, shared with anyone who opens it.
- ~~Eyedropper~~ **Answered (Dec 10, 2026):** Figma doesn't give plugins the screen eyedropper. v0.2 picks from the selection (solid fill or image) and from the user's scales instead.

## v0.2: Polish and quick wins (built, in review)
- **Bug fixes:** fix what turns up in real use.
- **Contrast in the picker:** lines over the picker area for white and black backgrounds, with an AA/AAA toggle.
- **Picking from an image:** pick a color from a selected image in Figma. The main thread reads the image bytes (no network) and the UI samples them.
- **Sync status:** flag variables changed in Figma since the plugin wrote them, and rewrite them. Canvas palettes wait for v0.4.

## v0.3: Library and Playground (built, in review)
- **Fix: the Variables tab doesn't scroll.** Long lists are cut off at the bottom. Likely cause: the panel clips its overflow (`overflow: hidden`) and the table area (`.tableWrap` in `src/ui/preview/variables.css`) never scrolls.
- **Two areas:**
  - **Library:** scales tied to this file's variables.
  - **Playground:** free scales that never write variables. They can be added to the canvas, and promoted to Library.
- **Preview any scale:** a "Preview as…" control in the UI tab swaps any scale into a role (e.g. accent as brand).
- **Custom roles:** add roles such as accent or info to the color system, with their own semantic variables.
- **Info scale** (added in review, Dec 11, 2026): a blue status scale and an `info` role, optional in the color system.

## v0.4: Read existing colors
- **Import:** turn this file's existing color collections (not only ones the plugin made) into Library scales, fitting lightness, chroma and hue curves to the colors.
- **Linked palettes:** for a scale tied to variables, "Add palette to file" is replaced by a palette that updates when the scale or its variables change.
- **Palette placement** (requested Dec 11, 2026): new palettes never overlap earlier ones. The first palette creates an auto-layout frame ("Palettes"), and later palettes are added to it.
  - Open: should the frame be found again by name or by an id the plugin stores? And what happens when the user moves a palette out of it?
- **Add all palettes at once** (requested Dec 11, 2026): with 2 or more scales and no palette in the file yet, offer "Add all N palettes" in one step (one undo step), placed in the same frame. Output → Canvas → "All Library scales" already does this; the new part is offering it when it's useful.

## v0.5: Handoff
- **Export:** tokens JSON (W3C design-token format), CSS custom properties and Tailwind config, copied from the plugin.
- **Find hardcoded colors:** list fills in the selection or page that aren't variables, and offer the nearest variable.

## v0.6: Checking
- **Color-blindness simulation:** protanopia, deuteranopia, tritanopia and achromatopsia in the UI preview.
- **Contrast grid:** every step of one scale against every step of another.
- **More modes:** high-contrast Light/Dark, and several brands as modes.

## v1.0: Release
- **Quality:** a full accessibility pass (keyboard, screen reader, both themes) and a performance pass with 15+ scales.
- **State migration:** saved state from every earlier version still loads.
- **Docs and onboarding:** first-run empty states and short docs.
- **Release:** a Figma Community listing with icon, cover and description.
