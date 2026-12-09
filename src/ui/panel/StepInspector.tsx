import { Button, IconButton, IconChevronDown16, IconCopySmall24, Textbox, Toggle } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { contrastRatio, formatRatio, rgbToOklch, wcagTextLevel, type RGB, type ScaleStep } from '../../engine/colorEngine'
import { formatHsl, formatOklch } from '../../lib/format'
import { arrowStep, type NumberRange } from '../../lib/keys'
import { clampChroma, clampLightness, hasOverride, resetStep, setLocked, setOverride, wrapHue } from '../../lib/scaleEdits'
import type { InputFormat, ScaleConfig } from '../../types/state'
import { ColorPicker } from '../components/ColorPicker'
import { Badge, LevelBadge } from '../components/RatioBadge'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import { copyText } from '../util'
import sectionStyles from '../components/Section.css'
import styles from './panel.css'

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div class={styles.kv}>
      <span class={styles.label}>{label}</span>
      <span class={styles.kvValue}>
        <span>{value}</span>
        <IconButton aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={() => copyText(value)}>
          <IconCopySmall24 />
        </IconButton>
      </span>
    </div>
  )
}

/** ↑/↓ steps for the overrides: L and C by 0.01, H by 1° (Shift 10×, ⌘/Ctrl 0.1×). */
const OVERRIDE_ARROWS: Record<'l' | 'c' | 'h', { step: number; range: NumberRange }> = {
  l: { step: 0.01, range: { min: 0, max: 1, decimals: 3 } },
  c: { step: 0.01, range: { min: 0, max: 0.4, decimals: 3 } },
  h: { step: 1, range: { min: 0, max: 360, decimals: 1, wrap: true } },
}

function OverrideInput({ id, label, value, digits, channel, onCommit }: { id: string; label: string; value: number; digits: number; channel: 'l' | 'c' | 'h'; onCommit: (v: number) => void }) {
  const shown = value.toFixed(digits)
  const [text, setText] = useState(shown)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setText(shown)
  }, [shown, editing])
  // Commit on Enter or blur, so partial input like "0." never moves the color.
  const commit = (): void => {
    const v = Number(text)
    if (text.trim() !== '' && Number.isFinite(v) && text !== shown) onCommit(v)
  }
  return (
    <div class={styles.input} title={`${label} (press Enter to apply)`}>
      <Textbox
        id={id}
        aria-label={`${label} override`}
        icon={label.charAt(0)}
        value={text}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          commit()
          setEditing(false)
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter') {
            commit()
            return
          }
          const a = OVERRIDE_ARROWS[channel]
          const next = arrowStep(e, text, a.step, a.range)
          if (next === null) return
          e.preventDefault()
          setText(next.toFixed(digits))
          onCommit(next)
        }}
        onValueInput={setText}
      />
    </div>
  )
}

/** The step swatch; clicking it opens the color picker, which writes an L/C/H override. */
function StepSwatch({ step, format, onFormatChange, onPick }: { step: ScaleStep; format: InputFormat; onFormatChange: (f: InputFormat) => void; onPick: (rgb: RGB) => void }) {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <div>
      <button
        ref={ref}
        type="button"
        class={styles.bigSwatch}
        style={{ background: step.hex }}
        aria-label={`Step ${step.name} ${step.hex}: open color picker`}
        title="Open color picker (sets an override)"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && ref.current ? (
        <ColorPicker
          rgb={step.rgb}
          format={format}
          onFormatChange={onFormatChange}
          mode={state.doc.ui.pickerMode}
          onModeChange={(m) => dispatch({ type: 'SET_UI', patch: { pickerMode: m } })}
          onChange={onPick}
          onClose={(returnFocus) => {
            setOpen(false)
            if (returnFocus) ref.current?.focus()
          }}
          anchor={ref.current}
          label={`Step ${step.name}`}
        />
      ) : null}
    </div>
  )
}

function bestText(step: ScaleStep, steps: ScaleStep[]): { step: ScaleStep; ratio: number } {
  let best = steps[0]
  let ratio = 0
  for (const s of steps) {
    if (s.index === step.index) continue
    const r = contrastRatio(step.rgb, s.rgb)
    if (r > ratio) {
      ratio = r
      best = s
    }
  }
  return { step: best, ratio }
}

export function StepInspector() {
  const { state, dispatch } = useStore()
  const { config, result, name } = useScaleModel()
  const index = state.local.selectedStep
  if (!config || index === null) return null
  const step = result.steps[index]
  if (!step) return null

  const update = (fn: (s: ScaleConfig) => ScaleConfig): void => dispatch({ type: 'UPDATE_SCALE', id: config.id, update: fn })
  const edited = hasOverride(config.params, index)
  const locked = config.lockedSteps.includes(index)
  const best = bestText(step, result.steps)

  return (
    <section class={sectionStyles.section} aria-labelledby="inspector-title">
      <h2 class={sectionStyles.heading}>
        <button type="button" class={sectionStyles.header} aria-expanded="true" onClick={() => dispatch({ type: 'SELECT_STEP', index: null })} title="Close (Esc)">
          <span class={sectionStyles.title}>Selected step</span>
          <span class={sectionStyles.summary}>{step.name}</span>
          <span class={sectionStyles.chevron} aria-hidden="true">
            <IconChevronDown16 />
          </span>
        </button>
      </h2>
      <div class={sectionStyles.body}>
        <div class={styles.stepTitle}>
          <span id="inspector-title">Step {step.name}</span>
          <span>
            {step.pinned ? <Badge tone="info">Source</Badge> : null} {edited ? <Badge tone="neutral">Edited</Badge> : null}
          </span>
        </div>
        <StepSwatch
          step={step}
          format={config.inputFormat}
          onFormatChange={(f) => update((s) => ({ ...s, inputFormat: f }))}
          onPick={(rgb) => {
            const o = rgbToOklch(rgb)
            const l = clampLightness(result, index, o.l)
            update((s) => setOverride(s, index, { l, c: clampChroma(l, o.h, o.c), h: wrapHue(o.h) }))
          }}
        />
        <div>
          <CopyRow label="HEX" value={step.hex} />
          <CopyRow label="OKLCH" value={formatOklch(step.oklch)} />
          <CopyRow label="HSL" value={formatHsl(step.rgb)} />
        </div>

        <div class={styles.field}>
          <span class={styles.label} id="override-label">
            Override
          </span>
          <div class={styles.grid3} role="group" aria-labelledby="override-label">
            <OverrideInput
              id="ov-l"
              channel="l"
              label="Lightness"
              value={step.oklch.l}
              digits={3}
              onCommit={(v) => update((s) => setOverride(s, index, { l: clampLightness(result, index, v) }))}
            />
            <OverrideInput
              id="ov-c"
              channel="c"
              label="Chroma"
              value={step.oklch.c}
              digits={3}
              onCommit={(v) => update((s) => setOverride(s, index, { c: clampChroma(step.oklch.l, step.oklch.h, v) }))}
            />
            <OverrideInput id="ov-h" channel="h" label="Hue" value={step.oklch.h} digits={1} onCommit={(v) => update((s) => setOverride(s, index, { h: wrapHue(v) }))} />
          </div>
          {step.gamutMapped ? <p class={styles.note}>Chroma reduced to fit sRGB (max {step.maxChroma.toFixed(3)}).</p> : null}
        </div>

        <Toggle value={locked} onValueChange={(v: boolean) => update((s) => setLocked(s, index, v))}>
          Lock this step when curves change
        </Toggle>

        <div>
          <div class={styles.kv}>
            <span class={styles.label}>On white</span>
            <span class={styles.kvValue}>
              {formatRatio(step.onWhite)} <LevelBadge level={step.levelOnWhite} />
            </span>
          </div>
          <div class={styles.kv}>
            <span class={styles.label}>On black</span>
            <span class={styles.kvValue}>
              {formatRatio(step.onBlack)} <LevelBadge level={step.levelOnBlack} />
            </span>
          </div>
          <div class={styles.kv}>
            <span class={styles.label}>Best text in {name}</span>
            <span class={styles.kvValue}>
              {best.step.name} · {formatRatio(best.ratio)} <LevelBadge level={wcagTextLevel(best.ratio)} />
            </span>
          </div>
        </div>

        <div class={styles.grid2}>
          <Button secondary fullWidth disabled={!edited && !locked} onClick={() => update((s) => resetStep(s, index))}>
            Reset step
          </Button>
          <Button secondary fullWidth onClick={() => copyText(step.hex)}>
            Copy HEX
          </Button>
        </div>
      </div>
    </section>
  )
}
