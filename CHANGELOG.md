# Changelog

## Unreleased — v0.4 (Read existing colors, palettes on the canvas)

Spec: SPEC §14d. No mocks (decided). Plan: `docs/ROADMAP.md`.

### Added
- **Import existing colors:** Add scales has a **Variables** tab that lists color groups from this file's local collections (3–20 colors sharing a path, like `palette/blue/500`).
  - Each group becomes a Library scale fitted to its colors with the new engine function `fitScale()`. Every color is kept exactly; steps the curves can't reach are kept as overrides ("exact, 3 steps set by hand").
  - The scale is linked to the existing variables by id and checked for variables right away. Nothing is written until you edit it and "Add to library".
  - Imported scales write **back to their own collection**, in place: only values change, names, scopes, publishing and code syntax stay. A new step is created next to its siblings with their settings. The Variables preview lists that collection beside Primitives.
  - Collections with several modes import the default mode only, and the row says so ("Light mode only"). Groups that are aliases, already linked, or the wrong size are listed under "Not listed" with the reason.
  - The scale's subtitle reads "from {collection}". Copies to Playground and duplicates drop the link.
  - **Import on first open:** with an empty Library, the start screen shows "N color scales in this file's variables" with **Import from variables**, and the rail's + opens the same import list (it used to need a first scale). With nothing to import, + is the new-scale form as before. The popover returns focus to whatever opened it.
  - Changing an imported scale's step count **keeps its step names**, so its variables stay linked. A new step gets the midpoint of the widest gap (50, 100 → 75; 100, 200 → 150), or "step-N" for names that aren't numbers. Removing a step drops the interior name with the closest neighbors; the lightest and darkest stay. Naming switches to Custom, where you can still rename.
- **Palettes frame:** the first palette on a page creates a **Palettes** frame (vertical auto-layout, 80 px gap, hugging, transparent) at the viewport center. New palettes go into it, so they never overlap. It's found by plugin data, so renaming it is safe.
- **Add all N palettes:** with 2 or more Library scales and no palette from this plugin on the current page, the footer offers it. One undo step, in rail order, with the Canvas options in use.
- **Out-of-date palettes:** each palette stores a fingerprint of what it shows (colors, labels, layout). When a scale changes, the Output row says "· N out of date" and the footer offers **Update palettes**, which rebuilds them in place in one undo step. Checked on plugin focus, after palette writes and on page change; current page only.

### Changed
- Add scales tabs are shorter: "Suggested", "Harmony", "Color" (was "From a color") and "Variables", so four fit at the minimum width.
- The Add scales popover moves up when its content grows (for example when "Not listed" opens), so its buttons stay on screen.
- "Replace existing" now rebuilds every copy of a scale's palette on the page, not only the first.

### Engine
- New: `fitScale(colors)` and `deltaEOk(a, b)`. Existing outputs are unchanged; no fixtures moved. The spec said overrides past ΔE 0.5; as built, any difference becomes an override so imports are exact (SPEC §14d "As built").

## Unreleased — v0.3 (Library and Playground)

Spec: SPEC §14c. Mocks: Figma page "v0.3 — Library + Playground". Plan: `docs/ROADMAP.md`.

### Added
- **Library and Playground:** a switch under Figma's title bar splits the plugin in two, each with its scale count.
  - **Library** holds the scales tied to this file's variables, plus System. It works as before, and every existing scale is a Library scale.
  - **Playground** holds free scales for testing. They're saved in the file (`ScaleConfig.area: 'playground'`) but never write variables: Output is canvas only, the Variables tab is off, and they're left out of the variables list, sync status, slots and roles.
  - **Move to Library** (footer and scale menu) moves a Playground scale over and checks it for variables. Nothing is written until "Add to library".
  - **Copy to Playground** (scale menu) makes a Playground copy of a Library scale, without its variable links.
  - "+" in Playground opens the new-scale form (name "test" by default). Suggestions stay in Library.
- **Preview as…** in the UI tab: a pill opens a popover where you pick a role (brand, neutral, success, warning, critical) and any scale, from Library or Playground, to show in it.
  - Only the sample app changes, and auto-pick runs again on the swapped scale. The System panel keeps the saved roles.
  - **Use for {role}** saves it as that role's scale. It's off for Playground scales ("preview only").
  - Arrow keys move through the scales; Esc closes the popover.
- **Custom roles:** a "Custom" group in the System view with **+ Add role**.
  - A role is a **pair** (surface + ink) or a **single color** used as **text** (4.5:1) or as a **line** (3:1), on a Library scale.
  - Starting steps: pair 600 · 50 (Light) and 400 · 950 (Dark), moving the surface; text 600 and line 500 on the background (Light), 400 (Dark), moving the color. Auto-pick brings each one to its minimum.
  - Each role adds its own semantic variables: `color/{name}` and `color/{name}-foreground` for a pair, `color/{name}` for a single color. Names that clash with another role's variables are refused.
  - The pair editor works on custom roles too, with **Remove role**. Removing a role leaves its variables in the file.
  - A custom role whose scale is deleted or moved to Playground is skipped, and its row offers Remove.
  - The sample app shows custom roles in a "Custom roles" strip.
- **Info scale (optional):** a sixth slot, Info, for a blue status scale.
  - Add scales suggests **info** (blue, 250°), unticked. Existing systems stay complete without it.
  - With an info scale, Status gets an **info** pair (`color/info`, `color/info-foreground`), built like success. The slot's **None** choice keeps it empty.
  - Preview as… can show any scale as info, and the sample app shows an info notice when the role exists.

- **Primitives named by color:** status scales from Add scales are named green, amber, red and blue (by hue), not success, warning, critical and info. Role names are kept for the semantic variables, which alias the color primitives (`color/success` → `color/green/600`).
  - A taken name moves to a finer one of the same family (red → crimson → scarlet), then to a number.
  - Each suggestion shows its role ("for success · 150°"), and adding it fills that slot if it's empty.
  - Existing scales keep their names; matching by name still works for them.

### Fixed
- **Variables tab:** long lists now scroll, with a sticky header.
- **Preview as…:** the Role dropdown didn't open. Its menu was drawn behind the popover (found in review).
- **Duplicate:** a copy no longer carries the original's recorded variable values.
- **Role rows** read their ratios to screen readers with the floored format, like the visible text.

### Engine
- `RoleSpec.group` accepts `'custom'`.
- `hueNames(h)`: color names for a hue, plain name first. `ScaleSuggestion` gains `role`, and status suggestions are named by color. The suggestion fixtures are now keyed by role; the ramps are unchanged.
- `STATUS_DEFAULTS.info` (`oklch(0.6 0.15 250)`) and `INFO_ROLE`. `suggestScales` returns info as a sixth suggestion, not selected by default. `DEFAULT_ROLES` is unchanged, so the role fixtures are untouched.

### Decisions (Dec 11, 2026)
- Playground scales are stored in the file. All existing scales stay in Library; Playground starts empty.
- Custom roles can be a pair or a single color, chosen per role.
- The info scale is optional: the role appears only when an info scale exists.
- Primitives are named by color; role names are for semantic variables only. Same-hue names use finer color names. Neutral and the brand scale keep their names, and existing scales aren't renamed.
- "Preview as…" is temporary and applies to the UI tab only, with a button to save it. Moving to Library moves the scale (it isn't copied). Roles use Library scales only.

## Unreleased — v0.2 (picker and sync)

Spec: SPEC §14b. Plan: `docs/ROADMAP.md`.

### Added
- **Contrast lines in the color picker** (base color and step override pickers):
  - Two lines over the picker area: a solid one for **white** backgrounds and a dashed one for **black**. Colors above the solid line fail on white; colors below the dashed line fail on black.
  - An **AA / AAA** toggle in the picker header picks the level. It is remembered (`ui.pickerLevel`, default AA).
  - The header shows the current color's ratio on white and on black, struck through when it's below the level.
  - At AA the two lines sit almost on top of each other. That is WCAG's math, not a bug: 4.5:1 on white and 4.5:1 on black need nearly the same luminance (0.175–0.183). At AAA they move apart.
- **Pick from selection** (eyedropper button, always shown):
  - Reads the layer selected in Figma.
  - A solid fill is applied at once.
  - An image fill opens an **image sampler** in the picker: click a pixel, or move the crosshair with the arrow keys (Shift = 10 px) and press Enter. Esc goes back to the picker, and a second Esc closes it.
  - Images are sampled at most 2048 px on the long side.
  - Figma doesn't give plugins the screen eyedropper, which is why there was no picker button in Figma before. The screen eyedropper still shows where the browser supports it.
- **Steps from your scales:** a scale dropdown and its steps as swatches (6 per row, so each is at least 24 px), clicked to apply.
- **Variables changed in Figma:**
  - Every primitives write now records the hex it wrote per step (`ScaleConfig.variableValues`).
  - When a variable's value no longer matches its record, or it became an alias, the scale's rail item gets a dot. The Variables tab then shows a notice listing each one (written → now) and marks the row "Changed in Figma".
  - **Rewrite N variables** writes the plugin's values to just those variables, in one undo step.
  - Variables are read again whenever the plugin window regains focus, so edits made in Figma's variables panel show up.
  - Scales written before v0.2 have no record yet. They get one on their next write; until then, differences show as "Update".

### Fixed
- **Palettes bound to deleted variables:**
  - **The bug:** "Add palette to file" bound each swatch to the variable id stored for its step, even after that variable was deleted in Figma (Figma still returns deleted variables by id). The swatches then showed the deleted variables' old colors, not the scale's.
  - **The fix:** swatches are now bound only to variables that still exist in the file and hold exactly the step's color. This is checked in the UI and again in the main thread. Any other swatch gets a plain fill with the scale's color, so the canvas always matches the preview.

### Decisions (Dec 10, 2026)
- **Contrast lines:** both white and black at once, one level at a time, with an AA/AAA toggle.
- **Sync status:** covers primitives only. Live canvas palettes stay in v0.4.

## v0.1.0 — 2026-12-09

First release: one-color OKLCH scales, WCAG 2.2 contrast, palettes on canvas, primitives and a semantic Light/Dark color system as Figma variables (Phases 1–5).

### Phase 5 — Color system (R7, R8)

#### Added
- **System view:** the rail's System button becomes available once there is a scale.
  - **Header:** "Semantic system", with ⋯ › Reset all roles.
  - **Scales block:** five dropdowns (Brand, Neutral, Success, Warning, Critical).
    - Each one is filled by name by default. Critical also accepts "destructive", "danger" or "error", so older scales still fit.
    - Brand falls back to the first scale that no other slot uses.
    - When a scale is missing, **Add missing scales** opens Add scales with only those suggestions checked, and you stay in the System view.
- **Roles list (R7):** four collapsible groups.
  - Each row shows a chip ("Aa" in the ink on the surface, or a line sample), the ratio and a badge (AAA / AA / AA L / Fail; for lines 3:1 / Fail / deco).
  - A sparkle marks roles that auto-pick changed. Ratios that pass by less than 0.1 (e.g. dark link at 4.50) are underlined as "tight".
- **Pair editor (R8):** selecting a role opens it inline and folds the other groups.
  - Each mode shows its ratio, level and two dropdowns: Surface and Ink, or Background and Line for lines. The options are white, black and every step of every scale.
  - It shows the auto-pick note, e.g. "success/600 gave 4.37:1 (below AA), so the surface moved to 700."
  - A hand edit freezes both modes and adds the role to `editedRoles`. A failing edit shows Fail and a warning and is never fixed silently.
  - **Auto-pick** (only for edited roles) fixes from the steps you picked. **Reset** restores the default steps. Esc closes the editor.
- **UI preview tab:** a sample app drawn only with role colors, in Light or Dark (the moon now works on this tab).
  - It has a nav, stats with status chips, a chart from brand steps, a critical alert, a team list, a form with a ring and brand controls, and a success toast.
  - With a role selected, a banner reads "Showing where success is used · 3 places", and those places get a dashed outline. The outline is `#006FD1` on light and `#7CC4F8` on dark, instead of the spec's `#0D99FF`, which is below 3:1 on white.
  - The UI tab is also available from scale views.
- **Semantic collection** (`WRITE_SEMANTIC`, one undo step):
  - "Semantic" with modes Light and Dark, holding 20 variables named as in SPEC §13 (`color/background`, `color/foreground`, …, `color/ring`).
  - Values are aliases to the primitives, with the scopes and WEB code syntax (`var(--color-background)`) from the spec.
  - **Primitives first:** primitives for the scales the roles use are created or updated first, in the same step. The button asks first: "This will first create 56 primitives in Primitives (new)."
  - **Matching:** stored ids, then names. The footer reads "Create" or "Update semantic collection", or "up to date" when every alias already points at the right primitive.
  - **Mode limit:** if Figma refuses the Dark mode, nothing else is written (an empty collection created a moment earlier is removed). The footer then offers "Semantic Light" and "Semantic Dark" with one mode each.
- **Engine:**
  - `ColorRef` accepts `exact: true`, a hand-picked step index with no 11-step remap.
  - `resolveRole(s)` takes optional label names, so labels show "destructive/600" when that scale fills the critical slot.

#### Changed
- **destructive → critical:** the suggestion, the role and the semantic variables (`color/critical`, `color/critical-foreground`) are now named "critical". The engine fixtures were updated for the name only; the colors are unchanged. Existing scales named "destructive" keep their name and fill the Critical slot automatically.

#### Decisions (Dec 9, 2026)
- **Old "destructive" scales:** they are left alone, not renamed.
- **Which scale plays which role:** matched by name, and editable in the Scales block.
- **White and black:** they become primitives in the neutral group (`color/neutral/white`), only when a role uses them (today only white is used: the card and link surfaces in Light).
- **Code syntax:** semantic variables always get WEB code syntax, as SPEC §13 says. The "Add CSS code syntax" switch still applies only to primitives.
- **Dark mode:** it applies to the UI tab only; the scale tabs stay Light.

### Engine
- `STATUS_DEFAULTS.destructive` → `critical`, and the `destructive` role → `critical`. Colors are unchanged.
- Added `ColorRef.exact` and a `labels` argument to `resolveRole` / `resolveRoles`. Existing calls behave as before.

### Phase 4 — Multiple scales (R4)

#### Added
- **Add scales popover** (`+` in the rail; with no scale yet, `+` still opens the R1 form):
  - **Suggested:** neutral, success, warning and destructive, all checked. Each row shows its hue note and a mini ramp.
  - **Hue warning:** "destructive is 16° from brand", with **Use 20°**, which moves that suggestion to the suggested hue.
  - **Harmony:** complementary, analogous-a, analogous-b, triadic-a and triadic-b, unchecked.
  - **From a color:** name, format, base color (with picker and eyedropper), "Use selected layer", and "Use the hue only".
  - **New scales:** they copy the active scale's steps, naming and curve presets (range, curves, chroma floor, hue shift), but not its overrides, locks or chroma peak. They pin to the closest step, and names get `-2`, `-3`… when taken. The first new scale becomes active, and all of them are checked for variables.
- **Scale menu:** right-click a scale in the rail (or press Shift+F10 or the Menu key), or use the ⋯ in the panel header. It offers Rename, Duplicate, Move up, Move down and Delete…, with ↑/↓, Home/End and Esc. Rename opens Source and focuses the name field.
- **Delete dialog:** "Delete brand?" with an "Also delete its 11 variables" checkbox, off by default. The checkbox appears only when its variables still exist. If it's checked, the main thread deletes the variables and saves the state without the scale in one undo step. Focus stays in the dialog, and Esc cancels.
- **Duplicates:** a copy is placed right after the original, named `brand-2`, with no variable links.
- **Rail:** it scrolls when there are many scales.
- **Arrow keys in number fields:** ↑/↓ = 1 step, Shift = 10×, ⌘ (Ctrl on Windows) = 0.1×.
  - Color picker fields: HSL hue 1°, S/L 1%; OKLCH L 0.01, C 0.01, H 1°. Hue wraps around and values are clamped.
  - Step inspector overrides: L 0.01, C 0.01, H 1°.
  - The curve points, the picker's hue slider and its 2D area now take ⌘ = 0.1× too.
  - The step-count field stays whole (↑/↓ 1, Shift 10).
- **State saving:** while a write is in flight, the UI no longer sends its own save of the state that write is about to save.
- **Tests:** 10 new tests for arrow steps, suggestions (the 4 defaults give the fixture ramps, "Use 20°"), new-scale params, duplicate, move, delete, and 5 scales → 55 variables.

#### Decisions (Dec 9, 2026)
- **Harmony:** the engine's names and colors are kept; they keep the brand's lightness and chroma and only rotate the hue.
- **Deleting a scale:** its variables stay unless you tick the checkbox.
- **Arrow steps:** 1 step for OKLCH L and C is 0.01.
- **Add button:** it acts on the open tab only. Suggested and Harmony add the checked rows, and From a color adds one scale.
- **Undo wording:** the delete dialog doesn't promise ⌘Z, because the plugin UI doesn't follow Figma's undo while it's open.

### Engine
- No changes to `colorEngine.ts` or its fixtures.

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
