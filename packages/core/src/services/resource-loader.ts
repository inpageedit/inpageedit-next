import { Service, type InPageEdit } from '@inpageedit/engine'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    resourceLoader: ResourceLoaderService
  }
}

type Attrs = Record<string, string | boolean | null | undefined>

function applyAttrs(el: Element, attrs?: Attrs) {
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) el.removeAttribute(key)
    else el.setAttribute(key, value === true ? '' : value)
  }
}

/**
 * IPE's style slot is everything before this marker, at the top of <head>: stylesheets go in in
 * load order (core's own first, then market plugins'), and site CSS after the slot beats them all.
 */
export function styleSlotAnchor(): Element {
  let meta = document.querySelector('meta[name="ipe-styles"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('name', 'ipe-styles')
    document.head.prepend(meta)
  }
  return meta
}

/**
 * Loads scripts and stylesheets for the calling plugin. A stylesheet is removed when the last
 * plugin that loaded it is disposed; plugins do not unload resources themselves.
 */
export class ResourceLoaderService extends Service {
  private readonly users = new Map<string, number>()
  /** One promise per resource: a second caller waits for the same load instead of resolving early */
  private readonly loading = new Map<string, Promise<Element>>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'resourceLoader', true)
  }

  private track(key: string, el: Element) {
    this.ctx.effect(() => {
      this.users.set(key, (this.users.get(key) ?? 0) + 1)
      return () => {
        const left = (this.users.get(key) ?? 1) - 1
        if (left > 0) return void this.users.set(key, left)
        this.users.delete(key)
        this.loading.delete(key)
        el.remove()
      }
    })
  }

  loadStyle(href: string, attrs?: Attrs): Promise<HTMLLinkElement> {
    const key = `style:${href}`
    let link = document.querySelector<HTMLLinkElement>(`link[data-ipe="${CSS.escape(key)}"]`)
    if (!link) {
      const el = (link = document.createElement('link'))
      el.rel = 'stylesheet'
      el.href = href
      el.dataset.ipe = key
      applyAttrs(el, attrs)
      this.loading.set(
        key,
        new Promise((resolve, reject) => {
          el.onload = () => resolve(el)
          el.onerror = (e) => reject(e)
        })
      )
      styleSlotAnchor().before(el)
    }
    this.track(key, link)
    // No entry: the element came from an earlier IPE instance and has loaded long ago
    return (this.loading.get(key) as Promise<HTMLLinkElement> | undefined) ?? Promise.resolve(link)
  }

  /** Scripts cannot be unloaded once run; the element is kept for de-duplication. */
  loadScript(src: string, attrs?: Attrs): Promise<HTMLScriptElement> {
    const key = `script:${src}`
    const pending = this.loading.get(key)
    if (pending) return pending as Promise<HTMLScriptElement>
    const existed = document.querySelector<HTMLScriptElement>(
      `script[data-ipe="${CSS.escape(key)}"]`
    )
    if (existed) return Promise.resolve(existed)
    const promise = new Promise<HTMLScriptElement>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.dataset.ipe = key
      applyAttrs(script, attrs)
      script.onload = () => resolve(script)
      // Drop the failed element and the record, so the next call tries again
      script.onerror = (e) => {
        script.remove()
        this.loading.delete(key)
        reject(e)
      }
      document.head.append(script)
    })
    this.loading.set(key, promise)
    return promise
  }
}
