import { h } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ResolvedRole } from '../../engine/colorEngine'
import { useStore } from '../store'
import { useSampleSystem } from '../systemModel'
import { cx } from '../util'
import styles from './sampleApp.css'

type Mode = 'light' | 'dark'

/** CSS custom properties for every role color in one mode (user colors, set inline). */
function roleVars(roles: ResolvedRole[], mode: Mode, bars: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of roles) {
    const m = r[mode]
    out[`--${r.spec.name}`] = m.surface.hex
    out[`--${r.spec.name}-fg`] = m.ink.hex
  }
  bars.forEach((hex, i) => {
    out[`--bar-${i}`] = hex
  })
  return out
}

/** Marks an element as using roles, for the "where is it used" highlight. */
const uses = (...roles: string[]): { 'data-uses': string } => ({ 'data-uses': roles.join(' ') })

function Chip({ role, children }: { role: string; children: string }) {
  return (
    <span class={styles.chip} style={{ background: `var(--${role})`, color: `var(--${role}-fg)` }} {...uses(role)}>
      {children}
    </span>
  )
}

function Avatar({ initials }: { initials: string }) {
  return (
    <span class={styles.avatar} {...uses('brand-subtle')}>
      {initials}
    </span>
  )
}

/** R7: a small app drawn only with role colors. With a role selected (R8), its uses get a dashed outline. */
export function SampleApp() {
  const { state } = useStore()
  const sys = useSampleSystem()
  const mode: Mode = state.doc.ui.previewMode
  const role = state.local.selectedRole
  const ref = useRef<HTMLDivElement>(null)
  const [places, setPlaces] = useState(0)

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-uses]'))
    let n = 0
    for (const el of els) {
      const on = role !== null && (el.dataset.uses ?? '').split(' ').includes(role)
      el.classList.toggle(styles.highlight, on)
      if (on) n++
    }
    setPlaces(n)
  })

  if (sys.missing.length > 0) {
    return (
      <div class={styles.missing}>
        <p class={styles.missingTitle}>The UI preview needs the system scales</p>
        <p>Missing: {sys.missing.join(', ')}. Add or pick them in the System view (bottom of the rail).</p>
      </div>
    )
  }

  const brand = sys.slots.brand ? sys.steps[`scale:${sys.slots.brand.id}`] ?? [] : []
  // Chart bars from brand steps (300–700 on 11 steps, remapped for other counts).
  const pick = [3, 5, 4, 7, 6, 2, 5, 6].map((i) => brand[Math.round((i * (brand.length - 1)) / 10)]?.hex ?? '')
  const vars = roleVars(sys.roles, mode, pick)
  const heights = [40, 62, 52, 80, 70, 96, 64, 88]
  const custom = sys.roles.filter((r) => r.spec.group === 'custom')
  const hasInfo = sys.roles.some((r) => r.spec.name === 'info')

  return (
    <div class={styles.wrap}>
      {role ? (
        <p class={styles.banner} role="status">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.2" />
            <circle cx="8" cy="8" r="2" fill="currentColor" />
          </svg>
          Showing where {role} is used · {places} {places === 1 ? 'place' : 'places'}
        </p>
      ) : null}
      <div ref={ref} class={cx(styles.app, mode === 'dark' && styles.dark)} style={vars} {...uses('background')} aria-label={`Sample app in ${mode} mode`} role="img">
        <nav class={styles.nav} {...uses('border')}>
          <span class={styles.logo} {...uses('brand')} />
          <span class={styles.brandName}>Acme</span>
          <span class={cx(styles.tab, styles.tabOn)} {...uses('brand')}>
            Overview
          </span>
          <span class={styles.tab} {...uses('muted')}>
            Projects
          </span>
          <span class={styles.tab} {...uses('muted')}>
            Team
          </span>
          <span class={styles.search} {...uses('input', 'muted')}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" />
              <path d="M7.7 7.7 11 11" stroke="currentColor" />
            </svg>
            Search
          </span>
          <span class={styles.bell}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 10V6.5a4 4 0 0 1 8 0V10l1 1.2H2Z M5.5 12.2a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" />
            </svg>
            <span class={styles.dot} {...uses('critical')} />
          </span>
          <Avatar initials="JD" />
        </nav>

        <div class={styles.page}>
          <header class={styles.pageHead}>
            <div>
              <p class={styles.title}>Overview</p>
              <p class={styles.sub} {...uses('muted')}>
                Last 30 days · updated 2 min ago
              </p>
            </div>
            <span class={styles.btnMuted} {...uses('muted')}>
              Export
            </span>
            <span class={styles.btnBrand} {...uses('brand')}>
              New project
            </span>
          </header>

          <div class={styles.stats}>
            {[
              { label: 'Revenue', value: '€12.4k', chip: 'success', delta: '+12%' },
              { label: 'Active users', value: '1,204', chip: 'warning', delta: '0.0%' },
              { label: 'Churn', value: '2.1%', chip: 'critical', delta: '+0.4%' },
            ].map((s) => (
              <div key={s.label} class={styles.card} {...uses('card', 'border')}>
                <p class={styles.cardLabel} {...uses('muted')}>
                  {s.label}
                </p>
                <p class={styles.stat}>
                  {s.value} <Chip role={s.chip}>{s.delta}</Chip>
                </p>
              </div>
            ))}
          </div>

          <div class={styles.grid}>
            <div class={styles.col}>
              <div class={styles.card} {...uses('card', 'border')}>
                <div class={styles.cardHead}>
                  <p class={styles.cardTitle}>Revenue</p>
                  <span class={styles.segment} {...uses('muted')}>
                    <span class={styles.segmentOn}>30d</span>
                    <span>90d</span>
                  </span>
                </div>
                <div class={styles.chart} {...uses('border')}>
                  {heights.map((pct, i) => (
                    <span key={i} class={styles.bar} style={{ height: `${pct}%`, background: `var(--bar-${i})` }} />
                  ))}
                </div>
              </div>
              <div class={styles.alert} {...uses('critical')}>
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 2.5 14 13H2Z M8 6.5v3 M8 11v.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
                </svg>
                <span class={styles.alertText}>Payment failed — update your card</span>
                <span class={styles.alertAction}>Fix</span>
              </div>
              {hasInfo && (
                <div class={cx(styles.alert, styles.alertInfo)} {...uses('info')}>
                  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                    <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.2" />
                    <path d="M8 7.5v3.5 M8 5v.5" fill="none" stroke="currentColor" stroke-width="1.2" />
                  </svg>
                  <span class={styles.alertText}>New: export reports as PDF</span>
                  <span class={styles.alertAction}>Learn more</span>
                </div>
              )}
            </div>

            <div class={styles.col}>
              <div class={styles.card} {...uses('card', 'border')}>
                <div class={styles.cardHead}>
                  <p class={styles.cardTitle}>Team</p>
                  <span class={styles.link} {...uses('link')}>
                    View all
                  </span>
                </div>
                {[
                  { n: 'Ana Lopes', r: 'Designer', i: 'AL', chip: 'success', s: 'Active' },
                  { n: 'Mo Kim', r: 'Engineer', i: 'MK', chip: 'warning', s: 'Pending' },
                  { n: 'Rui Sá', r: 'PM', i: 'RS', chip: 'muted', s: 'Away' },
                ].map((p) => (
                  <div key={p.n} class={styles.person} {...uses('border')}>
                    <Avatar initials={p.i} />
                    <span class={styles.personText}>
                      <span>{p.n}</span>
                      <span class={styles.cardLabel} {...uses('muted')}>
                        {p.r}
                      </span>
                    </span>
                    <Chip role={p.chip}>{p.s}</Chip>
                  </div>
                ))}
              </div>
              <div class={styles.card} {...uses('card', 'border')}>
                <p class={styles.label}>Project name</p>
                <span class={styles.input} {...uses('input', 'ring')}>
                  Website redesign
                </span>
                <p class={styles.cardLabel} {...uses('muted')}>
                  Visible to your team
                </p>
                <div class={styles.controls}>
                  <span class={styles.check} {...uses('brand')}>
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                      <path d="M2 5.2 4.2 7.4 8.2 2.8" fill="none" stroke="currentColor" stroke-width="1.5" />
                    </svg>
                  </span>
                  <span>Notify team</span>
                  <span class={styles.switch} {...uses('brand')}>
                    <span class={styles.knob} />
                  </span>
                  <span>Public</span>
                </div>
                <div class={styles.progressRow}>
                  <span class={styles.progress} {...uses('muted', 'brand')}>
                    <span class={styles.progressFill} />
                  </span>
                  <span class={styles.cardLabel}>65%</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        {custom.length > 0 ? (
          <div class={cx(styles.card, styles.customCard)} {...uses('card', 'border')}>
            <p class={styles.cardLabel} {...uses('muted')}>
              Custom roles
            </p>
            <div class={styles.customStrip}>
              {custom.map((r) => {
                const m = r[mode]
                const kind = state.doc.system?.custom?.find((c) => c.name === r.spec.name)?.kind ?? 'pair'
                if (kind === 'line') {
                  return (
                    <span key={r.spec.name} class={styles.customLine} style={{ borderColor: m.ink.hex }} {...uses(r.spec.name)}>
                      {r.spec.name}
                    </span>
                  )
                }
                if (kind === 'text') {
                  return (
                    <span key={r.spec.name} class={styles.customText} style={{ color: m.ink.hex }} {...uses(r.spec.name)}>
                      {r.spec.name}
                    </span>
                  )
                }
                return (
                  <span key={r.spec.name} class={styles.chip} style={{ background: m.surface.hex, color: m.ink.hex }} {...uses(r.spec.name)}>
                    {r.spec.name}
                  </span>
                )
              })}
            </div>
          </div>
        ) : null}
        <div class={styles.toast} {...uses('success')}>
          <svg width="12" height="12" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 5.2 4.2 7.4 8.2 2.8" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
          Project saved
        </div>
      </div>
    </div>
  )
}
