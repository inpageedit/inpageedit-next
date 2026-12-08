import { createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import styles from './MBox.module.sass'

export type MBoxType =
  | 'default'
  | 'note'
  | 'info'
  | 'tip'
  | 'success'
  | 'important'
  | 'done'
  | 'warning'
  | 'caution'
  | 'error'

export function MBox(props: {
  type?: MBoxType
  title?: JSX.Element
  closeable?: boolean
  children?: JSX.Element
  class?: string
}) {
  const [closed, setClosed] = createSignal(false)
  let box!: HTMLDivElement
  const close = () => {
    const animation = box.animate(
      [
        { opacity: '1', height: `${box.clientHeight}px` },
        { opacity: '0', height: '0px', margin: '0px' },
      ],
      { duration: 300, easing: 'ease' }
    )
    animation.addEventListener('finish', () => setClosed(true))
  }
  return (
    <Show when={!closed()}>
      <div
        ref={(el) => (box = el)}
        class={[
          'theme-ipe',
          'ipe-mbox',
          `mbox-type-${props.type || 'default'}`,
          styles.mbox,
          props.class,
        ]}
      >
        <Show when={props.title}>
          <div class={['ipe-mbox-title', styles.title]}>{props.title}</div>
        </Show>
        <div class={['ipe-mbox-content', styles.content]}>{props.children}</div>
        <Show when={props.closeable ?? true}>
          <a class={['ipe-mbox-close', styles.close]} onClick={close}>
            ×
          </a>
        </Show>
      </div>
    </Show>
  )
}
