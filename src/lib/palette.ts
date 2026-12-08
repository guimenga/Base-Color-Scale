/**
 * Builds the "Add palette to file" payload (SPEC §11) from computed scales.
 * Pure: the main thread only draws what this returns, so the canvas always
 * matches the preview.
 */
import { apcaContrast, formatRatio, hexToRgb, type RGB, type ScaleResult, type WcagLevel } from '../engine/colorEngine'
import type { PaletteCard, PaletteGrid, PaletteGridCell, PalettePayload, PaletteScale } from '../types/palette'
import type { CanvasPrefs, ScaleConfig } from '../types/state'
import { contrastGrid, formatLc } from './contrast'
import { formatOklch, formatRatio1 } from './format'

const WHITE: RGB = { r: 1, g: 1, b: 1 }
const BLACK: RGB = { r: 0, g: 0, b: 0 }

function rgb(hex: string): RGB {
  const v = hexToRgb(hex)
  if (!v) throw new Error(`bad hex ${hex}`)
  return v
}

/** Contrast-grid cell colors by level (same grays as the preview's light theme). */
export const GRID_LEVEL_CELLS: Record<WcagLevel, Omit<PaletteGridCell, 'text'>> = {
  AAA: { fill: rgb('#1E1E1E'), ink: WHITE, stroke: false },
  AA: { fill: rgb('#6E6E6E'), ink: WHITE, stroke: false },
  'AA Large': { fill: rgb('#C4C4C4'), ink: rgb('#1E1E1E'), stroke: false },
  Fail: { fill: WHITE, ink: rgb('#1E1E1E'), stroke: true },
}

function inkLine(label: string, ratio: number, level: WcagLevel, lc: number, labels: CanvasPrefs['labels']): string | null {
  const parts: string[] = []
  if (labels.wcag) parts.push(`${formatRatio(ratio)} ${level}`)
  if (labels.apca) parts.push(formatLc(lc))
  return parts.length > 0 ? `${label} ${parts.join(' · ')}` : null
}

export function paletteCards(config: ScaleConfig, result: ScaleResult, labels: CanvasPrefs['labels']): PaletteCard[] {
  return result.steps.map((s) => {
    const lines: string[] = []
    if (labels.hexOklch) lines.push(s.hex, formatOklch(s.oklch))
    const white = inkLine('White', s.onWhite, s.levelOnWhite, apcaContrast(WHITE, s.rgb), labels)
    const black = inkLine('Black', s.onBlack, s.levelOnBlack, apcaContrast(BLACK, s.rgb), labels)
    if (white) lines.push(white)
    if (black) lines.push(black)
    const card: PaletteCard = {
      name: s.name,
      hex: s.hex,
      rgb: s.rgb,
      ink: s.onBlack >= s.onWhite ? BLACK : WHITE,
      pinned: s.pinned,
      lines,
    }
    const variableId = config.variableIds?.[s.name]
    if (variableId) card.variableId = variableId
    return card
  })
}

export function paletteGrid(result: ScaleResult): PaletteGrid {
  const rows = contrastGrid(result.steps).map((row) => row.map((c) => ({ text: formatRatio1(c.ratio), ...GRID_LEVEL_CELLS[c.level] })))
  const legend = (['AAA', 'AA', 'AA Large', 'Fail'] as const).map((level) => ({
    label: level,
    cell: { text: '', ...GRID_LEVEL_CELLS[level] },
  }))
  return { headers: result.steps.map((s) => s.name), rows, legend }
}

export function paletteScale(config: ScaleConfig, result: ScaleResult, labels: CanvasPrefs['labels']): PaletteScale {
  const pinned = result.pinIndex !== null ? result.steps[result.pinIndex] : null
  const pin = pinned && pinned.pinned ? `pinned at ${pinned.name}` : 'hue only'
  return {
    scaleId: config.id,
    name: config.name,
    subtitle: `${result.source.hex} · ${pin} · ${result.steps.length} steps · WCAG 2.2`,
    cards: paletteCards(config, result, labels),
    grid: labels.contrastGrid ? paletteGrid(result) : null,
  }
}

export function palettePayload(
  scales: { config: ScaleConfig; result: ScaleResult }[],
  prefs: CanvasPrefs,
  replaceExisting: boolean,
): PalettePayload {
  return {
    scales: scales.map((s) => paletteScale(s.config, s.result, prefs.labels)),
    layout: prefs.layout,
    stepName: prefs.labels.step,
    replaceExisting,
  }
}
