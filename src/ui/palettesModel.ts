import { useMemo } from 'preact/hooks'

import { libraryScales } from '../lib/areas'
import { addAllScales, palettePayload, stalePalettes } from '../lib/palette'
import type { PalettePayload } from '../types/palette'
import type { ScaleConfig } from '../types/state'
import { useStore } from './store'
import { generateCached } from './systemModel'

export interface PalettesModel {
  /** Scales whose palette on the current page shows an older state (SPEC 14d D). */
  stale: ScaleConfig[]
  /** "Add all N palettes" applies: 2+ Library scales and no palette from this plugin on the page (SPEC 14d C). */
  addAll: ScaleConfig[] | null
  /** Payload that rebuilds the stale palettes in place. */
  updatePayload: () => PalettePayload
  /** Payload that adds every Library scale's palette. */
  addAllPayload: () => PalettePayload
}

/** What the canvas holds versus the scales, for the footer and the Output row. */
export function usePalettesModel(): PalettesModel {
  const { state } = useStore()
  const { doc } = state
  const onPage = state.local.palettes
  const info = state.local.variables
  const prefs = doc.output.canvas
  const stale = useMemo(
    () => (onPage && onPage.length > 0 ? stalePalettes(doc.scales.map((config) => ({ config, result: generateCached(config) })), onPage, prefs, info) : []),
    [doc.scales, onPage, prefs, info],
  )
  const library = libraryScales(doc)
  const addAll = addAllScales(doc, onPage)
  const build = (configs: ScaleConfig[], replace: boolean): PalettePayload =>
    palettePayload(configs.map((config) => ({ config, result: generateCached(config) })), prefs, replace, info)
  return {
    stale,
    addAll,
    updatePayload: () => build(stale, true),
    addAllPayload: () => build(library, false),
  }
}
