# Base Color Scale — Product & Build Spec

Version 1.0 · Dec 8, 2026 · Owner: guimenga
Repo: https://github.com/guimenga/Base-Color-Scale
Designs: Figma file "Color-scale-plugin", page "Round 2 — E + D merged"

This document describes what to build. `CLAUDE.md` describes how to work in the repo. The reference implementation of all color math is `src/engine/colorEngine.ts`, and its fixtures in `colorEngine.test.ts` are the source of truth for numbers shown in the designs.

---

## 1. Summary

A Figma plugin that turns one color into a perceptually uniform OKLCH scale, lets the user shape that scale with lightness, chroma and hue curves, checks every step against WCAG 2.2, and writes the result to the file as a documented palette and/or Figma variables. Several scales (brand, neutral, status) can live side by side and be combined into a semantic color system with Light and Dark modes.

## 2. Goals and non-goals

**Goals (v1)**
- One color in (HEX, HSL, OKLCH or the selected layer's fill) → an 11-step (configurable 3–20) OKLCH scale, with the exact input color kept on a step or only its hue used.
- Direct manipulation of the Lightness, Chroma and Hue curves, compact in the panel and large in the preview.
- WCAG 2.2 contrast for every step against white and black, plus a step-against-step contrast grid.
- "Add palette to file": a labeled palette on the canvas.
- "Add to library": local Figma variables (primitives), created or updated, never duplicated.
- Multiple scales, with suggestions (tinted neutral, success, warning, critical, harmonies).
- A semantic color system (surface + ink pairs, lines) for Light and Dark, with automatic contrast fixes, a live sample UI and a semantic variables collection that aliases the primitives.

**Non-goals (v1)**
- Display-P3 gamut (sRGB only; keep the engine ready for it).
- APCA as a pass/fail requirement (shown as information only, off by default).
- Exporting code files (CSS, JSON, Tailwind). Planned later.
- Editing variables that live in a library file (only local variables are written).
- FigJam, Slides, Dev Mode, codegen.

## 3. Hard rules

1. **WCAG 2.2 is the requirement.** Text pairs need 4.5:1 (AA), 7:1 is AAA, 3:1 is "AA Large" (large text only). UI component boundaries and focus indicators need 3:1 (SC 1.4.11). APCA (APCA-W3 0.0.98G-4g) may be shown as extra information only.
2. **Never round before comparing.** Compare raw ratios. Display with `formatRatio()`, which floors to 2 decimals so 4.499 shows as "4.49", never "4.50". Lists may show 1 decimal, also floored. (The Figma mock-ups show rounded values, so some displayed numbers differ by 0.01; the engine is correct.)
3. **The plugin's own UI meets AA** in both Figma themes (see §8). Figma's default blue `#0D99FF` with white text is 2.99:1 and its gray secondary text `#808080` is 3.95:1, so both are overridden.
4. **Preview before writing.** Nothing is written to the file until the user presses an action button. Every write is one undo step (`figma.commitUndo()` after the write).
5. **Never delete user content without explicit confirmation**, including variables that are no longer part of a scale.
6. **The engine is pure.** No Figma API and no DOM in `src/engine/*`. The UI computes; the main thread writes exactly what the UI sends.

## 4. Tech stack and setup

- **create-figma-plugin** (v4) with the `plugin/preact-resizable` template: `npx --yes create-figma-plugin`.
- TypeScript (strict), Preact, `@create-figma-plugin/ui` components and `@create-figma-plugin/utilities` (`showUI`, `emit`, `on`, `once`, `loadSettingsAsync`, `saveSettingsAsync`, `loadFontsAsync`).
- Vitest for engine tests (`npm i -D vitest`, script `"test": "vitest run"`).
- Build: `npm run build` (`build-figma-plugin --typecheck --minify`), watch: `npm run watch`. `manifest.json` is generated on build; never edit it by hand.

`package.json` → `"figma-plugin"`:

```json
{
  "editorType": ["figma"],
  "name": "Base Color Scale",
  "main": "src/main.ts",
  "ui": "src/ui.tsx",
  "documentAccess": "dynamic-page",
  "networkAccess": { "allowedDomains": ["none"] }
}
```

`documentAccess: "dynamic-page"` means only async document APIs may be used (`getNodeByIdAsync`, `getLocalVariablesAsync`, `getLocalVariableCollectionsAsync`, `getVariableByIdAsync`, …).

**Window:** default 880 × 640, minimum 720 × 560, resizable. Persist the last size in `clientStorage`.

**Suggested structure**

```
src/
  main.ts                 # entry: showUI, event wiring
  main/
    selection.ts          # read the selected layer's fill
    palette.ts            # Add palette to file
    variables.ts          # primitives + semantic collections
    state.ts              # pluginData load/save, migrations
  ui.tsx                  # entry: render(App)
  ui/
    App.tsx
    store.ts              # state + actions (Preact signals or a reducer)
    layout/  Rail.tsx  Panel.tsx  Preview.tsx
    panel/   SourceSection.tsx  ScaleSection.tsx  OutputSection.tsx  StepInspector.tsx  SystemRoles.tsx  PairEditor.tsx
    preview/ InUse.tsx  Curves.tsx  Contrast.tsx  Variables.tsx  SampleApp.tsx
    components/ CurveGraph.tsx  RampStrip.tsx  RatioBadge.tsx  RailItem.tsx  Popover.tsx
    tokens.css
  engine/
    colorEngine.ts        # reference implementation (given)
    colorEngine.test.ts   # fixtures (given)
  types/
    events.ts             # typed UI <-> main events
    state.ts
docs/
  SPEC.md
CHANGELOG.md
```

## 5. Architecture

```
┌──────────── UI iframe (Preact) ────────────┐        ┌──────── main thread ────────┐
│ store (PluginState) ── engine (pure TS)    │  emit  │ selection, canvas, variables │
│ Rail · Panel · Preview                     │ ─────► │ pluginData, clientStorage    │
│                                            │ ◄───── │                              │
└────────────────────────────────────────────┘   on   └──────────────────────────────┘
```

**Events** (define each as an `EventHandler` type in `src/types/events.ts`):

| Direction | Event | Payload |
|---|---|---|
| main → UI | `STATE_LOADED` | `PluginState` (or default) + Figma theme |
| main → UI | `SELECTION_CHANGED` | `{ hasSolidFill: boolean; hex?: string }` |
| UI → main | `SAVE_STATE` | `PluginState` (debounced 500 ms) |
| UI → main | `READ_SELECTION_COLOR` | — → main replies `SELECTION_COLOR { hex } \| { error }` |
| UI → main | `ADD_PALETTE` | `PalettePayload` (§11) |
| UI → main | `WRITE_PRIMITIVES` | `PrimitivesPayload` (§12) |
| UI → main | `WRITE_SEMANTIC` | `SemanticPayload` (§13) |
| UI → main | `RESIZE` | `{ width, height }` |
| main → UI | `OPERATION_RESULT` | `{ action, ok, created, updated, skipped, warnings[], error? }` |

Payloads carry final hex/RGB values computed in the UI, so canvas and variables always match the preview.

## 6. Data model

```ts
interface PluginState {
  version: 1
  scales: ScaleConfig[]              // order = rail order
  activeView: { kind: 'scale'; scaleId: string } | { kind: 'system' } | { kind: 'new' }
  system: SystemConfig | null
  output: OutputPrefs
  ui: { previewTab: 'in-use' | 'curves' | 'contrast' | 'variables' | 'ui'; previewMode: 'light' | 'dark'; apca: boolean; pickerMode; pickerLevel; area: 'library' | 'playground' }
}

interface ScaleConfig {
  id: string                         // stable uuid
  name: string                       // slug: lowercase a–z, 0–9, '-'; unique; used in variable names
  inputFormat: 'hex' | 'hsl' | 'oklch'
  params: ScaleParams                // from colorEngine.ts (source, steps, naming, pin, curves, overrides)
  lockedSteps: number[]              // indices kept when curves change (stored as overrides)
  variableIds?: Record<string, string>  // step name -> Figma variable id, after a write
  variableValues?: Record<string, string> // step name -> hex last written (v0.2)
  area?: 'library' | 'playground'    // v0.3; missing = library
}

interface SystemConfig {
  roles: RoleSpec[]                  // starts as DEFAULT_ROLES; user edits replace refs
  editedRoles: string[]              // roles the user changed by hand (no auto-pick on them)
  custom?: { name: string; kind: 'pair' | 'text' | 'line'; scaleId: string }[]  // v0.3; their RoleSpecs are in roles (group 'custom')
}

interface OutputPrefs {
  canvas: { layout: 'grid' | 'row' | 'column'; scope: 'selected' | 'all'; labels: { step: boolean; hexOklch: boolean; wcag: boolean; contrastGrid: boolean; apca: boolean } }
  variables: { collectionName: string; namePattern: string; codeSyntax: boolean; hideFromPublishing: boolean; scaleIds: string[] }
}
```

- **Per document:** `figma.root.setPluginData('bcs:state', JSON.stringify(state))`. On load, validate and migrate by `version`; if parsing fails, start fresh and keep the raw string under `bcs:state:backup`.
- **Per user:** window size and last-used output prefs via `saveSettingsAsync`.

## 7. Color engine

Reference: `src/engine/colorEngine.ts`. Keep its exported API; extend it rather than rewrite it. Any change to outputs must update the fixtures and be noted in `CHANGELOG.md`.

**Inputs.** `parseColor()` accepts `#RGB`, `#RRGGBB`, `RRGGBB`, `hsl(h s% l%)` (comma or space syntax) and `oklch(l c h)` (l as 0–1 or %). Out-of-gamut OKLCH is gamut-mapped. Alpha is ignored.

**Defaults.** 11 steps, names 50–950, pin mode "pin", pin step auto, lightness 0.975 → 0.24 linear, chroma "smooth" with floor 0.12 and peak = source chroma, hue shift 0°.

**Algorithm (generateScale).**
1. Convert the source to OKLCH (L0, C0, H0). Warn if C0 < 0.02 (hue unreliable).
2. Base lightness: `L_i = Lmax − (Lmax − Lmin) · ease(i / (n−1))`. Presets: linear, ease-in (t^1.4), ease-out, ease-in-out (smoothstep).
3. Pin mode: the pin step k is the step whose base lightness is closest to L0 (or the user's choice). Step k gets the exact source color. Steps above and below are remapped so the curve keeps its shape and passes through L0. If L0 lies outside the range, the range is stretched and a warning is returned. Hue-only mode uses the base lightness as is.
4. Chroma: `requested_i = peak · f(d_i)`, where d_i is the step's signed distance from L0, normalized to −1…1. Smooth: `max(floor, 1 − (1 − floor)·d²)`. Linear: `max(floor, 1 − (1 − floor)·|d|)`. Flat: 1.
5. Hue: `H_i = H0 + hueShift · (t_i − t_k)`. The pinned step keeps H0.
6. Per-step overrides (L, C or H) replace the curve values.
7. Gamut: chroma is reduced to `maxChroma(L, H)` (bisection, sRGB). The step reports `requestedChroma`, `maxChroma` and `gamutMapped`.
8. Each step gets its RGB, HEX, contrast on white and black, and WCAG levels.

**Locking.** When "Lock this step when curves change" is on, store the step's current OKLCH as an override before applying a curve change.

**Expected output for #FE6B1B (defaults):** 50 `#FFF4F0` · 100 `#FFD6C5` · 200 `#FFB698` · 300 `#FF9365` · 400 `#FE6B1B` (pinned) · 500 `#DD5700` · 600 `#BA4800` · 700 `#983900` · 800 `#772A00` · 900 `#51230D` · 950 `#291C16`. 8 of 11 steps are chroma-reduced. All 11 reach AA with white or black text.

**Contrast helpers.** `contrastRatio`, `wcagTextLevel`, `passesNonText`, `formatRatio`, `apcaContrast` (info only).

## 8. UI system

The look is Figma's own UI3, built from `@create-figma-plugin/ui` components (check the Storybook for exact names: Button, IconButton, Textbox/TextboxNumeric/TextboxColor, Dropdown, SegmentedControl, Tabs, Toggle, Checkbox, RadioButtons, Disclosure, Modal, Banner, LoadingIndicator, …). Custom components are only for the rail, curve graphs, ramp strips, ratio badges and the sample app.

**Tokens (Figma light theme)**

| Token | Value | Use | Contrast |
|---|---|---|---|
| text | `#1E1E1E` | primary text | 16.67:1 on white |
| text-secondary | `#6E6E6E` | labels, summaries (replaces Figma's `#808080`) | 5.1:1 on white, 4.68:1 on `#F5F5F5` |
| text-disabled | `#A8A8A8` | disabled only (exempt) | — |
| bg | `#FFFFFF` | panels | — |
| bg-secondary | `#F5F5F5` | inputs, preview canvas | — |
| bg-tertiary | `#EBEBEB` | active tab, hover | — |
| border | `#E6E6E6` | dividers (decorative) | — |
| control-border | `#8C8C8C` | checkbox/radio outline | 3.36:1 on white |
| brand | `#006FD1` | primary button, selection, focus (replaces `#0D99FF`) | 5.0:1 with white |
| brand-bg | `#E5F4FF` | selected rail item, info | — |
| brand-text | `#005BAD` | text on brand-bg (selected rail label, info text) — `#006FD1` on `#E5F4FF` is only 4.46:1 | 6.04:1 on `#E5F4FF` |

For the Figma **dark** theme use the theme variables from `@create-figma-plugin/ui` and override only tokens that fail AA. Verify every text/background token pair with `contrastRatio` in a unit test (`tokens.test.ts`) for both themes.

**Badges** (text on tint, all ≥ 4.5:1): Pass `#0C6B37` on `#E3F5EA` (AAA/AA) · Large `#6E4A00` on `#FFF3D1` (AA Large) · Fail `#A8270A` on `#FDE8E3` · Neutral `#474747` on `#EFEFEF` · Info `#005BAD` on `#E5F4FF`. Never rely on color alone: badges always carry text.

**Type and spacing.** Inter 11/16 for body and controls, 11 Semi Bold for section titles, 13 Semi Bold for panel headers. Controls 24px high, section headers 40px, panel padding 16, 8px spacing grid.

**Layout.** Rail 60 · panel 300 · preview fills the rest. Figma draws the plugin title bar; the designs show one for context only. At widths under 800, preview captions are hidden; the panel never shrinks.

**Accessibility of the plugin itself**
- Full keyboard use: Tab order rail → panel → preview. Visible 2px `#006FD1` focus rings.
- Icon buttons have `aria-label`s and tooltips.
- Curve points are focusable. Arrow keys change the value (L ±0.005, C ±0.002, H ±1°; with Shift ×10). Enter opens the step inspector; Delete/Backspace resets the override.
- Ratios and levels are always shown as text.
- Respect `prefers-reduced-motion`.

## 9. Interaction model

- **Rail**: one item per scale (mini vertical ramp + name), then `+` (Add scales), then **System** at the bottom (disabled until there is at least one scale; shows an empty state until neutral and status scales exist). Right-click or the panel's ⋯ menu: Rename, Duplicate, Move up/down, Delete (with confirmation).
- **Panel**: collapsible sections (Source, Scale, Output), a scale header (swatch, name, source HEX · pinned step, ⋯), and a sticky footer with the main actions.
- **Preview tabs**: In use · Curves · Contrast · Variables · UI, plus Light/Dark (sun/moon). The preview always reflects the current, unsaved state.
- **Live updates**: recompute on input; while dragging, recompute once per animation frame. Target < 5 ms per scale.

## 10. Screens

Figma links (file key `21OVMqf9G1FrfXt9fT6wGu`). With the Figma MCP connected, use `get_design_context` / `get_screenshot` on these nodes.

| Screen | Node | Link |
|---|---|---|
| Kit (components, tokens) | 20:1102 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=20-1102 |
| R1 Start | 22:1122 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=22-1122 |
| R2 Scale — compact curves | 22:1295 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=22-1295 |
| R3 Curves — expanded | 22:1567 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=22-1567 |
| R4 Add scales | 22:1912 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=22-1912 |
| R5 Palette & contrast | 23:1467 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=23-1467 |
| R6 Add to library | 23:2058 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=23-2058 |
| R7 Color system — Light | 23:2541 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=23-2541 |
| R8 Color system — Dark + edit | 23:3023 | https://www.figma.com/design/21OVMqf9G1FrfXt9fT6wGu/Color-scale-plugin?node-id=23-3023 |

### R1 — Start (first scale)
- Rail empty, `+` selected, System disabled. Preview tabs other than In use are disabled.
- Panel title "New scale". **Source** (open): Name (default `brand`, slug-validated), format SegmentedControl HEX · HSL · OKLCH, color input (swatch + value + eyedropper), "Use selected layer" button with hint "or paste any color", **Exact color**: radio "Pin to step" + dropdown "Auto · 400" (Auto + every step) / radio "Use the hue only". **Scale** collapsed (summary "11 steps · 50–950"), **Output** disabled.
- Footer: "Create scale" (disabled until the input is valid).
- Preview: badge "Preview" + "Not created yet — updates as you type"; a tall ramp strip (name, HEX, pin icon); three fact cards (pinned step and L; steps chroma-reduced; steps that reach AA with white or black); an info card saying + suggests neutral and status scales next.
- States: invalid input → field error ("Use HEX, HSL or OKLCH"), the preview keeps the last valid scale. "Use selected layer" with no solid fill → inline error "Select a layer with a solid fill".

### R2 — Scale (compact curves)
- Panel: scale header; Source collapsed (summary "FE6B1B · pinned 400"); **Scale** open: Steps stepper (3–20) + Naming dropdown (50–950 only when 11 steps; 100s; 1–n; Custom…), "Curves" row with Reset and Expand buttons, then three compact graphs (268 × 46):
  - **Lightness**: preset dropdown (Linear, Ease in, Ease out, Ease in-out). Dragging the end points sets Lmax/Lmin; dragging other points creates an L override. Overrides are clamped to stay between their neighbours (monotonic).
  - **Chroma**: preset dropdown (Smooth taper, Linear taper, Flat) and "· sRGB". Shows requested chroma (dashed), actual chroma (solid) and the per-step sRGB limit (shaded area). Dragging the pinned point changes the peak; other points create C overrides, clamped to the sRGB limit.
  - **Hue**: "No shift · 43°". Dragging an end point sets the hue shift; other points create H overrides.
  - The selected/pinned point is filled `#006FD1`; double-click resets that point.
- Output collapsed. Footer: "Add palette to file" (secondary), "Add to library" (primary).
- Preview **In use**: ramp strip + a card that applies the scale to real components, each with its ratio caption: buttons (primary = 400 fill with auto-picked ink, outline = 300 border + 700 text, subtle = 100 + 800, ghost = 700 text), alert (50 surface, 200 border, 900 title, 800 body), link (600), tag (100 + 700), switch and checkbox (400 + auto-picked knob/check ≥ 3:1), progress (100 track, 400 fill). Steps map through `mapTemplateStep` for other step counts; inks are auto-picked for ≥ 4.5:1 (text) or ≥ 3:1 (knobs, checks).

### R3 — Curves (expanded) + step inspector
- The Expand button (or the Curves tab) shows the three graphs large in the preview (464 × 74 plot), with step names on the x axis, a preset dropdown and a Reset button on each, and a tooltip on the selected point ("500 · L 0.625"). The ramp strip on top outlines the selected step.
- Selecting a step (click a point, a strip tile, or press Enter on a focused point) turns the panel into the **step inspector**: "Step 500" + "Edited" badge if overridden; a large swatch; HEX, OKLCH, HSL rows with copy buttons; Override inputs L / C / H; switch "Lock this step when curves change"; On white, On black (ratio + level); "Best text in {scale}" (the step with the highest ratio, + level); buttons Reset step, Copy HEX. Esc returns to the Scale section.

### R4 — Add scales
- `+` opens a popover anchored to the rail (340 px wide): title "Add scales" + close; SegmentedControl Suggested · Harmony · From a color; one-line explanation ("Built from brand (43°)…").
- **Suggested**: checkboxes with name, hue/chroma note and a mini ramp: neutral (brand hue, C 0.012), success (150°), warning (80°), critical (27°). All checked by default (`suggestScales()`). Since v0.3 status scales are named by color (green, amber, red, blue); see §14c "Primitives are named by color".
- **Hue warning**: if a status hue is less than 20° from the brand hue, show "critical is 16° from brand" with a "Use 20°" button that applies `suggestedHue`.
- **Harmony**: complementary, analogous ±30°, triadic ±120°, unchecked.
- **From a color**: the same form as R1 Source.
- Footer: Cancel, "Add N scales". New scales copy the active scale's steps, naming and curve presets (not its overrides) and use auto pin. Names must be unique (append `-2`).

### R5 — Palette & contrast
- Panel **Output** open with SegmentedControl Canvas · Variables (Canvas): Layout Grid · Row · Column; Scales dropdown ("brand · selected" / "All scales"); Labels checkboxes: Step name ✓, HEX + OKLCH ✓, WCAG 2.2 on white / black ✓, Contrast grid ✓, APCA Lc (info only) ☐. Footer: "Add palette to file".
- Preview **Contrast**: header "{scale} · WCAG 2.2" + summary ("11/11 reach AA with white or black · white text from 600"); SegmentedControl White & black · Custom bg (Custom bg shows a color input and measures against it). Cards, 4 per row: a swatch with "Aa" in white and in black, step name and pin icon, then White and Black rows (ratio + level badge); with APCA on, add "Lc 92" lines. Below: **Contrast grid**, n × n cells (text step × background step) colored by level (AAA, AA, AA Large, Fail), with a legend and a hover tooltip "700 on 100 · 5.40:1 AA".

### R6 — Add to library
- Panel **Output** with Variables selected: Scales checklist (name, mini ramp, step count), Collection dropdown (existing local collections + "New collection…"; default "Primitives"), Name pattern input (default `color/{scale}/{step}`; must contain `{step}`; `{scale}` is required when more than one scale is checked; no leading or trailing `/`), switches "Add CSS code syntax" (on) and "Hide from publishing" (on). Footer: "Create 55 variables", becoming "Update N variables" or "Create X, update Y" when some already exist.
- Preview **Variables**: a mock of Figma's Variables panel: header "Local variables · Preview · nothing written yet"; left column Collections (Primitives + count; Semantic "—" until created) and Groups (All, color / brand, …); right table Name · Value with swatch, HEX and status badge (New, Update, Unchanged, Conflict).
- After writing: `figma.notify("Created 44, updated 11 variables")`; statuses refresh.

### R7 — Color system (Light)
- Rail **System** selected. Panel header "Semantic system" (subtitle "12 roles · Light + Dark · aliases primitives", ⋯ with Reset all).
- Roles list with column headers ROLE · LIGHT · DARK and collapsible groups: Surfaces + text (background, card, muted), Brand (brand, brand-subtle, link), Status (success, warning, critical), Lines · 3:1 for controls (border, input, ring). Each row: name + a sparkle icon if auto-pick changed it; for each mode a chip (surface with "Aa" in the ink, or a line sample), the ratio and a badge (AAA / AA / AA L / Fail; lines: 3:1 / Fail / deco).
- Footer: "Create semantic collection".
- Preview **UI**: a sample app drawn only with role colors: top nav (brand logo, active tab with brand underline, search field with input border, bell with critical dot, avatar in brand-subtle), page header (foreground title, muted-foreground subtitle, Export = muted + foreground, New project = brand + brand-foreground), 3 stat cards (card + border; deltas as success/warning/critical chips), chart card (bars from brand steps), critical alert, team list (brand-subtle avatars, status chips: success, warning, muted; "View all" link), form card (label, focused input with ring, muted helper, checked checkbox and switch in brand + brand-foreground, progress with muted track and brand fill), success toast.

### R8 — Color system (Dark) + pair editor
- Selecting a role highlights its row and opens the **pair editor** inline (other groups collapse): for each mode, ratio + level, Surface and Ink dropdowns (every step of every scale, plus white and black; for lines: Background and Line), and the auto-pick note, e.g. "Auto-pick: success/600 gave 4.37:1 (below AA), so the surface moved to 700." Buttons: Auto-pick, Reset. A hand-edited role is added to `editedRoles` and is no longer auto-adjusted; if it fails, it shows Fail and a warning, and is never silently fixed.
- Preview switches to the chosen mode (moon = Dark). A banner "Showing where success is used · 3 places" and a 1.5 px dashed `#0D99FF` outline on every element that uses the role. The highlight clears when the editor closes.

## 11. Canvas output — "Add palette to file"

- Creates a frame "Palette / {scale}" (or one per scale with scope "All") on the current page, centered in the viewport, then selects it and scrolls it into view.
- If a frame on the current page has pluginData `bcs:palette` equal to the scale id, it is updated in place (offer "Replace existing" checked by default).
- Auto-layout throughout. Grid = wrap at 6 columns; Row = one row; Column = one column.
- Swatch card: a 120 × 80 color block with the step name in the best ink, then the enabled labels: HEX, OKLCH (`0.701 0.197 43.4`), "White 2.86 Fail", "Black 7.33 AAA", optional "Lc …". Text uses `formatRatio()`.
- Optional contrast grid frame (n × n, ratio to one decimal, fill by level, legend).
- If variables exist for the scale (`variableIds`), bind each swatch fill with `setBoundVariableForPaint`.
- Fonts: Inter Regular / Medium / Semi Bold, loaded first; if Inter is missing, fall back to the first available sans-serif from `listAvailableFontsAsync()`.
- One undo step. Result toast: "Added palette for brand".

## 12. Variables — primitives

- Collection: the chosen local collection, or create "Primitives" with its single mode renamed to "Value".
- One COLOR variable per step: name from the pattern (`color/brand/50`), value `toFigmaColor(rgb)`.
- `scopes = []` (primitives are hidden from property pickers, so people use semantic tokens); `hiddenFromPublishing` from the switch; code syntax WEB `var(--color-brand-50)` via `webCodeSyntax()` when on.
- **Matching:** first by stored `variableIds[step]` (survives renames: rename the variable), then by exact name in the collection. Matches are updated, everything else is created. A same-named variable of another type is skipped and reported as a Conflict.
- Steps removed from a scale: report "3 variables are no longer in brand" with a separate, explicit "Delete them" action.
- Only local collections are writable; library collections are listed as read-only.
- Store the resulting ids in `ScaleConfig.variableIds`. One undo step.

## 13. Color system — roles and semantic collection

**Roles** (`DEFAULT_ROLES` in the engine; step indices refer to the 11-step template and are remapped with `mapTemplateStep` for other counts):

| Role | Kind | Min | Light surface / ink | Dark surface / ink | Auto-pick moves |
|---|---|---|---|---|---|
| background | pair | 4.5 | neutral/50 · neutral/950 | neutral/950 · neutral/50 | — |
| card | pair | 4.5 | white · neutral/950 | neutral/900 · neutral/50 | — |
| muted | pair | 4.5 | neutral/100 · neutral/600 | neutral/800 · neutral/400 | ink darker (L) / lighter (D) |
| brand | pair | 4.5 | brand/400 · brand/950 | brand/400 · brand/950 | ink |
| brand-subtle | pair | 4.5 | brand/100 · brand/800 | brand/900 · brand/200 | ink |
| link | pair | 4.5 | white · brand/600 | neutral/900 · brand/400 | ink |
| success | pair | 4.5 | success/600 · success/50 | success/400 · success/950 | surface |
| warning | pair | 4.5 | warning/300 · warning/950 | warning/400 · warning/950 | surface |
| critical | pair | 4.5 | critical/600 · critical/50 | critical/400 · critical/950 | surface |
| border | line | 0 (decorative) | white · neutral/200 | neutral/900 · neutral/800 | — |
| input | line | 3 | white · neutral/400 | neutral/900 · neutral/600 | line |
| ring | line | 3 | neutral/50 · brand/400 | neutral/950 · brand/400 | line |

**Auto-pick:** if a pair is below its minimum, move the configured part one step at a time in the configured direction until it passes; if it never passes, mark it Fail. Results with brand #FE6B1B (see the tests): Light muted ink 600 → 700 (5.18:1, was 3.74), Light success surface 600 → 700 (6.08:1, was 4.37), Light input 400 → 500 (3.65:1), Light ring 400 → 500 (3.58:1), Dark muted ink 400 → 200 (5.70:1), Dark input 600 → 500 (3.52:1). Dark link brand/400 on neutral/900 passes at exactly 4.50:1 (no margin; flag it in the UI with a "tight" hint below 4.6).

**Semantic collection ("Semantic", modes Light and Dark):**
- Names: `color/{role}` for surfaces and `color/{role}-foreground` for inks (background → `color/background` + `color/foreground`; card → `color/card` + `color/card-foreground`; …). link, border, input and ring create only their ink/line variable (`color/link`, `color/border`, `color/input`, `color/ring`).
- Values are aliases (`figma.variables.createVariableAlias`) to the primitive variables for each mode. White and black become primitives in the neutral group (`color/neutral/white`, `color/neutral/black`) when a role uses them.
- Scopes: surfaces `FRAME_FILL`, `SHAPE_FILL`; inks `TEXT_FILL`, `SHAPE_FILL`; border and input `STROKE_COLOR`; ring `STROKE_COLOR`, `EFFECT_COLOR`.
- Code syntax WEB `var(--color-{role})`.
- If primitives are missing, create or update them first in the same action (state this in the confirmation).
- Variable mode limits depend on the Figma plan. If `addMode('Dark')` throws, show the error and offer to create two collections ("Semantic Light", "Semantic Dark").

## 14. Phases and acceptance criteria

Work phase by phase. At the end of each phase: tests and typecheck pass, the plugin builds, the manual checks below pass in Figma (light and dark theme), `CHANGELOG.md` is updated, and you stop for review.

**Phase 1 — Engine + one scale (R1, R2, R3)**
- Scaffold, engine + tests in place (`npm test` green), event types, state persistence.
- Rail with one scale, panel sections, preview tabs In use and Curves.
- Source input (HEX/HSL/OKLCH, selected layer), pin/hue, pin step, steps and naming, L/C/H compact and expanded curves with drag + keyboard, step inspector with overrides, lock and reset.
- Done when: #FE6B1B gives the fixture ramp; dragging and keyboard edits update the preview live; reopening the plugin restores the scale.

**Phase 2 — Contrast + canvas (R5)**
- Contrast view (cards, grid, custom background, APCA toggle). Add palette to file with all options and update-in-place.
- Done when: palette frames match the options, a second run updates instead of duplicating, and one Undo removes the change.

**Phase 3 — Variables (R6)**
- Variables preview and statuses; create/update primitives; code syntax; hidden from publishing; conflicts; removed-steps report.
- Done when: running twice creates then updates (no duplicates); renaming the scale renames the variables; swatches bind to variables when they exist.

**Phase 4 — Multiple scales (R4)**
- Rail with many scales (add, rename, duplicate, reorder, delete with confirmation), Add scales popover (Suggested, Harmony, From a color, hue warning), Output scope "All scales", multi-scale variables export.
- Done when: adding the 4 suggestions gives the fixture ramps; "Use 20°" works; exporting 5 scales creates 55 variables.

**Phase 5 — Color system (R7, R8)**
- Roles resolution with auto-pick, roles list, pair editor (manual refs, Auto-pick, Reset), sample app in Light/Dark with usage highlight, semantic collection with aliases and modes.
- Done when: the default roles match the fixture table; a manual edit that fails shows Fail and is not auto-fixed; the semantic collection's values are aliases and switch with modes.

## 14b. v0.2: picker and sync (after v0.1)

Planned in `docs/ROADMAP.md`. Decisions from Dec 10, 2026 are marked **(decided)**.

**Contrast lines in the color picker** (both pickers: base color and step override)
- Two lines over the 2D area, for one level at a time: **on white** and **on black** (decided). Colors above the white line fail on white; colors below the black line fail on black.
- The level is a toggle in the picker header, **AA (4.5:1) / AAA (7:1)** (decided), stored in `ui.pickerLevel`, default AA.
- The header also shows the current color's ratio on white and on black (`formatRatio`).
- The lines are found per column of the area (64 columns) by bisection on its vertical axis. In OKLCH mode they use the gamut-mapped color, like the plane.
- Lines are decoration (`aria-hidden`); the header text carries the same information.

**Picking colors**
- Figma doesn't give plugins the screen eyedropper (the `EyeDropper` API is missing in Figma desktop), so the button stays hidden there. The picker gets two other ways in:
  - **Pick from selection** (eyedropper icon, always shown): reads the selected layer in Figma. A solid fill is applied at once. An image fill opens the **image sampler** in the picker. Otherwise the picker says "Select a layer with a solid fill or an image".
  - **Image sampler:** the image fit into the picker's area. Clicking picks a pixel. A crosshair moves with arrow keys (Shift = 10 px), Enter picks, Esc goes back. Images are read at most 2048 px on the long side.
  - **From your scales:** a scale dropdown and that scale's steps as swatches; clicking (or Enter) applies a step.

**Variables sync status** (primitives only, decided)
- Every primitives write records the written hex per step (`ScaleConfig.variableValues`). Deleting a step's variable drops its record.
- **Changed in Figma:** a variable in the target collection whose value no longer matches its record, or that became an alias.
- **Where it shows:** a dot on the scale's rail item; a notice at the top of the Variables tab listing each variable (recorded → current); and the row badge "Changed in Figma".
- **Rewrite N variables** writes the plugin's current values to just those variables, in one undo step.
- Variables are read again when the plugin window regains focus, so edits made in Figma's variables panel show up.
- Scales written before v0.2 have no record. Their differences show as a plain "Update" until their next write.

## 14c. v0.3: Library, Playground, Preview as, custom roles (after v0.2)

Planned in `docs/ROADMAP.md`. Decisions from Dec 11, 2026 are marked **(decided)**. Mocks: Figma page "v0.3 — Library + Playground" (V1–V4).

**Two areas**
- A switch under the title bar: **Library | Playground**, each with its scale count. The rail lists the scales of the selected area; the area is stored in `ui.area`.
- **Library:** the scales tied to this file's variables, plus System. Everything from v0.1–v0.2 works as before. All scales from earlier versions are Library scales; Playground starts empty **(decided)**.
- **Playground:** free scales for testing, stored in the file like Library scales **(decided)** (`ScaleConfig.area: 'playground'`; a missing `area` means Library).
  - They never write variables: Output shows Canvas only, the Variables tab is disabled, and they're left out of the variables list, sync status, slots and roles.
  - The rail has no System entry. With no Playground scale, the area opens the new-scale form, which creates a Playground scale. "+" in Playground also opens that form (suggestions stay in Library).
  - Footer: **Add palette to file** and **Move to Library**. The palette is never bound to variables. "All scales" in Canvas options means all scales of the area.
  - **Move to Library** moves the scale (it isn't copied): it switches to Library with the scale selected and checked for variables. Nothing is written until "Add to library".
- Library scales get **Copy to Playground** in their menu: a copy without variable links, selected in Playground.
- Scale names stay unique across both areas, so a moved scale never clashes.

**Preview as… (UI tab)**
- A pill in the preview bar of the UI tab, shown when the system is complete: "Preview as…", or "{scale} as {role}" while a preview is on.
- It opens a popover: the **role** (brand, neutral, success, warning, critical, info: the scales the roles are built from) and the **scale** to show in it, from Library and Playground.
- The preview is temporary and changes nothing in the file **(decided)**. Only the sample app changes; auto-pick runs again on the swapped scale. The System panel keeps the saved roles and ratios. It stays on while you switch views and is cleared by Reset or when the plugin closes.
- **Use for {role}** makes it real: the role's scale becomes the previewed one (the same as picking it under Scales). Library scales only; Playground scales are marked "preview only" and the button is disabled for them **(decided)**.

**Custom roles**
- A "Custom" group at the end of the roles list, with **+ Add role**. A custom role is a **pair** (surface + ink, like brand) or a **single color** (decided), used as **text** (4.5:1 on the background) or as a **line** (3:1 on the background).
- The form: name (slug), kind, used as (single color only), scale (Library scales only **(decided)**), the auto-picked Light and Dark result with its ratio, and Add role / Cancel. The new role opens in the pair editor, where other steps can be picked (a hand edit, as for built-in roles).
- Starting steps and auto-pick, on an 11-step template like the built-in roles:

| Kind | Light surface / ink | Dark surface / ink | Auto-pick moves |
|---|---|---|---|
| pair | scale/600 · scale/50 | scale/400 · scale/950 | surface (darker in Light, lighter in Dark) |
| text | neutral/50 · scale/600 | neutral/950 · scale/400 | ink |
| line | neutral/50 · scale/500 | neutral/950 · scale/400 | line |

- Variables, in the semantic collection: a pair makes `color/{name}` (`FRAME_FILL`, `SHAPE_FILL`) and `color/{name}-foreground` (`TEXT_FILL`, `SHAPE_FILL`); a text color makes `color/{name}` (`TEXT_FILL`, `SHAPE_FILL`); a line makes `color/{name}` (`STROKE_COLOR`). Code syntax as in §13. A name is refused if any of its variable names is already used by another role.
- A selected custom role opens the pair editor, with **Remove role** besides Auto-pick and Reset (Reset goes back to the starting steps). Removing a role doesn't delete its variables from the file.
- If a custom role's scale is deleted or moved to Playground, the role is kept but skipped, and its row says so with Remove.
- The sample app shows custom roles in a small "Custom roles" strip at the bottom.

**Info scale (optional, decided Dec 11, 2026)**
- A sixth slot, **Info**, after Critical. It's optional: the system is complete without it, and "missing" never lists it.
- Add scales suggests **info** as a plain blue (`oklch(0.6 0.15 250)`), unticked, with the same hue-gap warning as the other status scales.
- The slot fills like the others: a scale picked by hand, else a Library scale named `info` or `information`. Its dropdown starts with **None**, which keeps it empty even when a scale named `info` exists.
- With an info scale, the Status group gets an **info** pair built like success: info/600 · info/50 (Light), info/400 · info/950 (Dark), surface moves, 4.5:1. Variables `color/info` and `color/info-foreground`. Without one, the role is hidden and not written.
- `info` is a built-in role name, so custom roles can't use it.
- The sample app shows an info notice under the critical alert when the role exists.

**Primitives are named by color (decided Dec 11, 2026)**
- Role names (success, warning, critical, info) are for semantic variables only. Status suggestions are named by the color of their hue, so primitives read `color/green/500` and the semantic `color/success` aliases them.
- Names come from `hueNames(h)` in the engine: 16 hue families (rose, red, orange, amber, yellow, lime, green, teal, cyan, sky, blue, indigo, violet, purple, magenta, pink), each with finer names. The defaults give green (150°), amber (80°), red (27°) and blue (250°). "Use 20°" renames the suggestion to its new hue.
- If the name is taken, the next finer name of the same family is used (red → crimson → scarlet → cherry), then a number (red-2) **(decided)**.
- Each suggestion keeps the role it's meant for, shown as "for success · 150°". Adding it fills that slot if the slot is empty, so the system doesn't depend on scale names. Matching by name (success, critical, destructive…) still works for older files.
- Neutral keeps the name "neutral"; the first scale keeps the name you type ("brand" by default). Existing scales aren't renamed **(decided)**.

## 14d. v0.4: Read existing colors, and palettes on the canvas

Status: **built, in review** (Dec 11, 2026). Built without mocks (decided). The **(proposed)** answers were approved as written, except where noted under "As built" below.

**A. Import existing colors as Library scales**
- Entry: Add scales gets a fourth tab, **From variables**. It lists color groups found in this file's local collections. The UI already has every local variable (`VARIABLES_INFO`), so finding and fitting happen in the UI; nothing is read again.
- A **group** is a set of COLOR variables in one collection that share a path prefix, e.g. `color/blue/50…950` → group `color/blue`, steps `50…950`. A group is listed when it has 3–20 variables with plain color values in the collection's default mode.
- Not listed, with a one-line reason: groups that are mostly aliases (semantic collections), groups already linked to a scale, and groups with fewer than 3 or more than 20 colors. Library collections from other files are out of scope (read-only, see ROADMAP).
- Each row: checkbox, group name, collection, step count, a mini ramp of the actual colors, and a fit note ("exact" or "exact · 3 steps adjusted").
- **Fitting** (new engine function `fitScale`, pure): steps are ordered by name when the names are numbers (50, 100…), else in Figma's order, and lightest first. The fit picks the step count and names from the group, lightness max/min from the lightest and darkest colors, the lightness and chroma curve presets with the smallest error, chroma peak from the most saturated step, and the hue shift from the lightest to the darkest hue. Source: the most saturated step, pinned there.
- **Exact match (proposed):** after the fit, any step more than ΔE 0.5 (OKLab ×100) from the original gets a step override with the original color, so the scale reproduces the file's colors exactly. The fit note counts those steps. The curves stay editable; editing them moves the non-overridden steps.
- Names: the group's last path segment (`blue`), made unique like any scale name.
- **Link (proposed):** an imported scale is linked to the existing variables by id (`variableIds`, `variableValues`), so sync status works at once. Writing it later updates those variables **in place**: same collection, same names, same ids, even if they don't follow the plugin's name pattern. Steps added later (e.g. going from 9 to 11 steps) are created next to them with the same naming.
- Nothing is written to the file by importing; it only adds scales to the plugin's state.

**B. Palette placement: one "Palettes" frame**
- The first palette created on a page also creates a frame named **Palettes**: auto-layout, **vertical, 80 px gap, hugging its content (proposed)**, transparent, placed at the viewport center. The palette goes inside it.
- Later palettes on that page are appended to it, in the order of the rail. "Replace existing" rebuilds a palette in place, wherever it is.
- The frame is found by plugin data, not by name, so renaming it is safe. If it was deleted, the next palette creates a new one. A palette dragged out of it is left where it is (it's still found for "Replace existing") **(proposed)**.
- After adding, the new palettes are selected and scrolled into view, as now. One undo step.

**C. Add all palettes at once**
- When Library has **2 or more scales** and the current page has **no palette** from this plugin, the footer of a scale shows **Add all N palettes** next to "Add palette to file" **(proposed: a second button, not a banner)**. It adds every Library scale's palette in one step (one undo step), into the Palettes frame, with the Canvas options in use.
- After that, the button goes away and "All Library scales" in Canvas options keeps doing the same job. Playground keeps its own "Add palette to file".
- Checking for palettes reads only the current page (plugin data on its frames), so it stays fast under `dynamic-page`.

**D. Linked palettes (updates, not live)**
- Swatch fills bound to variables already follow the variables. What goes stale is the rest: hex labels, contrast ratios, a step added or removed.
- Each palette frame stores the scale id and a short **fingerprint** of what it shows (step names and hex values, plus the label options). When a palette's fingerprint differs from the scale's current one, the plugin marks it **out of date (proposed: a dot on the Output row and a line "2 palettes out of date")** with **Update palettes**, which rebuilds them in place in one undo step.
- Not automatic **(proposed)**: rebuilding on every edit would add an undo step per change and redraw while you drag curves. The check runs on plugin focus and after each change, like variables sync.
- Only palettes on the current page are checked.

**Data model**
- `ScaleConfig.importedFrom?: { collectionId: string; group: string }` (shown in the scale's subtitle: "from Primitives · color/blue").
- `ScaleConfig.variableNames?: Record<string, string>`: step → existing variable name, for imported scales whose names don't follow the pattern.
- Plugin data on frames: `bcs:palette` = scale id (exists), `bcs:palette-fp` = fingerprint, `bcs:palettes` on the Palettes frame.

**Build order**
1. Engine: `fitScale(colors)` with fixtures (a Tailwind-like 11-step ramp, a 9-step ramp, unordered names, a gray, a ramp with one off step).
2. Import: group finder, From variables tab, linked writes in place, tests.
3. Palettes frame and Add all palettes (main thread + footer), tests for the payload and the "no palette yet" check.
4. Fingerprints and Update palettes.
5. Tests, build, harness check in both themes, keyboard pass, CHANGELOG, commit, review.

**As built** (differences from the text above)
- Fitting keeps every color **exact**: where the generated step differs from the file at all, the step gets an override (shown as "N steps set by hand"), not only past ΔE 0.5. That keeps "nothing written until you edit" true.
- The out-of-date mark is text on the Output row ("· 2 out of date") rather than a dot, so it's readable without color. The footer shows "2 palettes out of date" with **Update palettes**.
- "Update palettes" rebuilds every copy of a stale palette on the page. Palettes made before v0.4 have no fingerprint and are never flagged.
- Changing an imported scale's step count keeps its names (decided Dec 11, 2026): new steps take the midpoint of the widest numeric gap (or "step-N"), and removing drops the most crowded interior name. Other scales still fall back to a preset.
- The subtitle reads "from {collection}" only; the group path is in the import row's tooltip.
- Import works before the first scale (bug fix, Dec 11, 2026): an empty Library shows an import card on the start screen when the file has listable groups, and + opens an import-only popover (no suggestions, since there's no scale to build them from). Not pre-loaded: nothing is imported until you pick groups.
- The Add scales tabs are now "Suggested", "Harmony", "Color", "Variables" (shorter, so four fit at the minimum width).

**Open questions**
- Import: should the imported scale also be **checked for variables** right away? (Proposed: yes, since it's already linked; nothing is written until "Add to library".)
- Import: what about groups whose values differ between modes (e.g. a Light/Dark primitives collection)? (Proposed: import the default mode only and say so in the row note.)

## 15. Testing and QA

- **Unit (Vitest):** `colorEngine.test.ts` (given) + `tokens.test.ts` (UI token contrast) + tests for name validation, pattern parsing, state migration and variable matching (pure helpers).
- **Manual in Figma:** a new file and a file with existing variables; Figma light and dark themes; window at minimum and large sizes; keyboard-only pass; undo after each write; a free-plan file for the mode-limit path.
- **Inputs to try:** #FE6B1B, #C5FF36 (very light, high chroma), #808080 (gray), #000000, #FFFFFF, #0000FF (blue gamut edge), `oklch(0.9 0.3 140)` (out of gamut).

## 16. Open questions (decide before or during the phase noted)

- ~~Final curve presets and default range (Phase 1)~~ **Decided (Dec 8, 2026):** keep linear 0.975 → 0.24 for all hues (the fixtures depend on it). Revisit per-hue tuning later if needed.
- ~~Default pin step (Phase 1)~~ **Decided (Dec 8, 2026):** the closest-lightness step ("Auto", 400 for #FE6B1B). Users can still pick 500 in the dropdown.
- ~~Step naming for counts other than 11 (Phase 1)~~ **Decided (Dec 8, 2026):** 50–950 shows as 100s (100, 200, …) when steps ≠ 11 and is disabled in the dropdown; going back to 11 steps restores 50–950 if it was chosen.
- ~~Harmony suggestions: names and whether they get default lightness/chroma (Phase 4)~~ **Decided (Dec 9, 2026):** the engine's names (complementary, analogous-a/b, triadic-a/b); brand lightness and chroma, hue rotated.
- ~~White/black as explicit primitives (Phase 5)~~ **Decided (Dec 9, 2026):** created in the neutral scale's group (`color/neutral/white`), only when a role uses them.
- Display-P3 support (after v1).

## 17. Glossary

- **Scale / ramp**: the list of steps generated from one source color.
- **Step**: one color in a scale, named like 50, 100 … 950.
- **Pin**: keeping the exact source color on one step.
- **Requested vs actual chroma**: what the curve asked for vs what fits in sRGB.
- **Role**: a semantic color (surface + ink, or a line) defined per mode.
- **Auto-pick**: moving a role's surface or ink along its scale until it meets the minimum ratio.
