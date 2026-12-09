import { createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import './FileCard.scss'

/** `1.5 MB`-style size in the user's locale */
export function formatFileSize(size = 0) {
  size = Number(size)
  if (!Number.isFinite(size) || size < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index++
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(size)} ${units[index]}`
}

export type FileCardTone = 'muted' | 'primary' | 'success' | 'warning' | 'danger'

const IconFile = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="currentColor"
    class="ipe-icon"
  >
    <path d="M12 2l.117 .007a1 1 0 0 1 .876 .876l.007 .117v4l.005 .15a2 2 0 0 0 1.838 1.844l.157 .006h4l.117 .007a1 1 0 0 1 .876 .876l.007 .117v9a3 3 0 0 1 -2.824 2.995l-.176 .005h-10a3 3 0 0 1 -2.995 -2.824l-.005 -.176v-14a3 3 0 0 1 2.824 -2.995l.176 -.005h5z" />
    <path d="M19 7h-4l-.001 -4.001z" />
  </svg>
)

/** File icon with the extension of `name`, for files without a picture */
export function FileTypeIcon(props: { name: string }) {
  return (
    <span class="ipe-file-type-icon">
      <IconFile />
      <small>{props.name.includes('.') ? props.name.split('.').pop()!.toUpperCase() : ''}</small>
    </span>
  )
}

/** The picture at `src`, or the type icon when there is none or the browser cannot decode it */
export function FileThumb(props: { name: string; src?: string; alt?: string; lazy?: boolean }) {
  const [broken, setBroken] = createSignal<string>()
  return (
    <Show when={props.src && props.src !== broken()} fallback={<FileTypeIcon name={props.name} />}>
      <img
        src={props.src}
        alt={props.alt ?? ''}
        loading={props.lazy ? 'lazy' : undefined}
        draggable={false}
        onError={() => setBroken(props.src)}
      />
    </Show>
  )
}

/** Grid of `FileCard`s (`.ipe-file-grid`) */
export function FileGrid(props: { children?: JSX.Element; class?: string }) {
  return <ul class={['ipe-file-grid', props.class]}>{props.children}</ul>
}

/**
 * A file in a `FileGrid` (`.ipe-file-card`): thumbnail, name, badge. `corner` (top left) shows on
 * hover and while selected; `actions` (top right, `FileCardAction`s) show on hover.
 */
export function FileCard(props: {
  name: string
  /** Picture for the thumbnail; files without one show their type icon */
  thumb?: string
  /** Tooltip; default the name */
  title?: string
  badge?: { label: string; tone?: FileCardTone }
  /** Small line under the name */
  meta?: JSX.Element
  selected?: boolean
  /** Border colour, e.g. `warning` for a file that needs attention */
  tone?: FileCardTone
  /** Faded: done or out of play */
  dimmed?: boolean
  corner?: JSX.Element
  actions?: JSX.Element
  onClick?: (e: MouseEvent) => void
  class?: string
}) {
  return (
    <li
      class={[
        'ipe-file-card',
        props.class,
        {
          'ipe-is-selected': props.selected,
          'ipe-is-dimmed': props.dimmed,
          'ipe-is-clickable': !!props.onClick,
        },
      ]}
      data-tone={props.tone}
      title={props.title ?? props.name}
      onClick={(e) => props.onClick?.(e)}
    >
      <div class="ipe-file-card__thumb">
        <FileThumb name={props.name} src={props.thumb} lazy />
      </div>
      <Show when={props.corner}>
        <div class="ipe-file-card__corner">{props.corner}</div>
      </Show>
      <Show when={props.actions}>
        <div class="ipe-file-card__actions">{props.actions}</div>
      </Show>
      <div class="ipe-file-card__name">{props.name}</div>
      <Show when={props.meta}>
        <div class="ipe-file-card__meta">{props.meta}</div>
      </Show>
      <Show when={props.badge}>
        {(badge) => (
          <span class="ipe-file-card__badge" data-tone={badge().tone ?? 'muted'}>
            {badge().label}
          </span>
        )}
      </Show>
    </li>
  )
}

/** Round icon button on a `FileCard`; its click does not reach the card */
export function FileCardAction(props: {
  label: string
  onClick: (e: MouseEvent) => void
  children: JSX.Element
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      class={['ipe-file-card__action', { 'ipe-is-danger': props.danger }]}
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={(e) => {
        e.stopPropagation()
        props.onClick(e)
      }}
    >
      {props.children}
    </button>
  )
}

/** Dashed card at the end of a `FileGrid` that adds files */
export function FileCardAdd(props: {
  label: JSX.Element
  icon?: JSX.Element
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <li
      class="ipe-file-card ipe-file-card--add"
      role="button"
      tabindex={props.disabled ? -1 : 0}
      aria-disabled={String(!!props.disabled) as 'true' | 'false'}
      onClick={() => !props.disabled && props.onClick()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !props.disabled) {
          e.preventDefault()
          props.onClick()
        }
      }}
    >
      {props.icon}
      <span>{props.label}</span>
    </li>
  )
}
