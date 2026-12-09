import { For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { FileThumb } from './FileCard'
import { IconArrowLeft } from './icons'
import './FileDetail.scss'

export interface FileDetailFact {
  label: string
  value: JSX.Element
}

/**
 * One wiki file (`.ipe-file-detail`): the picture on a stage (click to view it full size), name,
 * facts, then `children` (insert and copy) and the lesser `more` actions. With `onBack` it heads
 * a back button, for a list that shows the details in its own place.
 */
export function FileDetail(props: {
  name: string
  thumb?: string
  alt?: string
  facts: FileDetailFact[]
  enlargeLabel: string
  onEnlarge?: () => void
  back?: { label: string; onClick: () => void }
  children?: JSX.Element
  /** Links and buttons, each with an icon then its label */
  more?: JSX.Element
}) {
  return (
    <div class="ipe-file-detail">
      <Show when={props.back}>
        {(back) => (
          <button type="button" class="ipe-file-detail__back" onClick={() => back().onClick()}>
            <IconArrowLeft />
            {back().label}
          </button>
        )}
      </Show>
      <button
        type="button"
        class="ipe-file-detail__stage"
        title={props.enlargeLabel}
        aria-label={props.enlargeLabel}
        disabled={!props.onEnlarge}
        onClick={() => props.onEnlarge?.()}
      >
        <FileThumb name={props.name} src={props.thumb} alt={props.alt ?? props.name} />
      </button>
      <strong class="ipe-file-detail__name">{props.name}</strong>
      <Show when={props.facts.length}>
        <dl class="ipe-file-detail__facts">
          <For each={props.facts}>
            {(fact) => (
              <>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </>
            )}
          </For>
        </dl>
      </Show>
      {props.children}
      <Show when={props.more}>
        <div class="ipe-file-detail__more">{props.more}</div>
      </Show>
    </div>
  )
}
