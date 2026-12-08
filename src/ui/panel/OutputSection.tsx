import { h } from 'preact'

import { Section } from '../components/Section'
import { useStore } from '../store'

/** Output options arrive with Phase 2 (canvas) and Phase 3 (variables). */
export function OutputSection() {
  const { state } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  return <Section id="output" title="Output" summary={isNew ? '—' : 'Canvas · Variables'} open={false} disabled onToggle={() => undefined} />
}
