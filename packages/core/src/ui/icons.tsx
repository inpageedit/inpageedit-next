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
      class={['ipe-icon', `ipe-icon--${name}`, props.class]}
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
export const IconLayoutSidebarRight = tabler('layout-sidebar-right', [
  'M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z',
  'M15 4l0 16',
])
export const IconArrowLeft = tabler('arrow-left', ['M5 12l14 0', 'M5 12l6 6', 'M5 12l6 -6'])
export const IconX = tabler('x', ['M18 6l-12 12', 'M6 6l12 12'])
export const IconSwap = tabler('transfer', ['M20 10h-16l5.5 -6', 'M4 14h16l-5.5 6'])
export const IconPlus = tabler('plus', ['M12 5l0 14', 'M5 12l14 0'])
export const IconPuzzle = tabler('puzzle', [
  'M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1',
])
export const IconSettings = tabler('settings', [
  'M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065',
  'M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
])
export const IconRefresh = tabler('refresh', [
  'M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4',
  'M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4',
])
export const IconExternalLink = tabler('external-link', [
  'M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6',
  'M11 13l9 -9',
  'M15 4h5v5',
])
export const IconCopy = tabler('copy', [
  'M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z',
  'M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1',
])
export const IconTrash = tabler('trash', [
  'M4 7l16 0',
  'M10 11l0 6',
  'M14 11l0 6',
  'M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12',
  'M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3',
])
export const IconLock = tabler('lock', [
  'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z',
  'M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0',
  'M8 11v-4a4 4 0 1 1 8 0v4',
])
export const IconBan = tabler('ban', ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M5.7 5.7l12.6 12.6'])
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

/** Solid icon (Tabler filled, or drawn in the same grid), for the stamped toolbox buttons */
function filled(name: string, paths: string[], stroke?: string[]) {
  return (props: { class?: string; style?: JSX.CSSProperties }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      class={['ipe-icon', `ipe-icon--${name}`, props.class]}
      style={props.style}
    >
      {paths.map((d) => (
        <path d={d} />
      ))}
      {stroke?.map((d) => (
        <path d={d} fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" />
      ))}
    </svg>
  )
}

export const IconEditFilled = filled('edit-filled', [
  'M12.085 6.5l5.415 5.415l-8.793 8.792a1 1 0 0 1 -.707 .293h-4a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 .293 -.707zm5.406 -2.698a3.828 3.828 0 0 1 1.716 6.405l-.292 .293l-5.415 -5.415l.293 -.292a3.83 3.83 0 0 1 3.698 -.991',
])
/** A text field split by an I-beam: rename / move */
export const IconMoveFilled = filled(
  'move-filled',
  [
    'M6 6.5h-1.5a2.5 2.5 0 0 0 -2.5 2.5v6a2.5 2.5 0 0 0 2.5 2.5h1.5z',
    'M12 6.5h7.5a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1 -2.5 2.5h-7.5z',
  ],
  ['M12 4a3 3 0 0 0 -3 3v10a3 3 0 0 0 3 3', 'M6 4a3 3 0 0 1 3 3v10a3 3 0 0 1 -3 3']
)
export const IconRedirectFilled = filled('redirect-filled', [
  'M17 22h-10a3 3 0 0 1 -3 -3v-14a3 3 0 0 1 3 -3h6v5a2 2 0 0 0 2 2h5v10a3 3 0 0 1 -3 3zm-2 -19.414l4.414 4.414h-4.414v-4.414zm-2.414 11.414h-3.586a1 1 0 0 0 0 2h3.586l-.793 .793a1 1 0 0 0 1.414 1.414l2.497 -2.497a1.006 1.006 0 0 0 .031 -.032a.997 .997 0 0 0 0 -1.356a1.006 1.006 0 0 0 -.031 -.032l-2.497 -2.497a1 1 0 0 0 -1.414 1.414l.793 .793z',
])
/** The outline upload glyph (arrow over a tray), made solid */
export const IconUploadFilled = filled('upload-filled', [
  'M12 2.6a1.4 1.4 0 0 1 1 .42l4.6 4.6a1.4 1.4 0 0 1 -1 2.38h-2.6v4.6a2 2 0 0 1 -4 0v-4.6h-2.6a1.4 1.4 0 0 1 -1 -2.38l4.6 -4.6a1.4 1.4 0 0 1 1 -.42z',
  'M4 14.5a1.5 1.5 0 0 1 1.5 1.5v1.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1 -1v-1.5a1.5 1.5 0 0 1 3 0v1.5a4 4 0 0 1 -4 4h-11a4 4 0 0 1 -4 -4v-1.5a1.5 1.5 0 0 1 1.5 -1.5z',
])
export const IconSettingsFilled = filled('settings-filled', [
  'M14.647 4.081a.724 .724 0 0 0 1.08 .448c2.439 -1.485 5.23 1.305 3.745 3.744a.724 .724 0 0 0 .447 1.08c2.775 .673 2.775 4.62 0 5.294a.724 .724 0 0 0 -.448 1.08c1.485 2.439 -1.305 5.23 -3.744 3.745a.724 .724 0 0 0 -1.08 .447c-.673 2.775 -4.62 2.775 -5.294 0a.724 .724 0 0 0 -1.08 -.448c-2.439 1.485 -5.23 -1.305 -3.745 -3.744a.724 .724 0 0 0 -.447 -1.08c-2.775 -.673 -2.775 -4.62 0 -5.294a.724 .724 0 0 0 .448 -1.08c-1.485 -2.439 1.305 -5.23 3.744 -3.745a.722 .722 0 0 0 1.08 -.447c.673 -2.775 4.62 -2.775 5.294 0zm-2.647 4.919a3 3 0 1 0 0 6a3 3 0 0 0 0 -6',
])
export const IconBugFilled = filled('bug-filled', [
  'M12 4a4 4 0 0 1 3.995 3.8l.005 .2a1 1 0 0 1 .428 .096l3.033 -1.938a1 1 0 1 1 1.078 1.684l-3.015 1.931a7.17 7.17 0 0 1 .476 2.227h3a1 1 0 0 1 0 2h-3v1a6.01 6.01 0 0 1 -.195 1.525l2.708 1.616a1 1 0 1 1 -1.026 1.718l-2.514 -1.501a6.002 6.002 0 0 1 -3.973 2.56v-5.918a1 1 0 0 0 -2 0v5.917a6.002 6.002 0 0 1 -3.973 -2.56l-2.514 1.503a1 1 0 1 1 -1.026 -1.718l2.708 -1.616a6.01 6.01 0 0 1 -.195 -1.526v-1h-3a1 1 0 0 1 0 -2h3.001v-.055a7 7 0 0 1 .474 -2.173l-3.014 -1.93a1 1 0 1 1 1.078 -1.684l3.032 1.939l.024 -.012l.068 -.027l.019 -.005l.016 -.006l.032 -.008l.04 -.013l.034 -.007l.034 -.004l.045 -.008l.015 -.001l.015 -.002l.087 -.004a4 4 0 0 1 4 -4zm0 2a2 2 0 0 0 -2 2h4a2 2 0 0 0 -2 -2z',
])
