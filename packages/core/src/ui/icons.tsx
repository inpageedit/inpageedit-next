import type { JSX } from '@solidjs/web'

/** Tabler outline icon (https://tabler.io/icons), drawn from its path list. */
function tabler(name: string, paths: string[]) {
  return (props: { class?: string; style?: JSX.CSSProperties }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={['ipe-icon', 'icon-tabler', `icon-tabler-${name}`, props.class]}
      style={props.style}
    >
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      {paths.map((d) => (
        <path d={d} />
      ))}
    </svg>
  )
}

export const IconEdit = tabler('edit', [
  'M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1',
  'M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415z',
  'M16 5l3 3',
])
export const IconQuickEdit = tabler('pencil-bolt', [
  'M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4',
  'M13.5 6.5l4 4',
  'M19 16l-2 3h4l-2 3',
])
export const IconQuickDiff = tabler('file-diff', [
  'M14 3v4a1 1 0 0 0 1 1h4',
  'M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z',
  'M12 10l0 4',
  'M10 12l4 0',
  'M10 17l4 0',
])
export const IconUpload = tabler('upload', [
  'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2',
  'M7 9l5 -5l5 5',
  'M12 4l0 12',
])
export const IconSwap = tabler('transfer', ['M20 10h-16l5.5 -6', 'M4 14h16l-5.5 6'])
export const IconPlus = tabler('plus', ['M12 5l0 14', 'M5 12l14 0'])
export const IconLock = tabler('lock', [
  'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z',
  'M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0',
  'M8 11v-4a4 4 0 1 1 8 0v4',
])
export const IconInfoCircle = tabler('info-circle', [
  'M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0',
  'M12 9h.01',
  'M11 12h1v4h1',
])
export const IconCircleCheck = tabler('circle-check', [
  'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
  'M9 12l2 2l4 -4',
])
export const IconAlertTriangle = tabler('alert-triangle', [
  'M12 9v4',
  'M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z',
  'M12 16h.01',
])
export const IconAlertCircle = tabler('alert-circle', [
  'M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0',
  'M12 8v4',
  'M12 16h.01',
])
