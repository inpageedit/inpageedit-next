import {
  deepEqual,
  findUnknownTemplateVariables,
  renderTemplate,
  type InPageEdit,
  type PreferenceField,
} from '@inpageedit/engine'
import { For, Match, Show, Switch, createEffect, createMemo } from 'solid-js'
import type { z } from '@inpageedit/engine'
import { CheckBox, Field } from '../../ui/form'
import { KeyCombo } from '../../ui/KeyCombo'
import { IconLock } from '../../ui/icons'

/** Strip default/optional wrappers to reach the schema that describes the value. */
export function unwrapSchema(schema: z.ZodType | undefined): any {
  let s: any = schema
  while (
    s &&
    typeof s.unwrap === 'function' &&
    ['default', 'optional', 'nullable', 'prefault'].includes(s.def?.type)
  ) {
    s = s.unwrap()
  }
  return s
}

export function enumOptions(schema: z.ZodType | undefined): string[] {
  const s = unwrapSchema(schema)
  if (s?.def?.type === 'enum') return s.options
  if (s?.def?.type === 'array') return unwrapSchema(s.element)?.options ?? []
  return []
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
  schema: z.ZodType | undefined
  /** Current (draft or stored) value */
  value: () => unknown
  setValue: (value: unknown) => void
  lock: () => { value: unknown; source: string } | undefined
  defaultValue: () => unknown
  error: () => string | undefined
}

/** Problems that block saving, beyond the zod schema */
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

export function PreferenceFieldView(props: { model: FieldModel }) {
  const m = props.model
  const t = (text: string | undefined, params?: Record<string, unknown>) =>
    text ? m.ctx.i18n.text(text, params, m.namespace) : ''
  const id = `ipe-pref-${m.namespace}-${m.field.key}`
  const locked = () => !!m.lock()
  const options = m.field.options ? Object.keys(m.field.options()) : enumOptions(m.schema)
  const optionLabel = (value: string) =>
    t(m.field.options?.()[value] ?? m.field.optionLabels?.[value]) || value
  const isDefault = createMemo(() => deepEqual(m.value(), m.defaultValue()))

  const lockNote = () => {
    const lock = m.lock()
    return lock ? (
      <span class="ipe-pref-locked">
        <IconLock class="ipe-icon" /> {m.ctx.$('preferencesUI.lockedBy', { source: lock.source })}
      </span>
    ) : undefined
  }

  const resetButton = () => (
    <Show when={!locked() && !isDefault()}>
      <button
        type="button"
        class="ipe-pref-reset"
        title={m.ctx.$('preferencesUI.resetToDefault')}
        onClick={() => m.setValue(m.defaultValue())}
      >
        ↺
      </button>
    </Show>
  )

  if (m.field.type === 'boolean') {
    return (
      <div class="ipe-pref-field ipe-pref-field--boolean" data-key={m.field.key}>
        <CheckBox id={id} checked={!!m.value()} disabled={locked()} onChange={(v) => m.setValue(v)}>
          {t(m.field.label)}
        </CheckBox>
        {resetButton()}
        <Show when={m.lock()}>
          <div class="ipe-input-box__locked">{lockNote()}</div>
        </Show>
        <Show when={m.field.help}>
          <div class="ipe-input-box__help">{t(m.field.help)}</div>
        </Show>
      </div>
    )
  }

  return (
    <Field
      class={`ipe-pref-field ipe-pref-field--${m.field.type}`}
      label={[t(m.field.label), resetButton()]}
      for={id}
      help={m.field.help ? <span>{t(m.field.help)}</span> : undefined}
      error={m.error()}
      locked={lockNote()}
    >
      <Switch
        fallback={
          <input
            id={id}
            type={m.field.type === 'secret' ? 'password' : 'text'}
            value={String(m.value() ?? '')}
            placeholder={t(m.field.placeholder)}
            disabled={locked()}
            style={{ width: '100%' }}
            onInput={(e) => m.setValue(e.currentTarget.value)}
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
                  disabled={locked()}
                  onChange={(e) =>
                    m.setValue(e.currentTarget.value === '__custom__' ? '' : e.currentTarget.value)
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
                    disabled={locked()}
                    placeholder={t(m.field.placeholder)}
                    style={{ flex: '1' }}
                    onInput={(e) => m.setValue(e.currentTarget.value)}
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
            disabled={locked()}
            rows={m.field.type === 'template' ? 2 : 4}
            style={{ width: '100%' }}
            onInput={(e) => m.setValue(e.currentTarget.value)}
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
        </Match>
        <Match when={m.field.type === 'number'}>
          <input
            id={id}
            type="number"
            ref={numberValue(m.value)}
            min={unwrapSchema(m.schema)?.minValue ?? undefined}
            max={unwrapSchema(m.schema)?.maxValue ?? undefined}
            disabled={locked()}
            onInput={(e) =>
              m.setValue(e.currentTarget.value === '' ? undefined : e.currentTarget.valueAsNumber)
            }
          />
        </Match>
        <Match when={m.field.type === 'select'}>
          <select id={id} disabled={locked()} onChange={(e) => m.setValue(e.currentTarget.value)}>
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
                    disabled={locked()}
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
            disabled={locked()}
            rows={4}
            style={{ width: '100%' }}
            onInput={(e) =>
              m.setValue(
                e.currentTarget.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
              )
            }
          />
        </Match>
        <Match when={m.field.type === 'keyshortcut'}>
          <KeyCombo
            id={id}
            value={String(m.value() ?? '')}
            disabled={locked()}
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
