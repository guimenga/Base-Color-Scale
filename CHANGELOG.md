# Changelog

## Unreleased

### Phase 3 — Variables (R6)

#### Added
- **Output › Variables** (R6):
  - **Scales:** a checklist with a mini ramp and step count for each scale.
  - **Collection:** your local collections plus "New collection…" with a name field. The default is "Primitives".
  - **Name pattern:** default `color/{scale}/{step}`, with an example below it. It must contain `{step}`, it needs `{scale}` when more than one scale is checked, and it can't start or end with "/" or contain "//".
  - **Switches:** "Add CSS code syntax" and "Hide from publishing", both on by default.
  - **Footer:** a single primary button that reads "Create 55 variables", "Update N variables", "Create X, update Y" or "Variables are up to date".
  - The R2 "Add to library" button opens these options and the Variables preview, with Source and Scale folded as in the design. It doesn't write anything by itself.
- **Variables tab:**
  - A mock of Figma's local variables panel: the collections (with Semantic shown as "—"), groups you can filter by, and a Name · Value table.
  - Status badges: New, Update, Unchanged, Conflict. An Update badge's tooltip lists what changes; a Conflict shows "alias" or "not a color".
  - The header summary reads e.g. "Preview · nothing written yet", "Preview · 9 new, 2 to update" or "Up to date".
  - A button reads the file's variables again.
- **Writing primitives** (`WRITE_PRIMITIVES`). The UI plans everything (`src/lib/variables.ts`); the main thread (`src/main/variables.ts`) only carries it out.
  - **New collection:** it's created with its single mode renamed "Value".
  - **Variables:** one COLOR variable per step. Every mode of the collection gets the same value. Scopes are cleared (`[]`), "Hide from publishing" follows the switch, and WEB code syntax `var(--color-brand-50)` is set when the switch is on.
  - **Matching:** first by the stored id, but only inside the chosen collection; then by exact name. Matches are updated and renamed, everything else is created. A scale rename therefore renames its variables on the next update.
  - **Ids:** they're saved in `variableIds`, and the main thread saves them in the same undo step as the write. A toast confirms it ("Created 44, updated 11 variables"), and statuses refresh right away.
- **Conflicts:**
  - A same-named variable that isn't a color is always skipped and reported.
  - A same-named variable whose value is an alias makes the plugin ask first: **Skip them**, **Overwrite** or **Cancel**.
- **Steps that are gone** (fewer steps, or a different naming): the panel reports "2 variables are no longer in brand" and lists them. **Delete them** asks for confirmation, then deletes them in one undo step and drops their ids.
- **Palettes:** palette swatches now bind to these variables when they exist.
- **State saving:** the UI no longer writes back state that hasn't changed, which includes the state it just loaded when the plugin opens. Each save is a document change.
- **Tests:** 12 new tests for patterns, matching, conflicts, removed steps, payloads and id merging.

#### Decisions (Dec 9, 2026)
- **Modes:** every mode in the target collection gets the same value.
- **Libraries:** library collections aren't listed, so no "teamlibrary" permission is needed. Only local collections can be written to anyway.
- **Aliases:** you choose Skip, Overwrite or Cancel before anything is written.
- **Step names:** variables are tied to step names, as in the spec. Renamed steps get new variables, and the old ones are reported for the separate Delete action.
- **Code syntax off:** existing code syntax is left alone, not removed.
- **Checked scales:** none checked, or never set, means all scales. New scales are checked automatically.

### Engine
- No changes to `colorEngine.ts` or its fixtures.

### Phase 2 — Contrast + canvas (R5)

#### Added
- **Contrast tab.** The header shows "{scale} · WCAG 2.2" and a summary ("11/11 reach AA with white or black · white text from 600").
  - **White & black:** each step gets a card with "Aa" in white and black, the step name, a pin icon on the pinned step, and its white and black ratios with level badges.
  - **Custom bg:** a color field with the picker. Each card shows the step on that background with one ratio. The background color lasts for the session and is not saved in the file.
  - **APCA Lc:** an info-only checkbox (`ui.apca`, off by default). It adds an "Lc" value under each ratio.
  - **Contrast grid:** text step (rows) on background step (columns), colored by level, with a legend.
  - **Grid tooltips:** hover a cell, or focus the grid and use the arrow keys, to see e.g. "700 on 100 · 5.40:1 AA". A visually hidden table carries every ratio for screen readers.
- **Output › Canvas.**
  - Layout: Grid, Row or Column.
  - Scales: the selected scale, or all scales.
  - Labels: step name, HEX + OKLCH, WCAG 2.2 on white/black, contrast grid, APCA Lc.
  - **Replace existing palette** is checked by default. It isn't saved to the file.
  - Variables is shown but disabled until Phase 3.
  - With Output › Canvas open, the footer has a single primary "Add palette to file" (R5). Otherwise it shows the two R2 buttons.
- **Add palette to file** (`ADD_PALETTE` → `OPERATION_RESULT`). The UI builds the payload (`src/lib/palette.ts`) with every final value, and the main thread (`src/main/palette.ts`) only draws it.
  - It creates "Palette / {scale}" with auto-layout throughout: a header, 120 × 80 swatch cards (grid wraps at 6) and an optional contrast-grid frame with a legend.
  - Each new frame is centered in the viewport, selected and scrolled into view.
  - With "Replace existing" checked, a frame on the current page whose pluginData `bcs:palette` matches the scale is rebuilt in place, and its position is kept.
  - Swatch fills are bound to variables when `variableIds` exist (ready for Phase 3).
  - Inter Regular, Medium and Semi Bold are loaded first. If Inter is missing, the plugin uses the first of Roboto, Helvetica Neue, Helvetica or Arial that is available, otherwise the first family with a Regular style.
  - The whole write is one undo step (`figma.commitUndo()`), and a toast confirms it ("Added palette for brand").
- **Color picker** (requested during Phase 2; not in the spec). Clicking a color swatch opens a popover in three places: the Source base color, the Contrast custom background, and the step inspector's swatch, where the picked color becomes an L/C/H override clamped like the override fields.
  - **Mode switch:** HSV (saturation × brightness) or OKLCH (chroma × lightness, with the area outside sRGB hatched). The mode is saved in `ui.pickerMode`.
  - **Hue:** a hue slider and an eyedropper (when the runtime supports one).
  - **Values:** fields in HEX, HSL or OKLCH. This format is the same setting as the panel's Format control, so changing one changes the other.
  - **No alpha:** scales are always opaque.
  - **Keyboard:** the arrow keys move the area thumb and the hue (Shift for bigger steps), Esc closes the picker and returns focus to the swatch, and clicking outside also closes it.
  - **Live updates:** while you drag, the preview recomputes at most once per animation frame.
- Pure helpers with tests (`src/lib/contrast.ts`, `palette.ts`, `picker.ts`; 15 tests). Token tests cover the new grid colors.

#### Fixed
- Checkbox outlines now use `--bcs-control-border` (3:1). Figma's default checkbox border is too light (SC 1.4.11).

#### Decisions (confirmed Dec 9, 2026)
- **APCA** is shown as a rounded magnitude ("Lc 92"). Its sign isn't shown because the ink already tells which way round the colors are.
- **Contrast grid colors:** the preview grid uses grays by level (light theme: AAA `#1E1E1E`, AA `#6E6E6E`, AA Large `#C4C4C4`, Fail white with a border), as in the design. In the dark theme the grays are inverted. The canvas grid uses the light grays and adds the ratio to one decimal, floored.
- **Palette frame header:** the frame starts with the scale name and a details line (source HEX, pin, step count, "WCAG 2.2"). The spec doesn't mention a header.
- **Pin marker on the canvas:** the pinned step's name reads "400 · pinned".
- **Custom background:** kept for the session only, not saved in the file.

#### Still disabled
- Variables output and "Add to library" (Phase 3), "+" and System (Phases 4–5), Dark preview mode.

### Engine
- No changes to `colorEngine.ts` or its fixtures.

### Phase 1 — Engine + one scale (R1, R2, R3)

#### Added
- Plugin scaffold (create-figma-plugin v4, `plugin/preact-resizable`), `documentAccess: dynamic-page`, no network access. Vitest for unit tests. TypeScript pinned to 5.9 (the build's typecheck does not run on TypeScript 7).
- Typed UI ↔ main events (`src/types/events.ts`) and the `PluginState` model (`src/types/state.ts`).
- State persistence: saved to `figma.root` pluginData `bcs:state` (debounced 500 ms); unreadable state is kept under `bcs:state:backup` and the plugin starts fresh. Window size is saved per user in clientStorage (default 880 × 640, minimum 720 × 560).
- Pure helpers with tests in `src/lib/`: name validation, state validation/migration, scale edits (locking, clamped overrides, curve resets, step count, custom names), display formatting and ink auto-pick.
- UI tokens (`src/ui/tokens.css`) for Figma light and dark themes, overriding Figma's brand blue (`#006FD1`), secondary text (`#6E6E6E`) and the focus ring. `tokens.test.ts` checks every text pair at 4.5:1 and every focus/control/graph pair at 3:1 in both themes.
- R1 New scale: name (slug-validated), HEX/HSL/OKLCH input with error state, eyedropper (when the runtime supports it), "Use selected layer", pin to step (Auto + every step) or hue only. Live preview with ramp, three fact cards, engine warnings.
- R2 Scale: rail item, scale header, Source summary, steps stepper (3–20), naming (50–950, 100s, 1–n, Custom…), compact L/C/H curves with presets. "In use" preview with sample components and floored ratio captions; failing pairs are flagged in text.
- R3 Curves: large L/C/H graphs with axis, tooltip, presets, legend and per-curve Reset. Step inspector with HEX/OKLCH/HSL copy, L/C/H overrides (applied on Enter or blur), lock, contrast on white/black, best text step, Reset step, Copy HEX. Esc closes the inspector.
- Curve points: drag (one recompute per animation frame), arrow keys (L ±0.005, C ±0.002, H ±1°, Shift ×10), Left/Right/Home/End to move between points, Enter to inspect, Delete/Backspace or double-click to reset. Lightness overrides stay between their neighbours; chroma overrides stay inside sRGB.

#### Decisions (SPEC §16)
- Default lightness range stays linear 0.975 → 0.24.
- Default pin is the closest-lightness step (Auto).
- With steps ≠ 11, 50–950 shows as 100s and is disabled in the dropdown; returning to 11 restores it.
- Changing the step count clears overrides and locks (they are indexed by step). The stepper's tooltip says so.
- A locked step's color is stored as an override right before any curve change (preset, range, peak, hue shift, reset). Locked steps keep their override when a curve is reset; "Reset step" removes both override and lock.

#### Not in Phase 1 (shown disabled)
- "+" Add scales (Phase 4), System (Phase 5), Output section and footer actions (Phases 2–3), Contrast/Variables/UI tabs, Dark preview mode.

### Engine
- No changes to `colorEngine.ts` or its fixtures.

## 0.0.0
- `docs/SPEC.md`: product and build spec (8 screens, 5 phases).
- `CLAUDE.md`: working rules for Claude Code.
- `src/engine/colorEngine.ts`: reference OKLCH color engine (parsing, OKLCH ↔ sRGB, gamut mapping, WCAG 2.2 contrast, APCA info, scale generation with curves/pin/overrides, scale suggestions, semantic roles with auto-pick, variable naming helpers).
- `src/engine/colorEngine.test.ts`: 27 tests with the fixtures used in the Figma designs.
