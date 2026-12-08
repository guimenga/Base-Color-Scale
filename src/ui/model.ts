import { useMemo } from 'preact/hooks'

import { generateScale, type ScaleParams, type ScaleResult } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import { activeScale, draftParams, useStore } from './store'

export interface ScaleModel {
  /** null while creating the first scale (R1). */
  config: ScaleConfig | null
  name: string
  params: ScaleParams
  result: ScaleResult
}

/** The scale shown in the panel and preview: the active scale, or the draft. */
export function useScaleModel(): ScaleModel {
  const { state } = useStore()
  const config = activeScale(state.doc)
  const params = config ? config.params : draftParams(state.draft)
  const result = useMemo(() => generateScale(params), [params])
  return { config, name: config ? config.name : state.draft.name || 'scale', params, result }
}
