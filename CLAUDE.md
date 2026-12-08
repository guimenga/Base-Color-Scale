# CLAUDE.md — Base Color Scale (Figma plugin)

## What this is
A Figma plugin that builds perceptually uniform OKLCH color scales from one color, checks them against WCAG 2.2, writes palettes and variables to the file, and combines several scales into a semantic Light/Dark color system.

- **Spec (read first):** `docs/SPEC.md`. It defines the screens, data model, outputs and the 5 build phases.
- **Color math:** `src/engine/colorEngine.ts` is the reference implementation, and `src/engine/colorEngine.test.ts` holds the fixtures. The numbers in the designs come from this code.
- **Designs:** Figma file key `21OVMqf9G1FrfXt9fT6wGu`, page "Round 2 — E + D merged". Node links are listed in SPEC §10. If the Figma MCP server is connected, use `get_design_context` / `get_screenshot` on those nodes. The designs draw a plugin title bar for context; Figma provides the real one, so don't build it.

## Stack
- create-figma-plugin v4, template `plugin/preact-resizable` (`npx --yes create-figma-plugin`)
- TypeScript strict, Preact, `@create-figma-plugin/ui`, `@create-figma-plugin/utilities`
- Vitest for unit tests

## Commands
```bash
npm install
npm run build        # build-figma-plugin --typecheck --minify  → manifest.json + build/
npm run watch        # rebuild on change
npm test             # vitest run
```
To try it in Figma: Plugins → Development → Import plugin from manifest… → pick `manifest.json`. Never edit `manifest.json` by hand; it is generated from the `"figma-plugin"` key in `package.json`.

## Repo layout
See SPEC §4. In short: `src/main.ts` + `src/main/*` (Figma API only), `src/ui.tsx` + `src/ui/*` (Preact UI and state), `src/engine/*` (pure color math), `src/types/*` (events, state), `docs/SPEC.md`, `CHANGELOG.md`.

## How to work here
1. **Phase by phase.** Build only the current phase from SPEC §14. Start a phase by restating its scope and a short plan. End it with: `npm test` green, `npm run build` clean, the phase's manual checks done, `CHANGELOG.md` updated. Then stop and wait for review before starting the next phase.
2. **Keep the engine pure and stable.** No Figma API or DOM in `src/engine`. Extend its API instead of rewriting it. If an output changes, update the fixtures in the same commit and explain why in `CHANGELOG.md`.
3. **The UI computes, the main thread writes.** Payloads sent to the main thread carry final hex/RGB values, so the canvas and variables always match the preview.
4. **Ask when the spec is silent or contradicts itself.** Don't invent behaviour for open questions (SPEC §16); propose options instead.

## Non-negotiable rules
- WCAG 2.2 is the requirement: text 4.5:1 (AA), 7:1 (AAA), 3:1 = "AA Large"; UI boundaries and focus rings 3:1. APCA is information only and off by default.
- Compare raw ratios; display them with `formatRatio()` (floors), never `toFixed()` on its own.
- The plugin's own UI must meet AA in Figma's light and dark themes. Use the tokens in SPEC §8 (`#006FD1` instead of Figma's `#0D99FF`, `#6E6E6E` instead of `#808080`, `#005BAD` for text on `#E5F4FF`) and keep `tokens.test.ts` passing.
- `documentAccess` is `dynamic-page`: use only async document APIs (`getNodeByIdAsync`, `getLocalVariablesAsync`, `getLocalVariableCollectionsAsync`, `getVariableByIdAsync`).
- Load fonts before creating or editing text.
- Every write action is a single undo step: call `figma.commitUndo()` after it.
- Never delete nodes or variables without an explicit confirmation from the user in the UI.
- No network access (`networkAccess.allowedDomains: ["none"]`), no analytics.
- Only local variables are written; library collections are read-only.

## Code conventions
- TypeScript strict, no `any`, no non-null assertions outside tests. Named exports.
- Typed events (`EventHandler` types in `src/types/events.ts`) for every UI ↔ main message.
- Small components; one file per component. Colors and spacing come from `src/ui/tokens.css`, never inline hex values (except the user's colors).
- Every interactive element is reachable by keyboard and has an accessible name; icon buttons get `aria-label` and a tooltip. Curve points support arrow keys (see SPEC §8).
- Recompute at most once per animation frame while dragging.
- Commit messages: `phase-N: <what changed>`.

## Definition of done (every phase)
- [ ] Scope of the phase implemented as in SPEC §10–§14, matching the Figma screens
- [ ] `npm test` and `npm run build` pass with no type errors
- [ ] Manual checks from SPEC §14 and §15 done in Figma (light and dark theme)
- [ ] Keyboard-only pass on the new UI
- [ ] `CHANGELOG.md` updated; open questions raised, not guessed
