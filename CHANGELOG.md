# Changelog

## Unreleased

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
