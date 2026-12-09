import type { InPageEdit } from '@inpageedit/engine'
import { createMemo, createSignal, Errored, For, onCleanup, Show } from 'solid-js'
import './Profile.scss'

/** Response of the analytics server's `/profile` */
export interface ProfileData {
  user: { name: string; site: { name: string } }
  firstAt: number | null
  total: number
  features: Record<string, number>
  pages: { name: string; count: number }[]
  /** UTC hour (epoch seconds / 3600) → count, the last 400 days */
  hours: Record<string, number>
  rank30d: { rank: number; count: number } | null
  updatedAt: number
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/**
 * Categorical slots: each feature keeps its own color whatever its rank; the rest share "other".
 * Order matches the validated palette in Profile.scss.
 */
const FEATURE_SLOTS = [
  'quick-edit',
  'quick-preview',
  'quick-diff',
  'toolbox',
  'in-article-links',
  'quick-move',
  'quick-redirect',
  'quick-upload',
]

/** Local hours [from, to) of each time-of-day period, earliest first */
const PERIODS = [
  { key: 'night', from: 0, to: 5 },
  { key: 'morning', from: 5, to: 9 },
  { key: 'day', from: 9, to: 18 },
  { key: 'evening', from: 18, to: 24 },
] as const
const periodOf = (hour: number) => PERIODS.find((p) => hour >= p.from && hour < p.to)!
/** Below this many uses a title would be noise */
const MIN_USES_FOR_TITLE = 20

const DAY_MS = 86_400_000
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Bucket the UTC hours by the browser's own day and hour of day */
function localize(hours: Record<string, number>) {
  const days = new Map<string, number>()
  const hourOfDay = Array<number>(24).fill(0)
  for (const [hour, count] of Object.entries(hours)) {
    const date = new Date(Number(hour) * 3_600_000)
    const key = dayKey(date)
    days.set(key, (days.get(key) ?? 0) + count)
    hourOfDay[date.getHours()]! += count
  }
  return { days, hourOfDay }
}

function streaks(days: Map<string, number>, today: Date) {
  let longest = 0
  let run = 0
  // Walk the kept window day by day; a run counts days with at least one use
  for (let i = 400; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    run = days.has(dayKey(d)) ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  return longest
}

export function AnalyticsProfile(props: {
  ctx: InPageEdit
  url: string
  /** The user's page on the analytics site */
  dashUrl: string
  $: Translate
}) {
  const { $ } = props
  const [data, setData] = createSignal<ProfileData>()
  const [state, setState] = createSignal<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  void fetch(props.url, { signal: controller.signal })
    .then(async (res) => {
      // Only the server's own answer means "no data": any other 404 is a missing endpoint
      if (res.status === 404 && (await res.json().catch(() => null))?.error === 'user_not_found') {
        return setState('empty')
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = await res.json()
      setState('ready')
      setData(body)
    })
    .catch((error) => {
      if (controller.signal.aborted) return
      props.ctx.logger('ANALYTICS').debug('Failed to load profile', error)
      setState('error')
    })

  return (
    <div class="ipe-analytics-profile">
      <Show when={state() === 'loading'}>
        <div class="ipe-analytics-profile__skeleton" aria-busy="true">
          {$('profile.loading')}
        </div>
      </Show>
      <Show when={state() === 'empty'}>
        <p class="ipe-analytics-profile__note">{$('profile.empty')}</p>
      </Show>
      <Show when={state() === 'error'}>
        <p class="ipe-analytics-profile__note">{$('profile.error')}</p>
      </Show>
      <Show when={data()}>
        {(d) => (
          // A response the charts cannot read (an older or broken server) ends as the error note
          <Errored
            fallback={(error) => {
              props.ctx.logger('ANALYTICS').debug('Failed to render profile', error())
              return <p class="ipe-analytics-profile__note">{$('profile.error')}</p>
            }}
          >
            <Report ctx={props.ctx} data={d()} dashUrl={props.dashUrl} $={$} />
          </Errored>
        )}
      </Show>
    </div>
  )
}

function Report(props: { ctx: InPageEdit; data: ProfileData; dashUrl: string; $: Translate }) {
  const { $, data } = props
  const locale = props.ctx.i18n.language
  const number = new Intl.NumberFormat(locale)
  const today = startOfDay(new Date())
  const { days, hourOfDay } = localize(data.hours)
  const yearAgo = today.getTime() - 364 * DAY_MS
  let activeDays = 0
  for (const key of days.keys()) {
    const [y, m, d] = key.split('-').map(Number)
    if (new Date(y!, m! - 1, d!).getTime() >= yearAgo) activeDays++
  }
  const peak = hourOfDay.indexOf(Math.max(...hourOfDay))
  const title = data.total >= MIN_USES_FOR_TITLE ? periodOf(peak).key : undefined

  const tiles = [
    data.firstAt && {
      value: new Date(data.firstAt * 1000).toLocaleDateString(locale),
      label: $('profile.firstUse'),
    },
    { value: number.format(data.total), label: $('profile.total') },
    { value: number.format(activeDays), label: $('profile.activeDays') },
    { value: $('profile.daysValue', { n: streaks(days, today) }), label: $('profile.streak') },
    data.rank30d && {
      value: `#${data.rank30d.rank}`,
      label: $('profile.rank'),
    },
  ].filter(Boolean) as { value: string; label: string }[]

  return (
    <>
      <div class="ipe-analytics-tiles">
        <For each={tiles}>
          {(tile, i) => (
            <div class="ipe-analytics-tile" style={{ '--tile': `var(--ipe-viz-${i() + 1})` }}>
              <div class="ipe-analytics-tile__value">{tile.value}</div>
              <div class="ipe-analytics-tile__label">{tile.label}</div>
            </div>
          )}
        </For>
      </div>

      <section class="ipe-analytics-card">
        <h4>{$('profile.heatmap')}</h4>
        <Heatmap days={days} today={today} locale={locale} $={$} />
      </section>

      <div class="ipe-analytics-row">
        <section class="ipe-analytics-card">
          <h4>{$('profile.features')}</h4>
          <Donut features={data.features} number={number} $={$} />
        </section>
        <section class="ipe-analytics-card">
          <h4>{$('profile.pages')}</h4>
          <TopPages ctx={props.ctx} pages={data.pages.slice(0, 5)} number={number} $={$} />
        </section>
      </div>

      <section class="ipe-analytics-card">
        <h4>
          {$('profile.hours')}
          <Show when={title}>
            <span class={`ipe-analytics-badge is-${title}`}>{$(`profile.title.${title}`)}</span>
          </Show>
        </h4>
        <Hours hourOfDay={hourOfDay} $={$} />
        <ul class="ipe-analytics-legend is-inline">
          <For each={PERIODS}>
            {(p) => (
              <li>
                <i class={`is-${p.key}`} />
                <span>{$(`profile.period.${p.key}`, { from: p.from, to: p.to })}</span>
              </li>
            )}
          </For>
        </ul>
      </section>

      <div class="ipe-analytics-footer">
        <p class="ipe-analytics-profile__note">
          {$('profile.updated', {
            time: new Date(data.updatedAt * 1000).toLocaleTimeString(locale, {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })}
        </p>
        <a
          href={props.dashUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="ipe-modal-btn ipe-is-default"
        >
          {$('profile.dashboard')}
        </a>
      </div>
    </>
  )
}

const CELL = 11
const STEP = 14

function Heatmap(props: { days: Map<string, number>; today: Date; locale: string; $: Translate }) {
  const { days, today } = props
  // 53 columns of weeks, Sunday on top, ending with this week
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - today.getDay() - 52 * 7
  )
  const counts = [...days.values()].sort((a, b) => a - b)
  // Quartiles of the active days, so one huge day does not wash out the rest
  const cut = [0.25, 0.5, 0.75].map((q) => counts[Math.floor((counts.length - 1) * q)] ?? 0)
  const level = (n: number) =>
    n <= 0 ? 0 : n <= cut[0]! ? 1 : n <= cut[1]! ? 2 : n <= cut[2]! ? 3 : 4
  const month = new Intl.DateTimeFormat(props.locale, { month: 'short' })
  const dateFormat = new Intl.DateTimeFormat(props.locale, { dateStyle: 'medium' })
  const cells: { x: number; y: number; level: number; label: string }[] = []
  const months: { x: number; label: string }[] = []
  for (let week = 0; week < 53; week++) {
    for (let weekday = 0; weekday < 7; weekday++) {
      const date = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + week * 7 + weekday
      )
      if (date > today) break
      if (date.getDate() === 1 && week < 52)
        months.push({ x: week * STEP, label: month.format(date) })
      const n = days.get(dayKey(date)) ?? 0
      cells.push({
        x: week * STEP,
        y: 16 + weekday * STEP,
        level: level(n),
        label: props.$('profile.dayTooltip', { date: dateFormat.format(date), n }),
      })
    }
  }
  return (
    <div class="ipe-analytics-heatmap">
      <div
        class="ipe-analytics-heatmap__scroll"
        ref={(el) => queueMicrotask(() => (el.scrollLeft = el.scrollWidth))}
      >
        <svg
          viewBox={`0 0 ${53 * STEP} ${16 + 7 * STEP}`}
          role="img"
          aria-label={props.$('profile.heatmap')}
        >
          <For each={months}>
            {(m) => (
              <text x={m.x} y="10" class="ipe-analytics-axis">
                {m.label}
              </text>
            )}
          </For>
          <For each={cells}>
            {(c) => (
              <rect x={c.x} y={c.y} width={CELL} height={CELL} rx="3" class={`is-l${c.level}`}>
                <title>{c.label}</title>
              </rect>
            )}
          </For>
        </svg>
      </div>
      <div class="ipe-analytics-heatmap__legend">
        <span>{props.$('profile.less')}</span>
        <For each={[0, 1, 2, 3, 4]}>
          {(l) => (
            <svg width={CELL} height={CELL} aria-hidden="true">
              <rect width={CELL} height={CELL} rx="3" class={`is-l${l}`} />
            </svg>
          )}
        </For>
        <span>{props.$('profile.more')}</span>
      </div>
    </div>
  )
}

function Donut(props: {
  features: Record<string, number>
  number: Intl.NumberFormat
  $: Translate
}) {
  const slices = createMemo(() => {
    const bySlot = new Map<string, number>()
    for (const [feature, count] of Object.entries(props.features)) {
      const key = FEATURE_SLOTS.includes(feature) ? feature : 'other'
      bySlot.set(key, (bySlot.get(key) ?? 0) + count)
    }
    // Largest first; the color still follows the feature, never the rank
    return [...bySlot]
      .map(([key, count]) => ({
        key,
        count,
        color:
          key === 'other'
            ? 'var(--ipe-viz-other)'
            : `var(--ipe-viz-${FEATURE_SLOTS.indexOf(key) + 1})`,
      }))
      .sort((a, b) => (a.key === 'other' ? 1 : b.key === 'other' ? -1 : b.count - a.count))
  })
  const total = () => slices().reduce((sum, s) => sum + s.count, 0)
  const R = 52
  const C = 2 * Math.PI * R
  const name = (key: string) => props.$(`profile.feature.${key}`)
  const percent = (n: number) => `${Math.round((n / total()) * 100)}%`
  let offset = 0
  return (
    <div class="ipe-analytics-donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={props.$('profile.features')}>
        <g transform="rotate(-90 70 70)">
          <For each={slices()}>
            {(s) => {
              const length = (s.count / total()) * C
              const dash = `${Math.max(length - 2, 0.5)} ${C}`
              const at = offset
              offset += length
              return (
                <circle
                  cx="70"
                  cy="70"
                  r={R}
                  fill="none"
                  stroke={s.color}
                  stroke-width="20"
                  stroke-dasharray={dash}
                  stroke-dashoffset={-at}
                >
                  <title>{`${name(s.key)}: ${props.number.format(s.count)} (${percent(s.count)})`}</title>
                </circle>
              )
            }}
          </For>
        </g>
        <text x="70" y="66" class="ipe-analytics-donut__value">
          {percent(slices()[0]?.count ?? 0)}
        </text>
        <text x="70" y="84" class="ipe-analytics-donut__label">
          {name(slices()[0]?.key ?? 'other')}
        </text>
      </svg>
      <ul class="ipe-analytics-legend">
        <For each={slices()}>
          {(s) => (
            <li>
              <i style={{ background: s.color }} />
              <span>{name(s.key)}</span>
              <b>{props.number.format(s.count)}</b>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}

function TopPages(props: {
  ctx: InPageEdit
  pages: { name: string; count: number }[]
  number: Intl.NumberFormat
  $: Translate
}) {
  const max = Math.max(1, ...props.pages.map((p) => p.count))
  return (
    <Show
      when={props.pages.length}
      fallback={<p class="ipe-analytics-profile__note">{props.$('profile.noPages')}</p>}
    >
      <ol class="ipe-analytics-pages">
        <For each={props.pages}>
          {(page) => (
            <li style={{ '--share': `${(page.count / max) * 100}%` }}>
              <a href={props.ctx.getUrl(page.name)} target="_blank" rel="noopener">
                {page.name}
              </a>
              <b>{props.number.format(page.count)}</b>
            </li>
          )}
        </For>
      </ol>
    </Show>
  )
}

function Hours(props: { hourOfDay: number[]; $: Translate }) {
  const max = Math.max(1, ...props.hourOfDay)
  const H = 90
  const W = 24 * 16
  return (
    <svg
      class="ipe-analytics-hours"
      viewBox={`0 0 ${W} ${H + 18}`}
      role="img"
      aria-label={props.$('profile.hours')}
    >
      <line x1="0" x2={W} y1={H} y2={H} class="ipe-analytics-baseline" />
      <For each={props.hourOfDay}>
        {(n, hour) => {
          const h = n ? Math.max((n / max) * (H - 4), 3) : 0
          return (
            <g>
              <rect
                x={hour() * 16 + 2}
                y={H - h}
                width="12"
                height={h}
                rx="3"
                class={`is-${periodOf(hour()).key}`}
              />
              {/* A taller invisible target than the bar, so short bars still show their tooltip */}
              <rect x={hour() * 16} y="0" width="16" height={H} fill="transparent">
                <title>{props.$('profile.hourTooltip', { hour: hour(), n })}</title>
              </rect>
            </g>
          )
        }}
      </For>
      <For each={[0, 6, 12, 18, 23]}>
        {(hour) => (
          <text x={hour * 16 + 8} y={H + 14} class="ipe-analytics-axis" text-anchor="middle">
            {hour}
          </text>
        )}
      </For>
    </svg>
  )
}
