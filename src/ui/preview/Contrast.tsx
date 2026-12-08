import { Checkbox, SegmentedControl } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'

import { apcaContrast, contrastRatio, formatRatio, parseColor, rgbToHex, type RGB, type ScaleStep, type WcagLevel } from '../../engine/colorEngine'
import { contrastGrid, contrastSummary, customBgRows, customSummaryText, formatLc, summaryText, type CustomRow } from '../../lib/contrast'
import { colorInputText } from '../../lib/format'
import type { InputFormat } from '../../types/state'
import { ColorField } from '../components/ColorField'
import { LevelBadge } from '../components/RatioBadge'
import { PinIcon } from '../components/RampStrip'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import { cx } from '../util'
import styles from './contrast.css'

const WHITE: RGB = { r: 1, g: 1, b: 1 }
const BLACK: RGB = { r: 0, g: 0, b: 0 }

const MODE_OPTIONS = [
  { value: 'bw', children: 'White & black' },
  { value: 'custom', children: 'Custom bg' },
]

function InkRow({ label, ratio, level, lc }: { label: string; ratio: number; level: WcagLevel; lc: number | null }) {
  return (
    <div class={styles.inkRow}>
      <span class={styles.inkLabel}>{label}</span>
      <span class={styles.inkValue}>
        {formatRatio(ratio)} <LevelBadge level={level} />
      </span>
      {lc !== null ? <span class={styles.lc}>{formatLc(lc)}</span> : null}
    </div>
  )
}

function StepCard({ step, apca }: { step: ScaleStep; apca: boolean }) {
  const darkInk = step.onBlack >= step.onWhite
  return (
    <li class={styles.card}>
      <div class={styles.swatch} style={{ background: step.hex }}>
        <span class={cx(styles.aa, styles.inkLight)} aria-hidden="true">
          Aa
        </span>
        <span class={cx(styles.aa, styles.inkDark)} aria-hidden="true">
          Aa
        </span>
        <span class={cx(styles.stepName, darkInk ? styles.inkDark : styles.inkLight)}>
          {step.pinned ? (
            <span class={styles.pin} title="Source color is pinned here">
              <PinIcon />
              <span class="bcs-visually-hidden">pinned, </span>
            </span>
          ) : null}
          {step.name}
        </span>
      </div>
      <div class={styles.rows}>
        <InkRow label="White" ratio={step.onWhite} level={step.levelOnWhite} lc={apca ? apcaContrast(WHITE, step.rgb) : null} />
        <InkRow label="Black" ratio={step.onBlack} level={step.levelOnBlack} lc={apca ? apcaContrast(BLACK, step.rgb) : null} />
      </div>
    </li>
  )
}

function CustomCard({ step, row, bg, apca }: { step: ScaleStep; row: CustomRow; bg: RGB; apca: boolean }) {
  const bgHex = rgbToHex(bg)
  const lightBg = contrastRatio(bg, BLACK) >= contrastRatio(bg, WHITE)
  return (
    <li class={styles.card}>
      <div class={styles.swatch} style={{ background: bgHex }}>
        <span class={styles.aa} style={{ color: step.hex }} aria-hidden="true">
          Aa
        </span>
        <span class={styles.chip} style={{ background: step.hex }} aria-hidden="true" />
        <span class={cx(styles.stepName, lightBg ? styles.inkDark : styles.inkLight)}>
          {step.pinned ? (
            <span class={styles.pin} title="Source color is pinned here">
              <PinIcon />
              <span class="bcs-visually-hidden">pinned, </span>
            </span>
          ) : null}
          {step.name}
        </span>
      </div>
      <div class={styles.rows}>
        <InkRow label="On bg" ratio={row.ratio} level={row.level} lc={apca ? row.lc : null} />
      </div>
    </li>
  )
}

const LEVEL_CLASS: Record<WcagLevel, string> = { AAA: styles.cellAaa, AA: styles.cellAa, 'AA Large': styles.cellLarge, Fail: styles.cellFail }

/** n × n grid of text step (rows) on background step (columns). Hover or arrow keys show the ratio. */
function ContrastGrid({ steps }: { steps: ScaleStep[] }) {
  const grid = useMemo(() => contrastGrid(steps), [steps])
  const [active, setActive] = useState<{ r: number; c: number } | null>(null)
  const [focused, setFocused] = useState(false)
  const n = steps.length
  const describe = (r: number, c: number): string => {
    const cell = grid[r]?.[c]
    if (!cell) return ''
    return `${steps[r].name} on ${steps[c].name} · ${formatRatio(cell.ratio)}:1 ${cell.level}`
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    const moves: Record<string, (p: { r: number; c: number }) => { r: number; c: number }> = {
      ArrowUp: (p) => ({ r: p.r - 1, c: p.c }),
      ArrowDown: (p) => ({ r: p.r + 1, c: p.c }),
      ArrowLeft: (p) => ({ r: p.r, c: p.c - 1 }),
      ArrowRight: (p) => ({ r: p.r, c: p.c + 1 }),
      Home: (p) => ({ r: p.r, c: 0 }),
      End: (p) => ({ r: p.r, c: n - 1 }),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    setActive((prev) => {
      const next = move(prev ?? { r: 0, c: 0 })
      return { r: Math.max(0, Math.min(n - 1, next.r)), c: Math.max(0, Math.min(n - 1, next.c)) }
    })
  }
  const text = active ? describe(active.r, active.c) : ''
  return (
    <div class={styles.gridCard}>
      <div class={styles.gridWrap}>
        <table
          class={styles.grid}
          tabIndex={0}
          aria-label="Contrast grid. Rows are text steps, columns are background steps. Use the arrow keys to read each ratio."
          onKeyDown={onKeyDown}
          onFocus={() => {
            setFocused(true)
            if (!active) setActive({ r: 0, c: 0 })
          }}
          onBlur={() => {
            setFocused(false)
            setActive(null)
          }}
          onMouseLeave={() => {
            if (!focused) setActive(null)
          }}
        >
          <thead class="bcs-visually-hidden">
            <tr>
              <th scope="col">Text step</th>
              {steps.map((s) => (
                <th key={s.index} scope="col">
                  on {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                <th scope="row" class="bcs-visually-hidden">
                  {steps[r].name}
                </th>
                {row.map((cell, c) => (
                  <td
                    key={c}
                    class={cx(styles.cell, LEVEL_CLASS[cell.level], active?.r === r && active.c === c && styles.cellActive)}
                    onMouseEnter={() => setActive({ r, c })}
                  >
                    <span class="bcs-visually-hidden">
                      {formatRatio(cell.ratio)} {cell.level}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {active ? (
          <div class={styles.tooltip} role="status" aria-live="polite">
            {text}
          </div>
        ) : null}
      </div>
      <div class={styles.gridInfo}>
        <h3 class={styles.gridTitle}>Contrast grid · inside the scale</h3>
        <p class={styles.muted}>Text step (rows) on background step (columns). Hover a cell, or focus the grid and use the arrow keys, for the ratio.</p>
        <ul class={styles.legend}>
          {(['AAA', 'AA', 'AA Large', 'Fail'] as const).map((l) => (
            <li key={l}>
              <span class={cx(styles.legendKey, LEVEL_CLASS[l])} aria-hidden="true" />
              {l}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** R5 preview: WCAG 2.2 ratios of every step with white and black (or a custom background), and the n × n grid. */
export function ContrastPreview() {
  const { state, dispatch } = useStore()
  const { config, result, name } = useScaleModel()
  const mode = state.local.contrastMode
  const apca = state.doc.ui.apca
  const format: InputFormat = config ? config.inputFormat : 'hex'
  const [bgText, setBgText] = useState(() => {
    const rgb = parseColor(state.local.customBg)
    return rgb ? colorInputText(rgb, rgbToHex(rgb), format) : state.local.customBg
  })
  const bgRgb = parseColor(state.local.customBg) ?? WHITE
  const bgValid = parseColor(bgText) !== null
  const rows = useMemo(() => customBgRows(result.steps, bgRgb), [result.steps, state.local.customBg])

  const setBg = (text: string): void => {
    setBgText(text)
    const rgb = parseColor(text)
    if (rgb) dispatch({ type: 'LOCAL', patch: { customBg: rgbToHex(rgb) } })
  }
  const setFormat = (f: InputFormat): void => {
    if (config) dispatch({ type: 'UPDATE_SCALE', id: config.id, update: (s) => ({ ...s, inputFormat: f }) })
    setBgText(colorInputText(bgRgb, rgbToHex(bgRgb), f))
  }

  const summary = mode === 'bw' ? summaryText(contrastSummary(result.steps)) : customSummaryText(rows, rgbToHex(bgRgb))

  return (
    <div class={styles.stack}>
      <div class={styles.header}>
        <div>
          <h2 class={styles.title}>{name} · WCAG 2.2</h2>
          <p class={styles.muted}>{summary}</p>
        </div>
        <div class={styles.controls}>
          <div role="group" aria-label="Measure against">
            <SegmentedControl
              options={MODE_OPTIONS}
              value={mode}
              onValueChange={(v: string) => dispatch({ type: 'LOCAL', patch: { contrastMode: v === 'custom' ? 'custom' : 'bw' } })}
            />
          </div>
        </div>
      </div>
      <div class={styles.options}>
        {mode === 'custom' ? (
          <div class={styles.bgField}>
            <label class={styles.muted} for="custom-bg">
              Background
            </label>
            <ColorField
              id="custom-bg"
              label="Custom background"
              text={bgText}
              onTextInput={setBg}
              rgb={bgRgb}
              format={format}
              onFormatChange={setFormat}
              onPick={(rgb) => setBg(colorInputText(rgb, rgbToHex(rgb), format))}
              invalid={!bgValid}
              describedBy={bgValid ? undefined : 'custom-bg-error'}
            />
            {bgValid ? null : (
              <span id="custom-bg-error" class={styles.error} role="alert">
                Use HEX, HSL or OKLCH
              </span>
            )}
          </div>
        ) : null}
        <Checkbox value={apca} onValueChange={(v: boolean) => dispatch({ type: 'SET_UI', patch: { apca: v } })}>
          APCA Lc (info only, not WCAG)
        </Checkbox>
      </div>
      <ul class={styles.cards} aria-label={`${name} steps`}>
        {mode === 'bw'
          ? result.steps.map((s) => <StepCard key={s.index} step={s} apca={apca} />)
          : result.steps.map((s) => <CustomCard key={s.index} step={s} row={rows[s.index]} bg={bgRgb} apca={apca} />)}
      </ul>
      <ContrastGrid steps={result.steps} />
    </div>
  )
}
