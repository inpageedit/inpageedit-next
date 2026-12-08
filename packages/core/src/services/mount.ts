import { Service, type InPageEdit } from '@inpageedit/engine'
import { render } from '@solidjs/web'
import type { JSX } from '@solidjs/web'

export type Mountable = Node | (() => JSX.Element)

declare module '@inpageedit/engine' {
  interface InPageEdit {
    dom: DomService
    /**
     * Insert DOM (or render a Solid component) into `parent`; it is removed when the
     * calling plugin is disposed. Returns a function that removes it earlier.
     */
    mount: DomService['mount']
  }
}

export type MountPosition = 'append' | 'prepend' | 'before' | 'after'

export class DomService extends Service {
  constructor(public ctx: InPageEdit) {
    super(ctx, 'dom', true)
    ctx.mixin('dom', ['mount'])
  }

  mount(parent: Element, content: Mountable, position: MountPosition = 'append'): () => void {
    return this.ctx.effect(() => {
      if (typeof content === 'function') {
        // Render into a fragment holder so the position semantics stay the same as for nodes.
        const holder = document.createElement('div')
        holder.style.display = 'contents'
        const dispose = render(content, holder)
        insert(parent, holder, position)
        return () => {
          dispose()
          holder.remove()
        }
      }
      // Inserting a DocumentFragment moves its children out and leaves it empty, so remember the
      // inserted nodes themselves; removing `content` would leave a fragment's children in place.
      const nodes =
        content instanceof DocumentFragment ? [...content.childNodes] : [content as ChildNode]
      insert(parent, content, position)
      return () => nodes.forEach((node) => node.remove())
    })
  }
}

function insert(parent: Element, node: Node, position: MountPosition) {
  if (position === 'append') parent.append(node)
  else if (position === 'prepend') parent.prepend(node)
  else if (position === 'before') parent.before(node)
  else parent.after(node)
}
