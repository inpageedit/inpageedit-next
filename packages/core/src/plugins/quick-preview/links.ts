export function handlePreviewLinkClick(event: MouseEvent, behavior: 'block' | 'new-tab'): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return
  }

  const root = event.currentTarget
  const target = event.target
  if (!(root instanceof HTMLElement) || !(target instanceof Element)) return
  const link = target.closest<Element>('a')
  if (!(link instanceof HTMLAnchorElement || link instanceof SVGElement) || !root.contains(link)) {
    return
  }

  const rawHref =
    link.getAttribute('href') ??
    (link instanceof SVGElement
      ? link.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      : null)
  if (rawHref === null) return
  const href = rawHref.trim()
  if (href.startsWith('#') && href.length > 1) {
    const fragment = href.slice(1)
    let id = fragment
    try {
      id = decodeURIComponent(fragment)
    } catch {
      // An unescaped percent sign can be part of a literal id.
    }
    const anchor = Array.from(root.querySelectorAll('[id], a[name]')).find(
      (element) =>
        element.id === id ||
        element.id === fragment ||
        (element instanceof HTMLAnchorElement && (element.name === id || element.name === fragment))
    )
    if (anchor) {
      event.preventDefault()
      if (anchor instanceof HTMLElement || anchor instanceof SVGElement) focusFragment(anchor)
      anchor.scrollIntoView({ block: 'nearest' })
      return
    }
  }

  if (behavior !== 'new-tab' || href === '' || href === '#') {
    event.preventDefault()
    return
  }

  // Keep native link activation instead of opening a scripted popup.
  link.setAttribute('target', '_blank')
  const rel = link.getAttribute('rel') ?? ''
  if (!rel.toLowerCase().split(/\s+/).includes('noopener')) {
    link.setAttribute('rel', `${rel} noopener`.trim())
  }
}

function focusFragment(anchor: HTMLElement | SVGElement): void {
  // A heading or footnote is usually not focusable. Make it focusable without
  // adding it to the tab order, then let Tab continue from the destination.
  const temporaryTabIndex = anchor.tabIndex < 0 && !anchor.hasAttribute('tabindex')
  if (temporaryTabIndex) anchor.tabIndex = -1
  anchor.focus({ preventScroll: true })
  if (!temporaryTabIndex) return

  const cleanup = () => {
    if (anchor.getAttribute('tabindex') === '-1') anchor.removeAttribute('tabindex')
  }
  if (anchor.matches(':focus')) {
    anchor.addEventListener('blur', cleanup, { once: true })
  } else {
    cleanup()
  }
}
