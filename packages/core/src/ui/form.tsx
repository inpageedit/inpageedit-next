import { Show } from 'solid-js'
import type { JSX } from '@solidjs/web'

/** Labelled field wrapper (`.ipe-input-box`). */
export function Field(props: {
  label?: JSX.Element
  for?: string
  required?: boolean
  help?: JSX.Element
  error?: JSX.Element
  locked?: JSX.Element
  class?: string
  children: JSX.Element
}) {
  return (
    <div class={['theme-ipe', 'ipe-input-box', props.class]}>
      <Show when={props.label}>
        <label for={props.for} style={{ display: 'block' }}>
          {props.label}
          <Show when={props.required}>
            {' '}
            <span class="required">*</span>
          </Show>
        </label>
      </Show>
      {props.children}
      <Show when={props.locked}>
        <div class="ipe-input-box__locked">{props.locked}</div>
      </Show>
      <Show when={props.help}>
        <div class="ipe-input-box__help">{props.help}</div>
      </Show>
      <Show when={props.error}>
        <div class="ipe-input-box__error">{props.error}</div>
      </Show>
    </div>
  )
}

export function CheckBox(props: {
  name?: string
  id?: string
  checked: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void
  children?: JSX.Element
}) {
  return (
    <label class={['theme-ipe', 'ipe-checkbox', { 'is-disabled': !!props.disabled }]}>
      <input
        type="checkbox"
        id={props.id}
        name={props.name}
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange?.(e.currentTarget.checked)}
      />
      <span class="ipe-checkbox-box" />
      <span>{props.children}</span>
    </label>
  )
}

export function RadioBox(props: {
  name: string
  value: string
  checked: boolean
  disabled?: boolean
  onChange?: (value: string) => void
  children?: JSX.Element
}) {
  return (
    <label class={['theme-ipe', 'ipe-radio-box', { 'is-disabled': !!props.disabled }]}>
      <input
        type="radio"
        name={props.name}
        value={props.value}
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => {
          if (e.currentTarget.checked) props.onChange?.(props.value)
          e.currentTarget
            .closest('label')
            ?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
        }}
      />
      <span class="ipe-checkbox-box" />
      <span>{props.children}</span>
    </label>
  )
}
