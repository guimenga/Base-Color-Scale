import { useMemo } from 'preact/hooks'

import { generateScale } from '../engine/colorEngine'
import { findCollection, patternError, planVariables } from '../lib/variables'
import type { PluginState } from '../types/state'
import type { FileCollection, VariablesPlan } from '../types/variables'
import { useStore } from './store'

export interface VariablesModel {
  plan: VariablesPlan
  /** The existing collection the variables go into, or null for a new one. */
  target: FileCollection | null
  patternError: string | null
  /** Variables have been read from the file. */
  loaded: boolean
  scaleCount: number
}

/** Plans the variables for the checked scales against what the file holds. Shared by the panel, the footer and the preview. */
export function useVariablesModel(): VariablesModel {
  const { state } = useStore()
  const { doc } = state
  const info = state.local.variables
  const prefs = doc.output.variables
  const scales = useMemo(() => doc.scales.filter((s) => prefs.scaleIds.includes(s.id)).map((config) => ({ config, result: generateScale(config.params) })), [doc.scales, prefs.scaleIds])
  const target = findCollection(info, prefs.collectionName)
  const plan = useMemo(() => planVariables(scales, prefs, info, target), [scales, prefs, info, target])
  return { plan, target, patternError: patternError(prefs.namePattern, scales.length), loaded: info !== null, scaleCount: scales.length }
}

/**
 * The state sent with the last variables write. The main thread saves it (plus
 * the new ids) in the same undo step, so the UI must not save it again.
 */
export const pendingWrite: { state: PluginState | null } = { state: null }
