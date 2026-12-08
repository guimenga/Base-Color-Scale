import { IconChevronDown16, IconChevronRight16 } from '@create-figma-plugin/ui'
import { ComponentChildren, h } from 'preact'

import { cx } from '../util'
import styles from './Section.css'

interface SectionProps {
  id: string
  title: string
  summary?: string
  open: boolean
  disabled?: boolean
  onToggle: () => void
  children?: ComponentChildren
}

/** Collapsible panel section with a 40px header (title left, summary + chevron right). */
export function Section({ id, title, summary, open, disabled, onToggle, children }: SectionProps) {
  const bodyId = `section-${id}`
  return (
    <section class={styles.section} aria-labelledby={`${bodyId}-title`}>
      <h2 class={styles.heading}>
        <button
          type="button"
          class={cx(styles.header, disabled && styles.disabled)}
          aria-expanded={open}
          aria-controls={bodyId}
          disabled={disabled}
          onClick={onToggle}
        >
          <span id={`${bodyId}-title`} class={styles.title}>
            {title}
          </span>
          {!open && summary ? <span class={styles.summary}>{summary}</span> : null}
          <span class={styles.chevron} aria-hidden="true">
            {open ? <IconChevronDown16 /> : <IconChevronRight16 />}
          </span>
        </button>
      </h2>
      {open && !disabled ? (
        <div id={bodyId} class={styles.body}>
          {children}
        </div>
      ) : null}
    </section>
  )
}
