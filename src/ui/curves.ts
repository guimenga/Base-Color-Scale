/** Builds the L / C / H graph data and edit handlers for the active scale. */
import { DEFAULT_SCALE_PARAMS, hueDelta, type ChromaCurve, type LightnessCurve, type ScaleResult } from '../engine/colorEngine'
import {
  applyCurveChange,
  C_STEP,
  clampChroma,
  clampLightness,
  H_STEP,
  hasOverride,
  hueShiftForEnd,
  L_STEP,
  nearestIndex,
  peakIndex,
  resetCurve,
  setChromaCurve,
  setChromaPeak,
  setHueShift,
  setLightnessCurve,
  setLightnessEnd,
  setOverride,
  wrapHue,
  type Channel,
} from '../lib/scaleEdits'
import type { ScaleConfig } from '../types/state'
import type { CurvePoint } from './components/CurveGraph'

export interface ChannelModel {
  channel: Channel
  title: string
  short: string
  points: CurvePoint[]
  domain: [number, number]
  requested?: number[]
  limit?: number[]
  step: number
  format: (v: number) => string
  /** Each returns the updated scale. */
  change: (scale: ScaleConfig, index: number, value: number) => ScaleConfig
  reset: (scale: ScaleConfig, index: number) => ScaleConfig
  resetCurve: (scale: ScaleConfig) => ScaleConfig
  preset?: { value: string; options: { value: string; text: string }[]; set: (scale: ScaleConfig, value: string) => ScaleConfig }
  /** Short summary shown next to the title, e.g. "No shift · 43°". */
  summary?: string
}

export const LIGHTNESS_PRESETS: { value: LightnessCurve; text: string }[] = [
  { value: 'linear', text: 'Linear' },
  { value: 'ease-in', text: 'Ease in' },
  { value: 'ease-out', text: 'Ease out' },
  { value: 'ease-in-out', text: 'Ease in-out' },
]

export const CHROMA_PRESETS: { value: ChromaCurve; text: string }[] = [
  { value: 'smooth', text: 'Smooth taper' },
  { value: 'linear', text: 'Linear taper' },
  { value: 'flat', text: 'Flat' },
]

const fmt3 = (v: number): string => v.toFixed(3)
const fmtHue = (v: number): string => `${wrapHue(v).toFixed(1)}°`

function isEnd(i: number, n: number): boolean {
  return i === 0 || i === n - 1
}

function hasChannelOverride(scale: ScaleConfig, i: number, ch: Channel): boolean {
  return scale.params.overrides?.[i]?.[ch] !== undefined
}

export function lightnessModel(scale: ScaleConfig, result: ScaleResult): ChannelModel {
  const n = result.steps.length
  return {
    channel: 'l',
    title: 'Lightness',
    short: 'L',
    points: result.steps.map((s) => ({ name: s.name, value: s.oklch.l, sliderValue: s.oklch.l, readonly: s.pinned, emphasized: s.pinned })),
    domain: [0, 1],
    step: L_STEP,
    format: fmt3,
    change: (sc, i, v) => {
      const st = result.steps[i]
      if (st.pinned) return sc
      if (isEnd(i, n) && !hasChannelOverride(sc, i, 'l')) return setLightnessEnd(sc, i === 0 ? 'max' : 'min', v)
      return setOverride(sc, i, { l: clampLightness(result, i, v) })
    },
    reset: (sc, i) => {
      if (hasChannelOverride(sc, i, 'l')) return setOverride(sc, i, { l: undefined })
      if (isEnd(i, n)) return setLightnessEnd(sc, i === 0 ? 'max' : 'min', i === 0 ? DEFAULT_SCALE_PARAMS.lightness.max : DEFAULT_SCALE_PARAMS.lightness.min)
      return sc
    },
    resetCurve: (sc) => resetCurve(sc, 'l'),
    preset: {
      value: scale.params.lightness.curve,
      options: LIGHTNESS_PRESETS,
      set: (sc, v) => setLightnessCurve(sc, v as LightnessCurve),
    },
  }
}

export function chromaModel(scale: ScaleConfig, result: ScaleResult): ChannelModel {
  const p = peakIndex(result)
  const peak = scale.params.chroma.peak ?? result.source.oklch.c
  const top = Math.max(0.05, peak, ...result.steps.map((s) => Math.max(s.oklch.c, s.requestedChroma)))
  return {
    channel: 'c',
    title: 'Chroma',
    short: 'C',
    points: result.steps.map((s, i) => {
      const isPeak = i === p && !hasOverride(scale.params, i)
      return { name: s.name, value: s.oklch.c, sliderValue: isPeak ? peak : s.oklch.c, readonly: false, emphasized: s.pinned }
    }),
    domain: [0, Math.ceil((top * 1.15) / 0.05) * 0.05],
    requested: result.steps.map((s) => s.requestedChroma),
    limit: result.steps.map((s) => s.maxChroma),
    step: C_STEP,
    format: fmt3,
    change: (sc, i, v) => {
      if (i === p && !hasOverride(sc.params, i)) return setChromaPeak(sc, v)
      const st = result.steps[i]
      return setOverride(sc, i, { c: clampChroma(st.oklch.l, st.oklch.h, v) })
    },
    reset: (sc, i) => {
      if (hasChannelOverride(sc, i, 'c')) return setOverride(sc, i, { c: undefined })
      if (i === p) return applyCurveChange(sc, (pp) => ({ ...pp, chroma: { curve: pp.chroma.curve, floor: pp.chroma.floor } }))
      return sc
    },
    resetCurve: (sc) => resetCurve(sc, 'c'),
    preset: {
      value: scale.params.chroma.curve,
      options: CHROMA_PRESETS,
      set: (sc, v) => setChromaCurve(sc, v as ChromaCurve),
    },
  }
}

export function hueModel(scale: ScaleConfig, result: ScaleResult): ChannelModel {
  const n = result.steps.length
  const H0 = result.source.oklch.h
  const ref = result.pinIndex ?? nearestIndex(result)
  const values = result.steps.map((s) => H0 + hueDelta(H0, s.oklch.h))
  const spread = Math.max(30, ...values.map((v) => Math.abs(v - H0) + 10))
  const shift = scale.params.hueShift
  const shiftText = Math.abs(shift) < 0.05 ? 'No shift' : `Shift ${shift > 0 ? '+' : ''}${shift.toFixed(0)}°`
  return {
    channel: 'h',
    title: 'Hue',
    short: 'H',
    points: result.steps.map((s, i) => ({ name: s.name, value: values[i], sliderValue: values[i], readonly: s.pinned, emphasized: s.pinned })),
    domain: [H0 - spread, H0 + spread],
    step: H_STEP,
    format: fmtHue,
    summary: `${shiftText} · ${Math.round(H0)}°`,
    change: (sc, i, v) => {
      const st = result.steps[i]
      if (st.pinned) return sc
      if (isEnd(i, n) && i !== ref && !hasChannelOverride(sc, i, 'h')) {
        const s = hueShiftForEnd(result, i, v)
        return s === null ? sc : setHueShift(sc, s)
      }
      return setOverride(sc, i, { h: wrapHue(v) })
    },
    reset: (sc, i) => {
      if (hasChannelOverride(sc, i, 'h')) return setOverride(sc, i, { h: undefined })
      if (isEnd(i, n)) return setHueShift(sc, 0)
      return sc
    },
    resetCurve: (sc) => resetCurve(sc, 'h'),
  }
}

export function channelModels(scale: ScaleConfig, result: ScaleResult): ChannelModel[] {
  return [lightnessModel(scale, result), chromaModel(scale, result), hueModel(scale, result)]
}
