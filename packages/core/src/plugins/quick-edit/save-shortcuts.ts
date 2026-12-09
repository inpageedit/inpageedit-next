import { onKeyCombo } from '../../utils/key-combo'

export function bindSaveShortcuts(
  target: HTMLElement,
  save: string,
  saveMinor: string,
  submit: (asMinor: boolean) => void
) {
  const offSave = onKeyCombo(target, save, () => submit(false))
  // Preview and diff register their shortcuts after Quick Edit, but must still take precedence.
  const offSaveMinor = onKeyCombo(target, saveMinor, () => submit(true), { fallback: true })

  return () => {
    offSave()
    offSaveMinor()
  }
}
