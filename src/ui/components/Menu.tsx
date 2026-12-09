import { h } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import { cx } from '../util'
import styles from './Menu.css'

export interface MenuItem {
  label: string
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
  /** Draws a separator above the item. */
  separator?: boolean
}

interface MenuProps {
  label: string
  items: MenuItem[]
  /** Viewport point for the top-left corner (it moves to stay on screen). */
  at: { x: number; y: number }
  /** Closes the menu; `restoreFocus` is false when an item takes the focus elsewhere. */
  onClose: (restoreFocus: boolean) => void
}

/** A small context menu: ↑/↓, Home/End, Enter/Space, Esc; closes on outside click or Tab. */
export function Menu({ label, items, at, onClose }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ x: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) })
    el.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not([disabled])')[0]?.focus()
  }, [at.x, at.y])

  useEffect(() => {
    const down = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose(false)
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [onClose])

  const move = (from: number, dir: 1 | -1 | 'first' | 'last'): void => {
    const buttons = ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]')
    if (!buttons || enabled.length === 0) return
    let k: number
    if (dir === 'first') k = 0
    else if (dir === 'last') k = enabled.length - 1
    else k = (enabled.indexOf(from) + dir + enabled.length) % enabled.length
    buttons[enabled[k]]?.focus()
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      class={styles.menu}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      onKeyDown={(e) => {
        const i = Number((e.target as HTMLElement).dataset.index ?? -1)
        if (e.key === 'ArrowDown') move(i, 1)
        else if (e.key === 'ArrowUp') move(i, -1)
        else if (e.key === 'Home') move(i, 'first')
        else if (e.key === 'End') move(i, 'last')
        else if (e.key === 'Escape') onClose(true)
        else if (e.key === 'Tab') onClose(true)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {items.map((it, i) => (
        <div key={it.label}>
          {it.separator ? <div class={styles.separator} role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-index={i}
            class={cx(styles.item, it.danger && styles.danger)}
            disabled={it.disabled}
            onClick={() => {
              onClose(false)
              it.onSelect()
            }}
          >
            {it.label}
          </button>
        </div>
      ))}
    </div>
  )
}
