import { createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'

export type NoticeType = 'info' | 'success' | 'warning' | 'error'

/** Inline message box (`.ipe-notice`), coloured by `type`. */
export function Notice(props: {
  type?: NoticeType
  title?: JSX.Element
  closeable?: boolean
  children?: JSX.Element
  class?: string
}) {
  const [closed, setClosed] = createSignal(false)
  return (
    <Show when={!closed()}>
      <div
        class={['ipe-notice', `ipe-notice--${props.type || 'info'}`, props.class]}
        role={props.type === 'error' ? 'alert' : 'status'}
      >
        <div class="ipe-notice__body">
          <Show when={props.title}>
            <div class="ipe-notice__title">{props.title}</div>
          </Show>
          <div class="ipe-notice__content">{props.children}</div>
        </div>
        <Show when={props.closeable}>
          <button type="button" class="ipe-notice__close" onClick={() => setClosed(true)}>
            ×
          </button>
        </Show>
      </div>
    </Show>
  )
}
