import styles from './ProgressBar.module.sass'
import type { JSX } from '@solidjs/web'

/** Indeterminate unless `progress` (0–100) is given. */
export function ProgressBar(props: {
  progress?: number
  style?: JSX.CSSProperties
  class?: string
}) {
  return (
    <div
      class={['ipe-progress', styles.ipe_progress, props.class]}
      data-indeterminate={String(typeof props.progress !== 'number')}
      style={{ width: '100%', '--progress': `${props.progress ?? 0}%`, ...props.style }}
    />
  )
}
