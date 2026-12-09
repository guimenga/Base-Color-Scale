import { h } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import { stepMultiplier } from '../../lib/keys'
import { cx, rafThrottle } from '../util'
import styles from './CurveGraph.css'

export interface CurvePoint {
  name: string
  /** Value drawn on the graph. */
  value: number
  /** Value the slider edits (differs from `value` for the chroma peak handle). */
  sliderValue: number
  readonly: boolean
  /** Pinned or peak point: drawn filled. */
  emphasized: boolean
}

export interface CurveGraphProps {
  title: string
  /** Short channel letter for tooltips: "L", "C", "H". */
  short: string
  points: CurvePoint[]
  domain: [number, number]
  /** Dashed series (requested chroma). */
  requested?: number[]
  /** Shaded area from the bottom (sRGB limit). */
  limit?: number[]
  selected: number | null
  size: 'compact' | 'large'
  /** Arrow-key increment; Shift multiplies by 10. */
  step: number
  format: (v: number) => string
  onChange: (index: number, value: number) => void
  onReset: (index: number) => void
  onSelect: (index: number) => void
}

const PAD_X = 8
const PAD_Y = 6
const AXIS_H = 20

export function CurveGraph(props: CurveGraphProps) {
  const { points, size, selected } = props
  const n = points.length
  const plotH = size === 'compact' ? 46 : 74
  const height = plotH + (size === 'large' ? AXIS_H : 0)

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const pointRefs = useRef<(SVGGElement | null)[]>([])
  const [width, setWidth] = useState(size === 'compact' ? 268 : 464)
  const [focusIndex, setFocusIndex] = useState<number>(selected ?? 0)
  const [hasFocus, setHasFocus] = useState(false)
  const [dragDomain, setDragDomain] = useState<[number, number] | null>(null)
  const drag = useRef<{ index: number; pointerId: number; moved: boolean; startY: number } | null>(null)

  const domain = dragDomain ?? props.domain
  const [d0, d1] = domain

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = (): void => setWidth(Math.max(120, el.clientWidth))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (selected !== null && selected < n) setFocusIndex(selected)
    else if (focusIndex >= n) setFocusIndex(0)
  }, [selected, n])

  const x = (i: number): number => PAD_X + (n <= 1 ? 0 : (i * (width - 2 * PAD_X)) / (n - 1))
  const clampV = (v: number): number => Math.min(d1, Math.max(d0, v))
  const y = (v: number): number => PAD_Y + (1 - (clampV(v) - d0) / (d1 - d0 || 1)) * (plotH - 2 * PAD_Y)
  const valueAt = (clientY: number, dom: [number, number]): number => {
    const svg = svgRef.current
    if (!svg) return dom[0]
    const rect = svg.getBoundingClientRect()
    const py = clientY - rect.top
    const t = 1 - (py - PAD_Y) / (plotH - 2 * PAD_Y)
    return Math.min(dom[1], Math.max(dom[0], dom[0] + t * (dom[1] - dom[0])))
  }

  const onChangeRef = useRef(props.onChange)
  onChangeRef.current = props.onChange
  const throttled = useMemo(() => rafThrottle((i: number, v: number) => onChangeRef.current(i, v)), [])
  useEffect(() => () => throttled.cancel(), [throttled])

  const focusPoint = (i: number): void => {
    setFocusIndex(i)
    pointRefs.current[i]?.focus()
  }

  const onPointerDown = (i: number, e: PointerEvent): void => {
    if (e.button !== 0) return
    e.preventDefault()
    focusPoint(i)
    svgRef.current?.setPointerCapture(e.pointerId)
    drag.current = { index: i, pointerId: e.pointerId, moved: false, startY: e.clientY }
    setDragDomain(props.domain)
  }

  const onPointerMove = (e: PointerEvent): void => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.moved && Math.abs(e.clientY - d.startY) < 2) return
    d.moved = true
    if (points[d.index]?.readonly) return
    throttled.call(d.index, valueAt(e.clientY, dragDomain ?? props.domain))
  }

  const endDrag = (e: PointerEvent): void => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    throttled.flush()
    svgRef.current?.releasePointerCapture(e.pointerId)
    drag.current = null
    setDragDomain(null)
    if (!d.moved) props.onSelect(d.index)
  }

  const onKeyDown = (i: number, e: KeyboardEvent): void => {
    const p = points[i]
    const mult = stepMultiplier(e)
    switch (e.key) {
      case 'ArrowLeft':
        if (i > 0) focusPoint(i - 1)
        break
      case 'ArrowRight':
        if (i < n - 1) focusPoint(i + 1)
        break
      case 'Home':
        focusPoint(0)
        break
      case 'End':
        focusPoint(n - 1)
        break
      case 'ArrowUp':
      case 'PageUp':
        if (!p.readonly) props.onChange(i, p.sliderValue + props.step * (e.key === 'PageUp' ? 10 : mult))
        break
      case 'ArrowDown':
      case 'PageDown':
        if (!p.readonly) props.onChange(i, p.sliderValue - props.step * (e.key === 'PageDown' ? 10 : mult))
        break
      case 'Enter':
      case ' ':
        props.onSelect(i)
        break
      case 'Delete':
      case 'Backspace':
        props.onReset(i)
        break
      default:
        return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')
  const requested = props.requested?.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  const limitPath = props.limit
    ? `M${x(0)},${plotH - PAD_Y} ` + props.limit.map((v, i) => `L${x(i)},${y(v)}`).join(' ') + ` L${x(n - 1)},${plotH - PAD_Y} Z`
    : null
  const grid = [0.25, 0.5, 0.75].map((t) => PAD_Y + t * (plotH - 2 * PAD_Y))

  const tipIndex = size === 'large' ? (drag.current?.index ?? selected) : drag.current?.index ?? null
  const tip = tipIndex !== null && tipIndex < n ? points[tipIndex] : null
  const r = size === 'compact' ? 3.5 : 4

  return (
    <div ref={wrapRef} class={cx(styles.wrap, size === 'large' ? styles.large : styles.compact)}>
      <svg
        ref={svgRef}
        class={styles.svg}
        width={width}
        height={height}
        role="group"
        aria-label={`${props.title} curve. Use left and right arrows to move between steps, up and down to change the value.`}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <rect class={styles.plot} x={0} y={0} width={width} height={plotH} rx={4} />
        {grid.map((gy) => (
          <line key={gy} class={styles.grid} x1={PAD_X} x2={width - PAD_X} y1={gy} y2={gy} />
        ))}
        {limitPath ? <path class={styles.limit} d={limitPath} /> : null}
        {requested ? <polyline class={styles.requested} points={requested} /> : null}
        <polyline class={styles.line} points={line} />
        {points.map((p, i) => {
          const isSel = i === selected
          const filled = isSel || p.emphasized
          return (
            <g
              key={i}
              ref={(el) => {
                pointRefs.current[i] = el
              }}
              class={cx(styles.point, p.readonly && styles.readonly)}
              role="slider"
              tabIndex={i === focusIndex ? 0 : -1}
              aria-label={`${props.title}, step ${p.name}`}
              aria-valuemin={d0}
              aria-valuemax={d1}
              aria-valuenow={p.sliderValue}
              aria-valuetext={`${props.format(p.sliderValue)}${p.readonly ? ', pinned source color' : ''}`}
              aria-readonly={p.readonly}
              onPointerDown={(e) => onPointerDown(i, e)}
              onDblClick={() => props.onReset(i)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onFocus={() => {
                setFocusIndex(i)
                setHasFocus(true)
              }}
              onBlur={() => setHasFocus(false)}
            >
              <circle class={styles.hit} cx={x(i)} cy={y(p.value)} r={10} />
              {hasFocus && i === focusIndex ? <circle class={styles.focus} cx={x(i)} cy={y(p.value)} r={r + 3} /> : null}
              <circle class={cx(styles.dot, filled && styles.filled)} cx={x(i)} cy={y(p.value)} r={filled ? r + 0.5 : r} />
            </g>
          )
        })}
        {size === 'large'
          ? points.map((p, i) => (
              <text key={`t${i}`} class={cx(styles.axis, i === selected && styles.axisSelected)} x={x(i)} y={plotH + 14} text-anchor="middle">
                {p.name}
              </text>
            ))
          : null}
      </svg>
      {tip && tipIndex !== null ? (
        <div class={styles.tooltip} style={{ left: `${x(tipIndex)}px`, top: `${y(tip.value) - 30}px` }} aria-hidden="true">
          {tip.name} · {props.short} {props.format(tip.sliderValue)}
        </div>
      ) : null}
    </div>
  )
}
