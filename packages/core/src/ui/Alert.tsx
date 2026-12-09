import { createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { IconAlertCircle, IconAlertTriangle, IconCircleCheck, IconInfoCircle } from './icons'

export type AlertType = 'info' | 'success' | 'warning' | 'error'

const ICONS = {
  info: IconInfoCircle,
  success: IconCircleCheck,
  warning: IconAlertTriangle,
  error: IconAlertCircle,
}

/** Inline message box (`.ipe-alert`): an icon and title in the type's colour, then the body. */
export function Alert(props: {
  type?: AlertType
  title?: JSX.Element
  closeable?: boolean
  children?: JSX.Element
  class?: string
}) {
  const [closed, setClosed] = createSignal(false)
  const type = () => props.type || 'info'
  const Icon = () => ICONS[type()]({ class: 'ipe-alert__icon' })
  return (
    <Show when={!closed()}>
      <div
        class={['ipe-alert', `ipe-alert--${type()}`, props.class]}
        role={type() === 'error' ? 'alert' : 'status'}
      >
        <Icon />
        <div class="ipe-alert__body">
          <Show when={props.title}>
            <div class="ipe-alert__title">{props.title}</div>
          </Show>
          <div class="ipe-alert__content">{props.children}</div>
        </div>
        <Show when={props.closeable}>
          <button type="button" class="ipe-alert__close" onClick={() => setClosed(true)}>
            ×
          </button>
        </Show>
      </div>
    </Show>
  )
}
