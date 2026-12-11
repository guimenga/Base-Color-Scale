import type { RGB } from '../engine/colorEngine'
import type { CanvasPrefs } from './state'

/** One swatch card. Every value is final: the main thread only draws it. */
export interface PaletteCard {
  name: string
  hex: string
  rgb: RGB
  /** Ink for the step name on the color block (white or black, whichever contrasts more). */
  ink: RGB
  pinned: boolean
  /** Label lines under the color block, in order. */
  lines: string[]
  /** Variable to bind the swatch fill to, if one exists (Phase 3). */
  variableId?: string
}

export interface PaletteGridCell {
  text: string
  fill: RGB
  ink: RGB
  /** Draw a 1px border (used for "Fail" cells, which are white). */
  stroke: boolean
}

export interface PaletteGrid {
  /** Step names, used for row and column headers. */
  headers: string[]
  /** rows[text][background] */
  rows: PaletteGridCell[][]
  legend: { label: string; cell: PaletteGridCell }[]
}

export interface PaletteScale {
  scaleId: string
  name: string
  subtitle: string
  cards: PaletteCard[]
  grid: PaletteGrid | null
  /** Short hash of everything the palette shows (v0.4), stored on the frame to tell when it's out of date. */
  fingerprint: string
}

/** A palette frame from this plugin on the current page (v0.4). */
export interface PaletteOnPage {
  scaleId: string
  /** Null for palettes made before v0.4 (no fingerprint stored). */
  fingerprint: string | null
}

export interface PalettePayload {
  scales: PaletteScale[]
  layout: CanvasPrefs['layout']
  /** Show the step name on the color block. */
  stepName: boolean
  /** Update a palette frame already on the page instead of adding a new one. */
  replaceExisting: boolean
}
