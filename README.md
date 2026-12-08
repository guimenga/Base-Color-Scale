# Base-Color-Scale
OKLCH-based perceptually uniform color scale and system generator

A Figma plugin that turns one color into an OKLCH scale, lets you shape it with lightness, chroma and hue curves, and checks every step against WCAG 2.2. See `docs/SPEC.md` for the full spec and `CHANGELOG.md` for progress.

## Development

Built with [Create Figma Plugin](https://yuanqing.github.io/create-figma-plugin/). Requires Node.js 22+ and the Figma desktop app.

```bash
npm install
npm test          # unit tests (Vitest)
npm run build     # typecheck + build → manifest.json and build/
npm run watch     # rebuild on change
```

To run it in Figma: Plugins → Development → Import plugin from manifest… and pick `manifest.json`. Open the console with Plugins → Development → Show/Hide console.

`manifest.json` is generated from the `"figma-plugin"` key in `package.json`; don't edit it by hand.
