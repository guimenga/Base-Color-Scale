import { Dropdown, IconButton, IconReset16 } from '@create-figma-plugin/ui'
import { h } from 'preact'

import type { ScaleConfig } from '../../types/state'
import type { ChannelModel } from '../curves'
import { cx } from '../util'
import styles from './CurveBlock.css'
import { CurveGraph } from './CurveGraph'

interface CurveBlockProps {
  model: ChannelModel
  size: 'compact' | 'large'
  selected: number | null
  onUpdate: (update: (s: ScaleConfig) => ScaleConfig) => void
  onSelect: (index: number) => void
}

/** A titled L, C or H graph with its preset dropdown (and Reset + legend when large). */
export function CurveBlock({ model, size, selected, onUpdate, onSelect }: CurveBlockProps) {
  const large = size === 'large'
  const titleId = `curve-${model.channel}-${size}`
  return (
    <div class={cx(styles.block, large && styles.large)} role="group" aria-labelledby={titleId}>
      <div class={styles.header}>
        <span id={titleId} class={styles.title}>
          {model.title}
        </span>
        {large && model.channel === 'c' ? (
          <span class={styles.legend} aria-hidden="true">
            <span class={styles.keyActual} /> actual <span class={styles.keyRequested} /> requested <span class={styles.keyLimit} /> sRGB limit
          </span>
        ) : null}
        {large && model.channel === 'h' ? <span class={styles.hint}>drag the ends to shift hue across the scale</span> : null}
        <span class={styles.spacer} />
        {model.preset ? (
          <div class={styles.preset}>
            <Dropdown
              aria-label={`${model.title} curve preset`}
              options={model.preset.options}
              value={model.preset.value}
              onValueChange={(v: string) => {
                const preset = model.preset
                if (preset) onUpdate((s) => preset.set(s, v))
              }}
            />
          </div>
        ) : (
          <span class={styles.summary}>{model.summary}</span>
        )}
        {!large && model.channel === 'c' ? <span class={styles.summary}>· sRGB</span> : null}
        {large ? (
          <IconButton aria-label={`Reset ${model.title.toLowerCase()} curve`} title={`Reset ${model.title.toLowerCase()} curve`} onClick={() => onUpdate(model.resetCurve)}>
            <IconReset16 />
          </IconButton>
        ) : null}
      </div>
      <CurveGraph
        title={model.title}
        short={model.short}
        points={model.points}
        domain={model.domain}
        requested={model.requested}
        limit={model.limit}
        selected={selected}
        size={size}
        step={model.step}
        format={model.format}
        onChange={(i, v) => onUpdate((s) => model.change(s, i, v))}
        onReset={(i) => onUpdate((s) => model.reset(s, i))}
        onSelect={onSelect}
      />
    </div>
  )
}
