/**
 * Checks that the plugin's own UI meets WCAG 2.2 AA in Figma's light and dark
 * themes (SPEC §3.3, §8). Values are read from tokens.css.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { contrastRatio, hexToRgb } from '../engine/colorEngine'

const css = readFileSync(join(__dirname, 'tokens.css'), 'utf8')

function block(marker: string): Record<string, string> {
  const start = css.indexOf(marker)
  if (start < 0) throw new Error(`Missing ${marker} in tokens.css`)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  const out: Record<string, string> = {}
  for (const m of css.slice(open + 1, close).matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2]
  return out
}

function sharedBlock(): Record<string, string> {
  const marker = '/* Theme-independent'
  const start = css.indexOf(marker)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  const out: Record<string, string> = {}
  for (const m of css.slice(open + 1, close).matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2]
  return out
}

const themes = { light: block('/* @theme light */'), dark: block('/* @theme dark */') }
const shared = sharedBlock()

function ratio(tokens: Record<string, string>, a: string, b: string): number {
  const x = tokens[a] ?? shared[a]
  const y = tokens[b] ?? shared[b]
  if (!x || !y) throw new Error(`Unknown token ${x ? b : a}`)
  const rx = hexToRgb(x)
  const ry = hexToRgb(y)
  if (!rx || !ry) throw new Error('Bad hex')
  return contrastRatio(rx, ry)
}

/** [text, background] pairs that need 4.5:1. */
const TEXT_PAIRS: [string, string][] = [
  ['--bcs-text', '--bcs-bg'],
  ['--bcs-text', '--bcs-bg-secondary'],
  ['--bcs-text', '--bcs-bg-tertiary'],
  ['--bcs-text-secondary', '--bcs-bg'],
  ['--bcs-text-secondary', '--bcs-bg-secondary'],
  ['--bcs-brand-text', '--bcs-brand-bg'],
  ['--bcs-on-brand', '--bcs-brand'],
  ['--bcs-on-brand', '--bcs-brand-hover'],
  ['--bcs-error-text', '--bcs-bg'],
  ['--bcs-error-text', '--bcs-bg-secondary'],
  ['--bcs-tooltip-text', '--bcs-tooltip-bg'],
  ['--figma-color-text-onbrand', '--figma-color-bg-brand'],
  ['--figma-color-text-onbrand', '--figma-color-bg-brand-hover'],
  ['--figma-color-text-secondary', '--bcs-bg'],
  ['--figma-color-text-secondary', '--bcs-bg-secondary'],
  ['--figma-color-text-brand', '--bcs-bg'],
]

/** [indicator, background] pairs that need 3:1 (SC 1.4.11: focus rings, control boundaries, selected points). */
const NON_TEXT_PAIRS: [string, string][] = [
  ['--bcs-focus', '--bcs-bg'],
  ['--bcs-focus', '--bcs-bg-secondary'],
  ['--bcs-focus', '--bcs-brand-bg'],
  ['--bcs-indicator', '--bcs-bg'],
  ['--bcs-indicator', '--bcs-bg-secondary'],
  ['--bcs-control-border', '--bcs-bg'],
  ['--bcs-control-border', '--bcs-bg-secondary'],
  ['--bcs-graph-line', '--bcs-bg'],
  ['--bcs-graph-line', '--bcs-bg-secondary'],
  ['--bcs-graph-line', '--bcs-graph-limit'],
  ['--figma-color-border-selected', '--bcs-bg'],
  // Contrast grid: AAA and AA cells stand out from the card; AA Large and Fail are told apart by text (legend, tooltip, table).
  ['--bcs-grid-aaa', '--bcs-bg'],
  ['--bcs-grid-aa', '--bcs-bg'],
]

const BADGES = ['pass', 'large', 'fail', 'neutral', 'info']

describe.each(Object.entries(themes))('UI tokens — %s theme', (_name, tokens) => {
  it.each(TEXT_PAIRS)('%s on %s ≥ 4.5:1', (a, b) => {
    expect(ratio(tokens, a, b)).toBeGreaterThanOrEqual(4.5)
  })
  it.each(NON_TEXT_PAIRS)('%s against %s ≥ 3:1', (a, b) => {
    expect(ratio(tokens, a, b)).toBeGreaterThanOrEqual(3)
  })
})

describe('badges and sample surface (theme-independent)', () => {
  it.each(BADGES)('%s badge text ≥ 4.5:1 on its tint', (b) => {
    expect(ratio({}, `--bcs-badge-${b}-text`, `--bcs-badge-${b}-bg`)).toBeGreaterThanOrEqual(4.5)
  })
  it('sample text on the sample surface', () => {
    expect(ratio({}, '--bcs-sample-text', '--bcs-sample-bg')).toBeGreaterThanOrEqual(4.5)
    expect(ratio({}, '--bcs-sample-text-secondary', '--bcs-sample-bg')).toBeGreaterThanOrEqual(4.5)
  })
  it('keeps the documented light values (SPEC §8)', () => {
    expect(themes.light['--bcs-brand']).toBe('#006fd1')
    expect(themes.light['--bcs-text-secondary']).toBe('#6e6e6e')
    expect(themes.light['--bcs-brand-text']).toBe('#005bad')
  })
})
