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
 * Loads scripts and stylesheets for the calling plugin. A stylesheet is removed when the last
 * plugin that loaded it is disposed; plugins do not unload resources themselves.
 */
export class ResourceLoaderService extends Service {
  private readonly users = new Map<string, number>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'resourceLoader', true)
  }

  private anchor() {
    let meta = document.querySelector('meta[name="ipe-styles"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'ipe-styles')
      document.head.prepend(meta)
    }
    return meta
  }

  private track(key: string, el: Element) {
    this.ctx.effect(() => {
      this.users.set(key, (this.users.get(key) ?? 0) + 1)
      return () => {
        const left = (this.users.get(key) ?? 1) - 1
        if (left > 0) return void this.users.set(key, left)
        this.users.delete(key)
        el.remove()
      }
    })
  }

  loadStyle(href: string, attrs?: Attrs): Promise<HTMLLinkElement> {
    const key = `style:${href}`
    let link = document.querySelector<HTMLLinkElement>(`link[data-ipe="${CSS.escape(key)}"]`)
    const loaded = !!link
    if (!link) {
      link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      link.dataset.ipe = key
      applyAttrs(link, attrs)
      this.anchor().before(link)
    }
    this.track(key, link)
    if (loaded) return Promise.resolve(link)
    const el = link
    return new Promise((resolve, reject) => {
      el.onload = () => resolve(el)
      el.onerror = (e) => reject(e)
    })
  }

  /** Scripts cannot be unloaded once run; the element is kept for de-duplication. */
  loadScript(src: string, attrs?: Attrs): Promise<HTMLScriptElement> {
    const key = `script:${src}`
    const existed = document.querySelector<HTMLScriptElement>(
      `script[data-ipe="${CSS.escape(key)}"]`
    )
    if (existed) return Promise.resolve(existed)
    return new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.dataset.ipe = key
      applyAttrs(script, attrs)
      script.onload = () => resolve(script)
      script.onerror = (e) => reject(e)
      document.head.append(script)
    })
  }
}
