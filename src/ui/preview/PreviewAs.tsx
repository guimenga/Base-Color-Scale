import { Button, Dropdown, IconButton, IconChevronDown16, IconClose16, IconEyeSmall24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { areaOf, inArea } from '../../lib/areas'
import { ALL_SLOTS, setSlot as saveSlot } from '../../lib/system'
import type { ScaleConfig, Slot } from '../../types/state'
import { MiniRamp } from '../components/MiniRamp'
import { useStore } from '../store'
import { generateCached, useSystem } from '../systemModel'
import { cx } from '../util'
import styles from './previewAs.css'

/**
 * v0.3 "Preview as…" in the UI tab (SPEC 14c): shows any scale in a slot of the
 * sample app. Temporary; "Use for {slot}" saves it (Library scales only).
 */
export function PreviewAs() {
  const { state, dispatch } = useStore()
  const sys = useSystem()
  const p = state.local.previewAs
  const [open, setOpen] = useState(false)
  const [slot, setSlotLocal] = useState<Slot>(p?.slot ?? 'brand')
  const pillRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  /** The radio moved to by arrow keys; focus follows it after the render. */
  const cursor = useRef<number | null>(null)

  const previewed = p ? (state.doc.scales.find((s) => s.id === p.scaleId) ?? null) : null
  const current = sys.slots[slot]
  const shown = p && p.slot === slot && previewed ? previewed : current

  const close = (restore: boolean): void => {
    setOpen(false)
    if (restore) pillRef.current?.focus()
  }

  useEffect(() => {
    if (cursor.current === null) return
    popRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[cursor.current]?.focus()
  })

  useEffect(() => {
    if (!open) return
    cursor.current = null
    popRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      // The Role dropdown's menu is rendered in a portal outside the plugin root: picking from it is not "outside".
      const inApp = document.getElementById('create-figma-plugin')?.contains(t) ?? true
      if (inApp && !popRef.current?.contains(t) && !pillRef.current?.contains(t)) close(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (sys.missing.length > 0) return null

  const choose = (scale: ScaleConfig, forSlot: Slot = slot): void => {
    const same = sys.slots[forSlot]?.id === scale.id
    dispatch({ type: 'LOCAL', patch: { previewAs: same ? null : { slot: forSlot, scaleId: scale.id } } })
  }
  const onSlot = (v: string): void => {
    const next = ALL_SLOTS.find((s) => s === v) ?? 'brand'
    setSlotLocal(next)
    // Keep the scale being previewed, now in the other slot.
    if (previewed) choose(previewed, next)
  }
  const apply = (): void => {
    if (!p || !previewed || areaOf(previewed) !== 'library') return
    dispatch({ type: 'UPDATE_DOC', update: (doc) => saveSlot(doc, p.slot, previewed.id) })
    dispatch({ type: 'LOCAL', patch: { previewAs: null } })
  }

  const groups: { label: string; scales: ScaleConfig[] }[] = [
    { label: 'Library', scales: inArea(state.doc, 'library') },
    { label: 'Playground', scales: inArea(state.doc, 'playground') },
  ].filter((g) => g.scales.length > 0)
  const all = groups.flatMap((g) => g.scales)

  const onRadioKey = (e: KeyboardEvent, i: number): void => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    // Repeated keys can arrive before the re-render, so count from the last key, not the focused radio.
    const from = cursor.current ?? i
    const to = (from + d + all.length) % all.length
    cursor.current = to
    choose(all[to])
  }

  const label = p && previewed ? `${previewed.name} as ${p.slot}` : 'Preview as…'
  const canApply = p !== null && previewed !== null && areaOf(previewed) === 'library'

  return (
    <span class={styles.wrap}>
      <button
        ref={pillRef}
        type="button"
        class={cx(styles.pill, p !== null && previewed !== null && styles.pillOn)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Show another scale in a role of this preview"
        onClick={() => setOpen(!open)}
      >
        <IconEyeSmall24 />
        <span>{label}</span>
        <IconChevronDown16 />
      </button>
      {open ? (
        <div
          ref={popRef}
          class={styles.popover}
          role="dialog"
          aria-labelledby="preview-as-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              close(true)
            }
          }}
        >
          <div class={styles.head}>
            <h2 id="preview-as-title" class={styles.title}>
              Preview as…
            </h2>
            <IconButton aria-label="Close" title="Close" onClick={() => close(true)}>
              <IconClose16 />
            </IconButton>
          </div>
          <div class={styles.field}>
            <span class={styles.label} id="preview-as-role">
              Role
            </span>
            <Dropdown
              aria-labelledby="preview-as-role"
              propagateEscapeKeyDown={false}
              options={ALL_SLOTS.map((s) => ({ value: s, text: `${s} · uses ${sys.slots[s]?.name ?? 'nothing yet'}` }))}
              value={slot}
              onValueChange={onSlot}
            />
          </div>
          <div role="radiogroup" aria-label={`Scale shown as ${slot}`} class={styles.options}>
            {groups.map((g) => (
              <div key={g.label} role="presentation">
                <p class={styles.group} aria-hidden="true">
                  {g.label}
                </p>
                {g.scales.map((s) => {
                  const on = shown?.id === s.id
                  const i = all.indexOf(s)
                  const tag = s.id === current?.id ? 'current' : areaOf(s) === 'playground' ? 'preview only' : ''
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      data-scale={s.id}
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      aria-label={`${s.name}${tag ? `, ${tag}` : ''}`}
                      class={cx(styles.option, on && styles.optionOn)}
                      onClick={() => {
                        cursor.current = null
                        choose(s)
                      }}
                      onKeyDown={(e) => onRadioKey(e, i)}
                    >
                      <MiniRamp steps={generateCached(s).steps} />
                      <span class={styles.name}>{s.name}</span>
                      {tag ? <span class={styles.tag}>{tag}</span> : null}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <p class={styles.note}>
            {previewed && areaOf(previewed) === 'playground'
              ? 'Temporary: only this preview changes. Move the scale to Library to use it for a role.'
              : 'Temporary: only this preview changes. Ratios are recomputed with auto-pick.'}
          </p>
          <div class={styles.buttons}>
            <Button secondary disabled={p === null} onClick={() => dispatch({ type: 'LOCAL', patch: { previewAs: null } })}>
              Reset
            </Button>
            <Button disabled={!canApply} onClick={apply}>
              Use for {p?.slot ?? slot}
            </Button>
          </div>
        </div>
      ) : null}
    </span>
  )
}
