import { h } from 'preact'

import { useScaleModel } from '../model'
import styles from './preview.css'

/** Engine warnings (near-gray source, source outside the lightness range). The naming fallback is shown in the Naming dropdown instead. */
export function ScaleWarnings() {
  const { result } = useScaleModel()
  const warnings = result.warnings.filter((w) => w.code !== 'NAMING_FALLBACK')
  if (warnings.length === 0) return null
  return (
    <ul class={styles.warnings} role="status">
      {warnings.map((w) => (
        <li key={w.message}>{w.message}</li>
      ))}
    </ul>
  )
}
