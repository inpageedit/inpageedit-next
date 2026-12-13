import {
  deepEqual,
  findUnknownTemplateVariables,
  renderTemplate,
  type InPageEdit,
  type PreferenceField,
} from '@inpageedit/engine'
import { For, Match, Show, Switch, createEffect, createMemo } from 'solid-js'
import type { Schema } from '@inpageedit/engine'
import type { JSX } from '@solidjs/web'
import { CheckBox, Field } from '../../ui/form'
import { Segmented } from '../../ui/Segmented'
import { KeyCombo } from '../../ui/KeyCombo'
import { IconArrowBackUp, IconBan, IconLock, IconRestore } from '../../ui/icons'

/** Values a select or multiselect offers: a union of constants, or an array of one. */
export function enumOptions(schema: Schema | undefined): string[] {
  const list = (schema?.type === 'array' ? schema.inner : schema)?.list
  if (!list?.every((item) => item.type === 'const')) return []
  return list.map((item) => String(item.value))
}

/**
 * Ref that shows `value()` in a number input. A `value={…}` binding rewrites the input whenever
 * the number changes, which erases partial entries ("-", "1.") that read as no number or as the
 * number already there; this writes only when the input does not already show the number.
 */
function numberValue(value: () => unknown) {
  let el: HTMLInputElement | undefined
  const write = (input: HTMLInputElement, v: unknown) => {
    const shown = Number.isNaN(input.valueAsNumber) ? undefined : input.valueAsNumber
    if (v !== shown) input.value = v == null ? '' : String(v)
  }
  createEffect(value, (v) => {
    if (el) write(el, v)
  })
  return (next: HTMLInputElement) => {
    el = next
    write(next, value())
  }
}

export interface FieldModel {
  ctx: InPageEdit
  namespace: string
  field: PreferenceField
  schema: Schema | undefined
  /** Current (draft or stored) value */
  value: () => unknown
  /** Store a value; `pending` keeps typed text unsaved until `commit` */
  setValue: (value: unknown, pending?: boolean) => void
  /** Store the pending value; text fields call it on change (blur or Enter) */
  commit: () => void
  lock: () => { value: unknown; source: string } | undefined
  /** Why `disabledWhen` holds, one line per condition; undefined while the field is usable */
  disabledReason: () => string | undefined
  defaultValue: () => unknown
  /** Store the default, keeping the value it replaces for `undoReset` */
  reset: () => void
  /** Whether the field was reset and not changed since, so the reset can be undone */
  canUndoReset: () => boolean
  undoReset: () => void
  error: () => string | undefined
  /** Another shortcut field already uses this field's combo */
  conflict: () => string | undefined
}

/** Problems that block saving, beyond the schema */
export function templateProblems(
  ctx: InPageEdit,
  field: PreferenceField,
  value: unknown
): string | undefined {
  if (field.type !== 'template' || typeof value !== 'string' || !field.variables) return
  const unknown = findUnknownTemplateVariables(value, field.variables)
  if (unknown.length) {
    return ctx.$('preferencesUI.unknownVariables', {
      names: unknown.map((v) => `{${v}}`).join(', '),
    })
  }
}

/** Help text with template syntax (`{page.title}`, `{#section}`, `\{`, `\{\{stub}}`) set as code. */
function helpText(text: string): JSX.Element {
  return text
    .split(/((?:\\?\{)+[\w.#/-]*\}*)/)
    .map((part, i) => (i % 2 ? <code class="ipe-pref-help-code">{part}</code> : part))
}

/**
 * Whether a lock comes from user or site code rather than a named plugin: the global `ipe`
 * (`root`), an unnamed `__IPE_MODULES__` entry, or a scope with no name at all.
 */
const fromScript = (source: string) =>
  source === 'root' || source === 'anonymous' || /^__IPE_MODULES__#\d+$/.test(source)

export function PreferenceFieldView(props: { model: FieldModel }) {
  const m = props.model
  const t = (text: string | undefined, params?: Record<string, unknown>) =>
    text ? m.ctx.i18n.text(text, params, m.namespace) : ''
  const id = `ipe-pref-${m.namespace}-${m.field.key}`
  const locked = () => !!m.lock()
  const off = () => locked() || !!m.disabledReason()
  const help = () => {
    const h = m.field.help
    return typeof h === 'string' ? h : h?.[String(m.value())]
  }
  const options = m.field.options ? Object.keys(m.field.options()) : enumOptions(m.schema)
  const optionLabel = (value: string) =>
    t(m.field.options?.()[value] ?? m.field.optionLabels?.[value]) || value
  const isDefault = createMemo(() => deepEqual(m.value(), m.defaultValue()))

  /** Why the field cannot be changed: a lock from code, else `disabledWhen`. Always shown as
   * text, since phones have no hover to reveal a tooltip. */
  const lockNote = () => {
    const lock = m.lock()
    if (lock) {
      return (
        <span class="ipe-pref-locked">
          <IconLock class="ipe-icon" />{' '}
          {fromScript(lock.source)
            ? m.ctx.$('preferencesUI.lockedByScript')
            : m.ctx.$('preferencesUI.lockedBy', { source: lock.source })}
        </span>
      )
    }
    const reason = m.disabledReason()
    return reason ? (
      <span class="ipe-pref-locked ipe-pref-disabled">
        <IconBan class="ipe-icon" /> {reason}
      </span>
    ) : undefined
  }

  // A reset turns the button into its undo, until the field changes again. One button, created
  // once: a button rebuilt or swapped on click leaves the DOM, and focus falling to the body puts
  // the window's Ctrl/⌘+Z out of reach.
  const resetButton = (
    <Show when={!off() && (m.canUndoReset() || !isDefault())}>
      <button
        type="button"
        class="ipe-pref-reset"
        title={
          m.canUndoReset()
            ? m.ctx.$('preferencesUI.undoReset.title')
            : m.ctx.$('preferencesUI.resetToDefault')
        }
        // The button sits in the field's <label>, and a click swaps its icon out from under the
        // pointer: the browser then also activates the labelled control (starting a shortcut
        // recording, toggling a switch) unless the click's default is prevented.
        onClick={(e) => {
          e.preventDefault()
          if (m.canUndoReset()) m.undoReset()
          else m.reset()
        }}
      >
        <Show when={m.canUndoReset()} fallback={<IconRestore class="ipe-icon" />}>
          <IconArrowBackUp class="ipe-icon" />
          {m.ctx.$('preferencesUI.undoReset.label')}
        </Show>
      </button>
    </Show>
  )

  if (m.field.type === 'boolean') {
    return (
      <div class="ipe-pref-field ipe-pref-field--boolean" data-key={m.field.key}>
        <input
          id={id}
          type="checkbox"
          role="switch"
          class="ipe-switch"
          checked={!!m.value()}
          disabled={off()}
          onChange={(e) => m.setValue(e.currentTarget.checked)}
        />
        <label for={id}>
          {t(m.field.label)}
          {resetButton}
        </label>
        <Show when={off()}>
          <div class="ipe-input-box__locked">{lockNote()}</div>
        </Show>
        <Show when={help()}>
          <div class="ipe-input-box__help">{helpText(t(help()))}</div>
        </Show>
      </div>
    )
  }

  return (
    <Field
      class={`ipe-pref-field ipe-pref-field--${m.field.type}`}
      label={[t(m.field.label), resetButton]}
      for={id}
      help={
        // A template's help is syntax reference; it folds away under the editor instead
        help() && m.field.type !== 'template' ? <span>{helpText(t(help()))}</span> : undefined
      }
      error={m.error() ?? m.conflict()}
      locked={lockNote()}
    >
      <Switch
        fallback={
          <input
            id={id}
            type={m.field.type === 'secret' ? 'password' : 'text'}
            value={String(m.value() ?? '')}
            placeholder={t(m.field.placeholder)}
            disabled={off()}
            style={{ width: '100%' }}
            onInput={(e) => m.setValue(e.currentTarget.value, true)}
            onChange={() => m.commit()}
          />
        }
      >
        <Match when={m.field.suggestions}>
          {(() => {
            const presets = Object.keys(m.field.suggestions ?? {})
            const isCustom = () => !presets.includes(String(m.value() ?? ''))
            return (
              <div
                class="ipe-pref-suggestions"
                style={{ display: 'flex', gap: '0.5em', 'flex-wrap': 'wrap' }}
              >
                <select
                  id={id}
                  disabled={off()}
                  onChange={(e) =>
                    e.currentTarget.value === '__custom__'
                      ? m.setValue('', true)
                      : m.setValue(e.currentTarget.value)
                  }
                >
                  <For each={presets}>
                    {(value) => (
                      <option value={value} selected={m.value() === value}>
                        {t(m.field.suggestions![value])}
                      </option>
                    )}
                  </For>
                  <option value={'__custom__'} selected={isCustom()}>
                    {m.ctx.$('preferencesUI.custom')}
                  </option>
                </select>
                <Show when={isCustom()}>
                  <input
                    value={String(m.value() ?? '')}
                    disabled={off()}
                    placeholder={t(m.field.placeholder)}
                    style={{ flex: '1' }}
                    onInput={(e) => m.setValue(e.currentTarget.value, true)}
                    onChange={() => m.commit()}
                  />
                </Show>
              </div>
            )
          })()}
        </Match>
        <Match when={m.field.type === 'textarea' || m.field.type === 'template'}>
          <textarea
            id={id}
            value={String(m.value() ?? '')}
            placeholder={t(m.field.placeholder)}
            disabled={off()}
            rows={m.field.type === 'template' ? 2 : 4}
            style={{ width: '100%' }}
            onInput={(e) => m.setValue(e.currentTarget.value, true)}
            onChange={() => m.commit()}
          />
          <Show when={m.field.type === 'template'}>
            <div class="ipe-pref-template-preview">
              <span class="ipe-pref-template-preview__label">
                {m.ctx.$('preferencesUI.preview')}
              </span>
              <code>
                {renderTemplate(String(m.value() ?? ''), {
                  ...m.ctx.i18n.globals,
                  ...m.field.preview,
                })}
              </code>
            </div>
          </Show>
          <Show when={m.field.type === 'template' && help()}>
            <details class="ipe-pref-syntax">
              <summary>{m.ctx.$('preferencesUI.syntax')}</summary>
              <div class="ipe-input-box__help">{helpText(t(help()))}</div>
            </details>
          </Show>
        </Match>
        <Match when={m.field.type === 'number'}>
          <input
            id={id}
            type="number"
            ref={numberValue(m.value)}
            min={m.schema?.meta.min}
            max={m.schema?.meta.max}
            disabled={off()}
            onInput={(e) =>
              m.setValue(
                e.currentTarget.value === '' ? undefined : e.currentTarget.valueAsNumber,
                true
              )
            }
            onChange={() => m.commit()}
          />
        </Match>
        <Match when={m.field.type === 'select' && options.length <= 4}>
          {/* A few choices read better side by side than behind a dropdown */}
          <Segmented
            name={id}
            value={String(m.value() ?? '')}
            options={options.map((option) => ({ value: option, label: optionLabel(option) }))}
            disabled={off()}
            onChange={(v) => m.setValue(v)}
          />
        </Match>
        <Match when={m.field.type === 'select'}>
          <select id={id} disabled={off()} onChange={(e) => m.setValue(e.currentTarget.value)}>
            <For each={options}>
              {(option) => (
                <option value={option} selected={m.value() === option}>
                  {optionLabel(option)}
                </option>
              )}
            </For>
          </select>
        </Match>
        <Match when={m.field.type === 'multiselect'}>
          <div class="ipe-pref-multiselect">
            <For each={options}>
              {(option) => {
                const checked = () => ((m.value() as string[] | undefined) ?? []).includes(option)
                return (
                  <CheckBox
                    checked={checked()}
                    disabled={off()}
                    onChange={(on) => {
                      const current = ((m.value() as string[] | undefined) ?? []).filter(
                        (v) => v !== option
                      )
                      m.setValue(on ? [...current, option] : current)
                    }}
                  >
                    {optionLabel(option)}
                  </CheckBox>
                )
              }}
            </For>
          </div>
        </Match>
        <Match when={m.field.type === 'list'}>
          <textarea
            id={id}
            value={((m.value() as string[] | undefined) ?? []).join('\n')}
            disabled={off()}
            rows={4}
            style={{ width: '100%' }}
            onInput={(e) =>
              m.setValue(
                e.currentTarget.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean),
                true
              )
            }
            onChange={() => m.commit()}
          />
        </Match>
        <Match when={m.field.type === 'keyshortcut'}>
          <KeyCombo
            id={id}
            value={String(m.value() ?? '')}
            disabled={off()}
            onChange={(v) => m.setValue(v)}
            labels={{
              idle: m.ctx.$('preferencesUI.keyCombo.idle'),
              recording: m.ctx.$('preferencesUI.pressKeys'),
              hint: m.ctx.$('preferencesUI.keyCombo.hint'),
              clear: m.ctx.$('preferencesUI.keyCombo.clear'),
            }}
          />
        </Match>
      </Switch>
    </Field>
  )
}
