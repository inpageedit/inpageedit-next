import { Service, Schema, type InPageEdit } from '@inpageedit/engine'
import { createSignal, For, flush } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import './styles.scss'

/** Content accepted from any UI technology: a DOM node, text, or a Solid component. */
export type ToolboxContent = Node | string | (() => JSX.Element)

export interface ToolboxButton {
  id: string
  /** `group1` is the vertical column, `group2` the horizontal row; `auto` balances them */
  group?: 'auto' | 'group1' | 'group2'
  icon: ToolboxContent
  /** Re-evaluated when the language changes */
  tooltip?: string | (() => string)
  disabled?: boolean | (() => boolean)
  onClick?: (event: MouseEvent) => void
  /** Any number: negatives first, Infinity last; buttons without index keep insertion order */
  index?: number
}

interface Entry extends ToolboxButton {
  group: 'group1' | 'group2'
  seq: number
}

/** Overrides a button's place, whoever added it; see {@link ToolboxService.arrange}. */
export interface ToolboxArrangement {
  group?: 'group1' | 'group2'
  index?: number
}

/** A button as {@link ToolboxService.buttons} lists it, with any arrangement applied. */
export interface ToolboxButtonInfo {
  id: string
  group: 'group1' | 'group2'
  index?: number
  tooltip: string
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    toolbox: ToolboxService
  }
  interface Events {
    'toolbox/toggle'(payload: { opened: boolean }): void
    'toolbox/button-clicked'(payload: { id: string; event: MouseEvent }): void
  }
}

const Preferences = Schema.object({ alwaysShow: Schema.boolean().default(false) })

function compareEntries(a: Entry, b: Entry) {
  const ai = a.index ?? 0
  const bi = b.index ?? 0
  if (ai !== bi) return ai < bi ? -1 : 1
  // Equal keys: buttons without an index come before explicit 0, then insertion order
  if ((a.index === undefined) !== (b.index === undefined)) return a.index === undefined ? -1 : 1
  return a.seq - b.seq
}

/** Stagger the open animation, with gaps shrinking towards the end (total 150ms). */
function transitionDelay(index: number, count: number) {
  if (count <= 1) return 0
  return Math.round(0.15 * Math.sqrt(index / (count - 1)) * 1000) / 1000
}

function renderContent(content: ToolboxContent | undefined): JSX.Element {
  if (typeof content === 'function') return content()
  return content as JSX.Element
}

export class ToolboxService extends Service {
  static inject = ['preferences', 'i18n', 'dom']

  private readonly entries = createSignal<Entry[]>([])
  /** Plain list so `buttons()` sees a change at once; `arrangementsChanged` drives the render. Not
   * flushed per call: a plugin that undoes and redoes its arrangements in one go must not render
   * the gap in between, or every arranged button is rebuilt and replays its open animation. */
  private arrangements: { id: string; place: ToolboxArrangement }[] = []
  private readonly arrangementsChanged = createSignal(0)
  private readonly persistent = createSignal(false)
  private readonly hovered = createSignal(false)
  /** Bumped on language change so tooltips re-evaluate */
  private readonly langVersion = createSignal(0)
  private seq = 0
  private readonly prefs
  container?: HTMLElement

  constructor(public ctx: InPageEdit) {
    super(ctx, 'toolbox', true)
    ctx.i18n.define(
      'toolbox',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('toolbox', {
      schema: Preferences,
      form: {
        category: 'general',
        index: -70,
        title: '.prefs.title',
        fields: [{ key: 'alwaysShow', type: 'boolean', label: '.prefs.alwaysShow' }],
      },
    })
    this.persistent[1](this.prefs.get('alwaysShow'))
    this.prefs.watch('alwaysShow', (value) => this.persistent[1](value))
    ctx.on('i18n/changed', () => this.langVersion[1]((v) => v + 1))
    ctx.mount(document.body, () => this.render())
  }

  private render() {
    const [persistent] = this.persistent
    const [hovered, setHovered] = this.hovered
    let hoverTimer: number | undefined
    const group = (name: 'group1' | 'group2') => () =>
      this.placed()
        .filter((e) => e.group === name)
        .sort(compareEntries)

    const Group = (props: { name: 'group1' | 'group2'; direction: 'column' | 'row' }) => {
      const items = group(props.name)
      return (
        <ul
          class={['ipe-toolbox__group', `ipe-toolbox__group--${props.name}`]}
          style={{ display: 'flex', 'flex-direction': props.direction }}
        >
          <For each={items()}>
            {(entry, i) => (
              <li
                class="ipe-toolbox__item"
                id={`ipe-toolbox__${entry.id}`.replace(/[\s.#]+/g, '-')}
                data-id={entry.id}
                style={{
                  '--transition-delay': `${transitionDelay(i(), items().length)}s`,
                  '--max-transition-delay': '0.15s',
                }}
              >
                <div class="ipe-toolbox__tip">
                  {(this.langVersion[0](), this.text(entry.tooltip))}
                </div>
                <button
                  class="ipe-toolbox-btn"
                  id={`ipe-toolbox__${entry.id}-btn`.replace(/[\s.#]+/g, '-')}
                  data-id={entry.id}
                  disabled={this.flag(entry.disabled)}
                  onClick={(e) => {
                    this.ctx.emit('toolbox/button-clicked', { id: entry.id, event: e })
                    entry.onClick?.(e)
                  }}
                >
                  {renderContent(entry.icon)}
                </button>
              </li>
            )}
          </For>
        </ul>
      )
    }

    return (
      <div
        id="ipe-edit-toolbox"
        ref={(el) => (this.container = el)}
        class={{
          'ipe-ui': true,
          'ipe-is-persistent': persistent(),
          'ipe-is-hovered': hovered() && !persistent(),
        }}
        onMouseEnter={() => {
          clearTimeout(hoverTimer)
          setHovered(true)
        }}
        onMouseLeave={() => {
          // Delay closing so a quick pass of the cursor does not flicker
          hoverTimer = window.setTimeout(() => setHovered(false), 150)
        }}
      >
        <Group name="group1" direction="column" />
        <Group name="group2" direction="row" />
        <button class="ipe-toolbox-btn ipe-toolbox__toggler" onClick={() => this.toggle()}>
          <svg xmlns="http://www.w3.org/2000/svg" width="448" height="512" viewBox="0 0 448 512">
            <rect width="448" height="512" fill="none" />
            <path
              fill="currentColor"
              d="M416 208H272V64c0-17.67-14.33-32-32-32h-32c-17.67 0-32 14.33-32 32v144H32c-17.67 0-32 14.33-32 32v32c0 17.67 14.33 32 32 32h144v144c0 17.67 14.33 32 32 32h32c17.67 0 32-14.33 32-32V304h144c17.67 0 32-14.33 32-32v-32c0-17.67-14.33-32-32-32"
            />
          </svg>
        </button>
      </div>
    )
  }

  private text(value: string | (() => string) | undefined) {
    return typeof value === 'function' ? value() : (value ?? '')
  }

  private flag(value: boolean | (() => boolean) | undefined) {
    return typeof value === 'function' ? value() : !!value
  }

  /** Add (or replace, by id) a button. Removed with the caller. */
  addButton(button: ToolboxButton) {
    const id = button.id.trim()
    if (!id) throw new Error('[InPageEdit] toolbox button id is required')
    const [entries, setEntries] = this.entries
    return this.ctx.effect(() => {
      const existing = entries().find((e) => e.id === id)
      const group =
        !button.group || button.group === 'auto'
          ? (existing?.group ?? this.lighterGroup())
          : button.group
      const entry: Entry = { ...button, id, group, seq: existing?.seq ?? this.seq++ }
      setEntries((list) => [...list.filter((e) => e.id !== id), entry])
      flush()
      return () => {
        setEntries((list) => list.filter((e) => e !== entry))
        flush()
      }
    })
  }

  /** Arranged copies, reused while the entry and the place's values are unchanged: `<For>` keys by
   * object, and a fresh copy would rebuild the button and replay its open animation. Compare places
   * by value, not identity: layout plugins pass a new place object on every re-arrange. */
  private readonly placedCache = new WeakMap<Entry, { place: ToolboxArrangement; value: Entry }>()

  /** Entries with arrangements applied; the latest arrangement of an id wins. */
  private placed(): Entry[] {
    this.arrangementsChanged[0]()
    const places = new Map(this.arrangements.map((a) => [a.id, a.place]))
    return this.entries[0]().map((entry) => {
      const place = places.get(entry.id)
      if (!place) return entry
      const cached = this.placedCache.get(entry)
      if (cached && cached.place.group === place.group && cached.place.index === place.index)
        return cached.value
      const value = {
        ...entry,
        group: place.group ?? entry.group,
        index: place.index ?? entry.index,
      }
      this.placedCache.set(entry, { place, value })
      return value
    })
  }

  /** Every button in display order (group1, then group2), with arrangements applied. */
  buttons(): ToolboxButtonInfo[] {
    const list = this.placed()
    return (['group1', 'group2'] as const).flatMap((name) =>
      list
        .filter((e) => e.group === name)
        .sort(compareEntries)
        .map((e) => ({ id: e.id, group: e.group, index: e.index, tooltip: this.text(e.tooltip) }))
    )
  }

  /**
   * Override the group and/or index of the button `id`, also one added later. For layout plugins
   * that let users reorder the toolbox. Removed with the caller. The latest call for an id wins and
   * replaces earlier placements wholesale (fields are not merged); call the returned function to undo.
   */
  arrange(id: string, place: ToolboxArrangement) {
    const bump = () => this.arrangementsChanged[1]((v) => v + 1)
    return this.ctx.effect(() => {
      const item = { id, place }
      this.arrangements = [...this.arrangements, item]
      bump()
      return () => {
        this.arrangements = this.arrangements.filter((a) => a !== item)
        bump()
      }
    })
  }

  private lighterGroup(): 'group1' | 'group2' {
    const list = this.entries[0]()
    const g1 = list.filter((e) => e.group === 'group1').length
    const g2 = list.filter((e) => e.group === 'group2').length
    return g1 <= g2 ? 'group1' : 'group2'
  }

  get isOpened() {
    return this.persistent[0]() || this.hovered[0]()
  }

  /** Pin the toolbox open (or closed); remembered in preferences. */
  toggle(force?: boolean) {
    const next = force ?? !this.persistent[0]()
    this.persistent[1](next)
    this.hovered[1](false)
    flush()
    if (!this.ctx.preferences.getLock('toolbox', 'alwaysShow')) {
      void this.prefs.set('alwaysShow', next)
    }
    this.ctx.emit('toolbox/toggle', { opened: this.isOpened })
  }
}

export default ToolboxService
