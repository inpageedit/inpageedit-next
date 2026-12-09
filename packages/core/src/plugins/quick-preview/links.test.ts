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

  it.each(['block', 'new-tab'] as const)(
    'keeps local encoded fragments inside the preview in %s mode',
    (behavior) => {
      const { root, link, click } = setup(behavior, '#%E8%84%9A%E6%B3%A8')
      const scroll = vi.fn()
      root.querySelector('p')!.scrollIntoView = scroll
      expect(click()).toBe(false)
      expect(scroll).toHaveBeenCalledOnce()
      expect(link.target).toBe('')
    }
  )

  it('does not fall through to a fragment outside the preview or override a handled click', () => {
    expect(setup('block', '#missing').click()).toBe(false)
    const { link, click } = setup('new-tab')
    link.addEventListener('click', (event) => event.preventDefault())
    expect(click()).toBe(false)
    expect(link.target).toBe('')
  })
})
