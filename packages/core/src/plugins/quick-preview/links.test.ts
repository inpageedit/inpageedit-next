import { describe, expect, it, vi } from 'vitest'
import { handlePreviewLinkClick } from './links'

function setup(behavior: 'block' | 'new-tab', href = '/wiki/Example') {
  const root = document.createElement('section')
  root.innerHTML = '<a><span>Link</span></a><button>Toggle</button><p id="脚注">Note</p>'
  const link = root.querySelector('a')!
  link.setAttribute('href', href)
  root.addEventListener('click', (event) => handlePreviewLinkClick(event, behavior))
  const activate = (element: Element, options?: MouseEventInit) =>
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }))
  const click = (options?: MouseEventInit) => activate(link.firstElementChild!, options)
  return { root, link, activate, click }
}

describe('preview link behavior', () => {
  it('blocks only normal link activation without changing or removing the URL', () => {
    const { root, link, activate, click } = setup('block')
    expect(click()).toBe(false)
    expect(link.getAttribute('href')).toBe('/wiki/Example')
    for (const options of [
      { button: 1 },
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
    ]) {
      expect(click(options)).toBe(true)
    }
    expect(activate(root.querySelector('button')!)).toBe(true)
  })

  it.each(['/wiki/Example', 'https://example.org/'])(
    'opens %s in a separate tab using native link behavior',
    (href) => {
      const { link, click } = setup('new-tab', href)
      link.rel = 'nofollow'
      expect(click()).toBe(true)
      expect(link.target).toBe('_blank')
      expect(link.relList.contains('noopener')).toBe(true)
      expect(link.relList.contains('nofollow')).toBe(true)
      expect(link.getAttribute('href')).toBe(href)
    }
  )

  it('blocks empty destinations and defaults to blocking unrecognized settings', () => {
    for (const href of ['', '#', ' # ']) {
      const { link, click } = setup('new-tab', href)
      expect(click()).toBe(false)
      expect(link.target).toBe('')
    }
    const { click } = setup('invalid' as 'block')
    expect(click()).toBe(false)
  })

  it('applies the same rules to modern and legacy inline SVG links', () => {
    const { root, activate } = setup('block')
    root.insertAdjacentHTML('beforeend', '<svg><a><text>SVG link</text></a></svg>')
    const svgLink = root.querySelector('svg a')!
    const text = svgLink.firstElementChild!
    svgLink.setAttribute('href', '/wiki/Modern')
    expect(activate(text)).toBe(false)
    expect(activate(text, { ctrlKey: true })).toBe(true)
    const preview = setup('new-tab')
    preview.root.querySelector('a')!.replaceWith(root.querySelector('svg')!)
    expect(preview.activate(text)).toBe(true)
    expect(svgLink.getAttribute('target')).toBe('_blank')
    expect(svgLink.getAttribute('href')).toBe('/wiki/Modern')

    svgLink.removeAttribute('href')
    svgLink.removeAttribute('target')
    svgLink.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '/wiki/Legacy')
    expect(preview.activate(text)).toBe(true)
    expect(svgLink.getAttribute('target')).toBe('_blank')
    expect(svgLink.getAttribute('rel')).toBe('noopener')
  })

  it.each(['block', 'new-tab'] as const)(
    'keeps local encoded fragments inside the preview in %s mode',
    (behavior) => {
      const { root, link, click } = setup(behavior, '#%E8%84%9A%E6%B3%A8')
      const scroll = vi.fn()
      const anchor = root.querySelector('p')!
      anchor.scrollIntoView = scroll
      document.body.append(root)
      try {
        link.focus()
        expect(click()).toBe(false)
        expect(scroll).toHaveBeenCalledOnce()
        expect(document.activeElement).toBe(anchor)
        expect(anchor.getAttribute('tabindex')).toBe('-1')
        link.focus()
        expect(anchor.hasAttribute('tabindex')).toBe(false)
        expect(link.target).toBe('')
      } finally {
        root.remove()
      }
    }
  )

  it('preserves a fragment target’s existing tabindex', () => {
    const { root, link, click } = setup('block', '#%E8%84%9A%E6%B3%A8')
    const anchor = root.querySelector('p')!
    anchor.tabIndex = -1
    document.body.append(root)
    try {
      expect(click()).toBe(false)
      expect(document.activeElement).toBe(anchor)
      link.focus()
      expect(anchor.getAttribute('tabindex')).toBe('-1')
    } finally {
      root.remove()
    }
  })

  it('does not fall through to a fragment outside the preview or override a handled click', () => {
    expect(setup('block', '#missing').click()).toBe(false)
    const { link, click } = setup('new-tab')
    link.addEventListener('click', (event) => event.preventDefault())
    expect(click()).toBe(false)
    expect(link.target).toBe('')
  })
})
