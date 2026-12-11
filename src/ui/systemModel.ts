import { useMemo } from 'preact/hooks'

import { generateScale, type ScaleResult } from '../engine/colorEngine'
import { planSemantic, type SemanticPlan } from '../lib/semantic'
import { systemModel, type SystemModel } from '../lib/system'
import { patternError } from '../lib/variables'
import type { ScaleConfig } from '../types/state'
import { useStore } from './store'

export interface SystemView extends SystemModel {
  plan: SemanticPlan | null
  patternError: string | null
  loaded: boolean
}

/** Scales generated once per params object (shared by the roles, the plan and the preview). */
const cache = new WeakMap<object, ScaleResult>()
export const generateCached = (c: ScaleConfig): ScaleResult => {
  const hit = cache.get(c.params)
  if (hit) return hit
  const r = generateScale(c.params)
  cache.set(c.params, r)
  return r
}

/** Roles resolved against the scales, plus the semantic plan against the file. */
export function useSystem(): SystemView {
  const { state } = useStore()
  const { doc } = state
  const info = state.local.variables
  const model = useMemo(() => systemModel(doc, generateCached), [doc.scales, doc.system])
  const plan = useMemo(
    () => (model.missing.length === 0 ? planSemantic(doc, model, info, generateCached) : null),
    [model, info, doc.output.variables, doc.system],
  )
  return { ...model, plan, patternError: patternError(doc.output.variables.namePattern, 2), loaded: info !== null }
}

/** The roles the sample app shows: the saved system, or with "Preview as…" a scale swapped into a slot (SPEC 14c). */
export function useSampleSystem(): SystemModel {
  const { state } = useStore()
  const sys = useSystem()
  const p = state.local.previewAs
  const scale = p ? state.doc.scales.find((s) => s.id === p.scaleId) : undefined
  return useMemo(
    () => (p && scale ? systemModel(state.doc, generateCached, { slot: p.slot, scale }) : sys),
    [sys, p, scale, state.doc.scales, state.doc.system],
  )
}
