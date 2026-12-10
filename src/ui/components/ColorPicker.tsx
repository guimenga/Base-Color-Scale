import { IconButton, IconEyedropper24, IconEyedropperSmall24, SegmentedControl } from '@create-figma-plugin/ui'
import { emit as emitToMain, once } from '@create-figma-plugin/utilities'
import { h, type JSX } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import { contrastRatio, formatRatio, linearToSrgb, oklchToLinear, oklchToRgb, parseColor, rgbToHex, rgbToHsl, rgbToOklch, type RGB } from '../../engine/colorEngine'
import { BLACK, contrastLines, LEVEL_RATIO, polylinePoints, WHITE } from '../../lib/contrastLines'
import { bareHex } from '../../lib/format'
import { arrowStep, stepMultiplier, type NumberRange } from '../../lib/keys'
import { clampToGamut, hsvToRgb, PICKER_C_MAX, rgbToHsv, type Hsv } from '../../lib/picker'
import type { ReadSelectionPaintHandler, SelectionPaintHandler } from '../../types/events'
import type { InputFormat, PickerLevel, PickerMode } from '../../types/state'
import { activeScale, useStore } from '../store'
import { generateCached } from '../systemModel'
import { cx, rafThrottle } from '../util'
import { eyeDropper } from './eyedropper'
import { ImageSampler } from './ImageSampler'
import styles from './ColorPicker.css'

interface Lch {
  l: number
  c: number
  h: number
}

export interface ColorPickerProps {
  /** Current color (from the host). */
  rgb: RGB
  format: InputFormat
  onFormatChange: (format: InputFormat) => void
  mode: PickerMode
  onModeChange: (mode: PickerMode) => void
  /** Called at most once per animation frame while dragging. */
  onChange: (rgb: RGB) => void
  onClose: (returnFocus: boolean) => void
  anchor: HTMLElement
  /** Accessible name, e.g. "Base color". */
  label: string
}

const MODE_OPTIONS = [
  { value: 'hsv', children: 'HSV' },
  { value: 'oklch', children: 'OKLCH' },
]

const LEVEL_OPTIONS = [
  { value: 'aa', children: 'AA' },
  { value: 'aaa', children: 'AAA' },
]

const PLANE_RES = 128
const WIDTH = 240
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const wrap = (h: number): number => ((h % 360) + 360) % 360

/** Keyboard step for one arrow press; Shift multiplies by 10. */
function keyDelta(e: KeyboardEvent): { dx: number; dy: number } | null {
  const k = stepMultiplier(e)
  if (e.key === 'ArrowLeft') return { dx: -k, dy: 0 }
  if (e.key === 'ArrowRight') return { dx: k, dy: 0 }
  if (e.key === 'ArrowUp') return { dx: 0, dy: k }
  if (e.key === 'ArrowDown') return { dx: 0, dy: -k }
  return null
}

/** Draws the OKLCH lightness × chroma plane for one hue. Out-of-gamut pixels stay transparent. */
function drawPlane(canvas: HTMLCanvasElement, hue: number): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const img = ctx.createImageData(PLANE_RES, PLANE_RES)
  for (let y = 0; y < PLANE_RES; y++) {
    const l = 1 - y / (PLANE_RES - 1)
    for (let x = 0; x < PLANE_RES; x++) {
      const c = (x / (PLANE_RES - 1)) * PICKER_C_MAX
      const lin = oklchToLinear({ l, c, h: hue })
      const i = (y * PLANE_RES + x) * 4
      if (lin.some((v) => v < -1e-3 || v > 1 + 1e-3)) continue
      img.data[i] = Math.round(clamp(linearToSrgb(lin[0]), 0, 1) * 255)
      img.data[i + 1] = Math.round(clamp(linearToSrgb(lin[1]), 0, 1) * 255)
      img.data[i + 2] = Math.round(clamp(linearToSrgb(lin[2]), 0, 1) * 255)
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

/** OKLCH hue strip at a fixed, mostly in-gamut lightness and chroma. */
function drawHueStrip(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  for (let x = 0; x < w; x++) {
    const rgb = oklchToRgb({ l: 0.72, c: 0.14, h: (x / (w - 1)) * 360 })
    ctx.fillStyle = rgbToHex(rgb)
    ctx.fillRect(x, 0, 1, canvas.height)
  }
}

interface ArrowSpec {
  step: number
  range: NumberRange
}

/** Arrow-key steps for the picker's number fields (HEX has none). */
const ARROWS = {
  hue: { step: 1, range: { min: 0, max: 360, decimals: 1, wrap: true } },
  percent: { step: 1, range: { min: 0, max: 100, decimals: 1 } },
  l: { step: 0.01, range: { min: 0, max: 1, decimals: 3 } },
  c: { step: 0.01, range: { min: 0, max: PICKER_C_MAX, decimals: 3 } },
} satisfies Record<string, ArrowSpec>

function FieldInput({ label, value, width, arrows, onCommit }: { label: string; value: string; width?: number; arrows?: ArrowSpec; onCommit: (text: string) => void }) {
  const [text, setText] = useState(value)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setText(value)
  }, [value, editing])
  const commit = (): void => {
    if (text !== value) onCommit(text)
  }
  return (
    <input
      class={styles.field}
      style={width ? { flex: `0 0 ${width}px` } : undefined}
      aria-label={label}
      title={label}
      value={text}
      spellcheck={false}
      onFocus={() => setEditing(true)}
      onBlur={() => {
        commit()
        setEditing(false)
      }}
      onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit()
          ;(e.currentTarget as HTMLInputElement).select()
          return
        }
        // ↑/↓ = 1 step, Shift = 10×, ⌘/Ctrl = 0.1×; applied right away.
        const next = arrows ? arrowStep(e, text, arrows.step, arrows.range) : null
        if (next === null) return
        e.preventDefault()
        const t = String(next)
        setText(t)
        onCommit(t)
      }}
    />
  )
}

/**
 * Popover color picker: a 2D area (HSV saturation × brightness, or OKLCH
 * chroma × lightness), a hue slider, an eyedropper and value fields in the
 * shared input format. No alpha: scales are always opaque.
 */
export function ColorPicker({ rgb, format, onFormatChange, mode, onModeChange, onChange, onClose, anchor, label }: ColorPickerProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const planeRef = useRef<HTMLCanvasElement>(null)
  const hueCanvasRef = useRef<HTMLCanvasElement>(null)

  const [hsv, setHsvState] = useState<Hsv>(() => rgbToHsv(rgb))
  const [lch, setLchState] = useState<Lch>(() => rgbToOklch(rgb))
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const { state, dispatch } = useStore()
  const level = state.doc.ui.pickerLevel
  const [sampling, setSampling] = useState<Uint8Array | null>(null)
  const [pickNote, setPickNote] = useState<string | null>(null)
  const scales = state.doc.scales
  const own = activeScale(state.doc)
  const [swatchScale, setSwatchScale] = useState<string | null>(() => (scales.find((s) => s.id !== own?.id) ?? scales[0] ?? null)?.id ?? null)
  // Refs mirror the state so fast key repeats and pointer moves never read a stale value.
  const hsvRef = useRef(hsv)
  const lchRef = useRef(lch)
  const setHsv = (next: Hsv): void => {
    hsvRef.current = next
    setHsvState(next)
  }
  const setLch = (next: Lch): void => {
    lchRef.current = next
    setLchState(next)
  }
  /** Grays have no hue: keep the previous one so the hue slider does not jump to 0. */
  const syncFromRgb = (next: RGB, skip?: 'hsv' | 'oklch'): void => {
    if (skip !== 'hsv') {
      const v = rgbToHsv(next)
      setHsv(v.s === 0 || v.v === 0 ? { ...v, h: hsvRef.current.h } : v)
    }
    if (skip !== 'oklch') {
      const o = rgbToOklch(next)
      setLch(o.c < 1e-4 ? { ...o, h: lchRef.current.h } : o)
    }
  }
  /** Last color this picker emitted, so host echoes don't reset the hue of grays. */
  const emitted = useRef(rgbToHex(rgb))

  // Follow changes made elsewhere (text field, eyedropper, undo).
  const hex = rgbToHex(rgb)
  useEffect(() => {
    if (hex === emitted.current) return
    emitted.current = hex
    syncFromRgb(rgb)
  }, [hex])

  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const throttle = useMemo(() => rafThrottle((next: RGB) => onChangeRef.current(next)), [])
  useEffect(() => () => throttle.flush(), [])

  const emit = (next: RGB, now = false): void => {
    emitted.current = rgbToHex(next)
    if (now) {
      throttle.cancel()
      onChangeRef.current(next)
    } else throttle.call(next)
  }

  const applyHsv = (next: Hsv, now = false): void => {
    const fixed = { h: clamp(next.h, 0, 360), s: clamp(next.s, 0, 1), v: clamp(next.v, 0, 1) }
    setHsv(fixed)
    const out = hsvToRgb(fixed)
    syncFromRgb(out, 'hsv')
    emit(out, now)
  }
  const applyLch = (next: Lch, now = false): void => {
    const h = clamp(next.h, 0, 360)
    const l = clamp(next.l, 0, 1)
    const fixed = { l, c: clampToGamut(l, next.c, h), h }
    setLch(fixed)
    const out = oklchToRgb(fixed)
    syncFromRgb(out, 'oklch')
    emit(out, now)
  }
  const applyRgb = (next: RGB): void => {
    syncFromRgb(next)
    emit(next, true)
  }

  // Position: below the anchor, or above it when there is no room; clamped to the window.
  const place = (): void => {
    const el = rootRef.current
    if (!el) return
    const a = anchor.getBoundingClientRect()
    const h = el.offsetHeight
    let top = a.bottom + 4
    if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - h - 4)
    const left = clamp(a.left, 8, Math.max(8, window.innerWidth - WIDTH - 8))
    setPos({ left, top })
  }
  useLayoutEffect(place, [])
  useEffect(() => {
    const onScroll = (): void => place()
    window.addEventListener('resize', onScroll)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [])

  // Focus the area when opened; close on outside pointer or when focus leaves.
  useEffect(() => {
    thumbRef.current?.focus()
    const onDown = (e: PointerEvent): void => {
      const t = e.target as Node
      if (rootRef.current?.contains(t) || anchor.contains(t)) return
      onClose(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [])

  // Redraw the OKLCH plane when the hue changes.
  useEffect(() => {
    if (mode === 'oklch' && planeRef.current) drawPlane(planeRef.current, lch.h)
  }, [mode, Math.round(lch.h * 2)])
  useEffect(() => {
    if (mode === 'oklch' && hueCanvasRef.current) drawHueStrip(hueCanvasRef.current)
  }, [mode])

  // --- 2D area ------------------------------------------------------------------
  const areaFromPointer = (e: PointerEvent, now = false): void => {
    const el = areaRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = clamp((e.clientX - r.left) / r.width, 0, 1)
    const y = clamp((e.clientY - r.top) / r.height, 0, 1)
    if (mode === 'hsv') applyHsv({ h: hsvRef.current.h, s: x, v: 1 - y }, now)
    else applyLch({ l: 1 - y, c: x * PICKER_C_MAX, h: lchRef.current.h }, now)
  }
  const onAreaDown = (e: PointerEvent): void => {
    if (e.button !== 0) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    thumbRef.current?.focus()
    areaFromPointer(e)
    e.preventDefault()
  }
  const onAreaMove = (e: PointerEvent): void => {
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) areaFromPointer(e)
  }
  const onAreaUp = (e: PointerEvent): void => {
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      areaFromPointer(e, true)
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    }
  }
  const onAreaKey = (e: KeyboardEvent): void => {
    const d = keyDelta(e)
    if (!d) return
    e.preventDefault()
    const cur = hsvRef.current
    const o = lchRef.current
    if (mode === 'hsv') applyHsv({ h: cur.h, s: cur.s + d.dx * 0.01, v: cur.v + d.dy * 0.01 }, true)
    else applyLch({ l: o.l + d.dy * 0.005, c: Math.max(0, o.c + d.dx * 0.002), h: o.h }, true)
  }

  // --- Hue slider -----------------------------------------------------------------
  const hue = mode === 'hsv' ? hsv.h : lch.h
  // Contrast lines for the current hue (SPEC 14b); half-degree steps are plenty.
  const hueKey = Math.round(hue * 2) / 2
  const lines = useMemo(() => contrastLines(mode, hueKey, level), [mode, hueKey, level])
  const setHue = (h: number, now = false): void => {
    if (mode === 'hsv') applyHsv({ ...hsvRef.current, h }, now)
    else applyLch({ ...lchRef.current, h }, now)
  }
  const hueFromPointer = (e: PointerEvent, now = false): void => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setHue(clamp((e.clientX - r.left) / r.width, 0, 1) * 360, now)
  }
  const onHueKey = (e: KeyboardEvent): void => {
    let h: number | null = null
    const k = stepMultiplier(e)
    const hue = mode === 'hsv' ? hsvRef.current.h : lchRef.current.h
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') h = hue - k
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') h = hue + k
    else if (e.key === 'Home') h = 0
    else if (e.key === 'End') h = 360
    if (h === null) return
    e.preventDefault()
    setHue(h, true)
  }

  // --- Eyedropper -------------------------------------------------------------------
  const Dropper = eyeDropper()
  const pick = async (): Promise<void> => {
    if (!Dropper) return
    try {
      const res = await new Dropper().open()
      const next = parseColor(res.sRGBHex)
      if (next) applyRgb(next)
    } catch {
      // Cancelled.
    }
  }

  // --- Pick from the Figma selection (SPEC 14b) ------------------------------------------
  const fromSelection = (): void => {
    setPickNote(null)
    once<SelectionPaintHandler>('SELECTION_PAINT', (res) => {
      if ('error' in res) {
        setPickNote(res.error)
        return
      }
      if (res.kind === 'image') {
        setSampling(res.bytes)
        return
      }
      const next = parseColor(res.hex)
      if (next) applyRgb(next)
    })
    emitToMain<ReadSelectionPaintHandler>('READ_SELECTION_PAINT')
  }
  const endSampling = (): void => setSampling(null)
  // Back from the sampler: focus the area once it is mounted again.
  const wasSampling = useRef(false)
  useEffect(() => {
    if (wasSampling.current && !sampling) thumbRef.current?.focus()
    wasSampling.current = sampling !== null
  }, [sampling])

  // --- Swatches from the user's scales -------------------------------------------------
  const swatchConfig = scales.find((s) => s.id === swatchScale) ?? scales[0] ?? null
  const swatches = swatchConfig ? generateCached(swatchConfig).steps : []

  // --- Fields -------------------------------------------------------------------------
  const current = mode === 'hsv' ? hsvToRgb(hsv) : oklchToRgb(lch)
  const onWhite = contrastRatio(current, WHITE)
  const onBlack = contrastRatio(current, BLACK)
  const need = LEVEL_RATIO[level]
  const commitText = (text: string): void => {
    const next = parseColor(text)
    if (next) applyRgb(next)
  }
  const num = (t: string): number => Number(t.replace(/[°%\s]/g, ''))
  let fields: JSX.Element
  if (format === 'hex') {
    fields = <FieldInput label="HEX" value={bareHex(rgbToHex(current))} onCommit={commitText} />
  } else if (format === 'hsl') {
    const v = rgbToHsl(current)
    const hh = Math.round(mode === 'hsv' && v.s === 0 ? hsv.h : v.h)
    const s = Math.round(v.s * 100)
    const l = Math.round(v.l * 100)
    const set = (nh: number, ns: number, nl: number): void => {
      if ([nh, ns, nl].some((x) => !Number.isFinite(x))) return
      commitText(`hsl(${wrap(nh)} ${clamp(ns, 0, 100)}% ${clamp(nl, 0, 100)}%)`)
    }
    fields = (
      <div class={styles.fieldGroup}>
        <FieldInput label="Hue (degrees)" value={String(hh)} arrows={ARROWS.hue} onCommit={(t) => set(num(t), s, l)} />
        <FieldInput label="Saturation (%)" value={String(s)} arrows={ARROWS.percent} onCommit={(t) => set(hh, num(t), l)} />
        <FieldInput label="Lightness (%)" value={String(l)} arrows={ARROWS.percent} onCommit={(t) => set(hh, s, num(t))} />
      </div>
    )
  } else {
    const o = mode === 'oklch' ? lch : rgbToOklch(current)
    const set = (nl: number, nc: number, nh: number): void => {
      if ([nl, nc, nh].some((x) => !Number.isFinite(x))) return
      applyLch({ l: clamp(nl, 0, 1), c: Math.max(0, nc), h: wrap(nh) }, true)
    }
    fields = (
      <div class={styles.fieldGroup}>
        <FieldInput label="OKLCH lightness (0–1)" value={o.l.toFixed(3)} arrows={ARROWS.l} onCommit={(t) => set(num(t), o.c, o.h)} />
        <FieldInput label="OKLCH chroma" value={o.c.toFixed(3)} arrows={ARROWS.c} onCommit={(t) => set(o.l, num(t), o.h)} />
        <FieldInput label="OKLCH hue (degrees)" value={o.h.toFixed(1)} arrows={ARROWS.hue} onCommit={(t) => set(o.l, o.c, num(t))} />
      </div>
    )
  }

  // --- Thumb geometry ------------------------------------------------------------------
  const tx = mode === 'hsv' ? hsv.s : lch.c / PICKER_C_MAX
  const ty = mode === 'hsv' ? 1 - hsv.v : 1 - lch.l
  const areaLabel = mode === 'hsv' ? 'Saturation and brightness' : 'Chroma and lightness'
  const areaText =
    mode === 'hsv'
      ? `Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`
      : `Lightness ${lch.l.toFixed(3)}, chroma ${lch.c.toFixed(3)}`

  return (
    <div
      ref={rootRef}
      class={styles.picker}
      role="dialog"
      aria-label={`${label} picker`}
      style={{ left: `${pos?.left ?? -9999}px`, top: `${pos?.top ?? -9999}px`, width: `${WIDTH}px` }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          e.preventDefault()
          // Esc leaves the image sampler first, then closes the picker.
          if (sampling) endSampling()
          else onClose(true)
        }
      }}
      onFocusOut={(e) => {
        const next = e.relatedTarget as Node | null
        if (next && !rootRef.current?.contains(next) && !anchor.contains(next)) onClose(false)
      }}
    >
      <div class={styles.top}>
        <div role="group" aria-label="Picker mode" class={styles.mode}>
          <SegmentedControl options={MODE_OPTIONS} value={mode} onValueChange={(v: string) => onModeChange(v as PickerMode)} />
        </div>
        {mode === 'oklch' ? <span class={styles.hint}>Hatched = outside sRGB</span> : null}
      </div>

      <div class={styles.contrast}>
        <span class={styles.ratios}>
          <span class={styles.ratio} title={`On white: ${formatRatio(onWhite)}:1. Above the solid line, colors are below ${need}:1 on white.`}>
            <svg class={styles.legend} viewBox="0 0 12 4" aria-hidden="true">
              <line class={styles.legendWhite} x1="0" y1="2" x2="12" y2="2" />
            </svg>
            <span>
              White <strong class={onWhite >= need ? undefined : styles.ratioFail}>{formatRatio(onWhite)}</strong>
              <span class="bcs-visually-hidden">:1{onWhite >= need ? '' : `, below ${need}:1`}</span>
            </span>
          </span>
          <span class={styles.ratio} title={`On black: ${formatRatio(onBlack)}:1. Below the dashed line, colors are below ${need}:1 on black.`}>
            <svg class={styles.legend} viewBox="0 0 12 4" aria-hidden="true">
              <line class={styles.legendBlack} x1="0" y1="2" x2="12" y2="2" />
            </svg>
            <span>
              Black <strong class={onBlack >= need ? undefined : styles.ratioFail}>{formatRatio(onBlack)}</strong>
              <span class="bcs-visually-hidden">:1{onBlack >= need ? '' : `, below ${need}:1`}</span>
            </span>
          </span>
        </span>
        <div role="group" aria-label="Contrast lines level" class={styles.mode}>
          <SegmentedControl options={LEVEL_OPTIONS} value={level} onValueChange={(v: string) => dispatch({ type: 'SET_UI', patch: { pickerLevel: v as PickerLevel } })} />
        </div>
      </div>

      {sampling ? (
        <ImageSampler
          bytes={sampling}
          onPick={(c) => {
            applyRgb(c)
            endSampling()
          }}
          onCancel={endSampling}
        />
      ) : (
      <div
        ref={areaRef}
        class={cx(styles.area, mode === 'oklch' && styles.areaOklch)}
        style={mode === 'hsv' ? { backgroundColor: rgbToHex(hsvToRgb({ h: hsv.h, s: 1, v: 1 })) } : undefined}
        onPointerDown={onAreaDown}
        onPointerMove={onAreaMove}
        onPointerUp={onAreaUp}
      >
        {mode === 'hsv' ? <div class={styles.hsvShade} /> : <canvas ref={planeRef} class={styles.plane} width={PLANE_RES} height={PLANE_RES} />}
        <svg class={styles.lines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline class={styles.haloWhite} points={polylinePoints(lines.onWhite)} />
          <polyline class={styles.lineWhite} points={polylinePoints(lines.onWhite)} />
          <polyline class={styles.haloBlack} points={polylinePoints(lines.onBlack)} />
          <polyline class={styles.lineBlack} points={polylinePoints(lines.onBlack)} />
        </svg>
        <div
          ref={thumbRef}
          class={styles.thumb}
          style={{ left: `${tx * 100}%`, top: `${ty * 100}%`, background: rgbToHex(current) }}
          tabIndex={0}
          role="slider"
          aria-label={areaLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(tx * 100)}
          aria-valuetext={areaText}
          title={`${areaText} · arrow keys move, Shift for bigger steps`}
          onKeyDown={onAreaKey}
        />
      </div>
      )}

      <div class={styles.row}>
        <IconButton onClick={fromSelection} aria-label="Pick from the selection in Figma (a solid fill or an image)" title="Pick from the selection in Figma (a solid fill or an image)">
          <IconEyedropperSmall24 />
        </IconButton>
        {Dropper ? (
          <IconButton onClick={() => void pick()} aria-label="Pick a color from the screen" title="Pick a color from the screen">
            <IconEyedropper24 />
          </IconButton>
        ) : null}
        <div
          class={cx(styles.hue, mode === 'hsv' && styles.hueHsv)}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
            hueFromPointer(e)
            e.preventDefault()
            ;(e.currentTarget.querySelector('[role="slider"]') as HTMLElement | null)?.focus()
          }}
          onPointerMove={(e) => {
            if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) hueFromPointer(e)
          }}
          onPointerUp={(e) => {
            if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
              hueFromPointer(e, true)
              ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
            }
          }}
        >
          {mode === 'oklch' ? <canvas ref={hueCanvasRef} class={styles.hueCanvas} width={180} height={1} /> : null}
          <div
            class={styles.hueThumb}
            style={{ left: `${(hue / 360) * 100}%` }}
            tabIndex={0}
            role="slider"
            aria-label={mode === 'hsv' ? 'Hue' : 'OKLCH hue'}
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hue)}
            aria-valuetext={`${Math.round(hue)}°`}
            title={`Hue ${Math.round(hue)}°`}
            onKeyDown={onHueKey}
          />
        </div>
      </div>

      {pickNote ? (
        <p class={styles.pickNote} role="alert">
          {pickNote}
        </p>
      ) : null}

      {swatchConfig ? (
        <div class={styles.swatchBlock} role="group" aria-label="Steps from your scales">
          <select
            class={styles.format}
            aria-label="Scale to pick a step from"
            value={swatchConfig.id}
            onChange={(e) => setSwatchScale((e.currentTarget as HTMLSelectElement).value)}
          >
            {scales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div class={styles.swatches}>
            {swatches.map((st) => (
              <button
                key={st.name}
                type="button"
                class={styles.swatchButton}
                style={{ background: st.hex }}
                aria-label={`${swatchConfig.name}/${st.name}, ${bareHex(st.hex)}`}
                title={`${swatchConfig.name}/${st.name} · ${bareHex(st.hex)}`}
                onClick={() => applyRgb(st.rgb)}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div class={styles.row}>
        <select
          class={styles.format}
          aria-label="Color format"
          value={format}
          onChange={(e) => onFormatChange((e.currentTarget as HTMLSelectElement).value as InputFormat)}
        >
          <option value="hex">HEX</option>
          <option value="hsl">HSL</option>
          <option value="oklch">OKLCH</option>
        </select>
        {fields}
      </div>
    </div>
  )
}
