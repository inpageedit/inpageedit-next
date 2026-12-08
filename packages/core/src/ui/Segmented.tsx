import { For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import './Segmented.scss'

export interface SegmentedOption<T extends string> {
  value: T
  label: JSX.Element
  /** Tooltip, e.g. the long form of a short label */
  title?: string
}

/**
 * Segmented choice (`.ipe-segmented`). Built on native radios sharing one name, so arrow keys,
 * Tab and form submission work as they do for a radio group.
 */
export function Segmented<T extends string>(props: {
  name: string
  value: T
  options: SegmentedOption<T>[]
  onChange?: (value: T) => void
  label?: string
  disabled?: boolean
  class?: string
}) {
  return (
    <div class={['ipe-segmented', props.class]} role="radiogroup" aria-label={props.label}>
      <For each={props.options}>
        {(opt) => (
          <label class="ipe-segmented__option" title={opt.title}>
            <input
              type="radio"
              name={props.name}
              value={opt.value}
              checked={props.value === opt.value}
              disabled={props.disabled}
              onChange={(e) => {
                if (e.currentTarget.checked) props.onChange?.(opt.value)
              }}
            />
            <span>{opt.label}</span>
          </label>
        )}
      </For>
    </div>
  )
}
