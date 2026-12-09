import { normalizeKeyCombos, onKeyCombo } from '../../utils/key-combo'

export function bindSaveShortcuts(
  target: HTMLElement,
  save: string,
  saveMinor: string,
  submit: (asMinor: boolean) => void
) {
  // Keep the existing save behavior for any combo assigned to both actions.
  const saveCombos = new Set(normalizeKeyCombos(save))
  const minorOnly = normalizeKeyCombos(saveMinor).filter((combo) => !saveCombos.has(combo))
  const offSave = onKeyCombo(target, save, () => submit(false))
  const offSaveMinor = onKeyCombo(target, minorOnly.join(','), () => submit(true))

  return () => {
    offSave()
    offSaveMinor()
  }
}
