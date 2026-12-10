import { Schema, type InPageEdit } from '@inpageedit/engine'
import { render } from '@solidjs/web'
import { IconBugFilled } from '../../ui/icons'

/**
 * Developer aid for dev builds: a toolbox button showing the wiki metadata and the current
 * page as the engine sees them, and a simulated slow network (settings → Debug) so loading and
 * pending states can be seen. Strings are not translated on purpose; never ship it.
 */
export class DebugPlugin {
  static inject = ['toolbox', 'modal', 'wiki', 'currentPage', 'preferences']

  constructor(public ctx: InPageEdit) {
    const prefs = ctx.preferences.define('debug', {
      schema: Schema.object({
        latency: Schema.number().min(0).default(0),
      }),
      form: {
        category: 'debug',
        title: 'Network',
        fields: [
          {
            key: 'latency',
            type: 'number',
            label: 'Simulated latency (ms)',
            help: 'Every fetch waits a random time up to this; 0 turns it off.',
          },
        ],
      },
    })
    // IPE looks fetch up per request (providers/api.ts, market/npm.ts), so a wrapper installed
    // after startup still slows every request; it is taken off with the plugin
    ctx.effect(() => {
      const inner = globalThis.fetch
      const slow: typeof fetch = async (input, init) => {
        const max = prefs.get('latency')
        if (max > 0) await new Promise((resolve) => setTimeout(resolve, Math.random() * max))
        return inner(input, init)
      }
      globalThis.fetch = slow
      return () => {
        if (globalThis.fetch === slow) globalThis.fetch = inner
      }
    })

    ctx.toolbox.addButton({
      id: '_debug',
      icon: () => <IconBugFilled />,
      tooltip: 'Debug',
      group: 'group2',
      onClick: () => this.showModal(),
    })
  }

  showModal() {
    const { wiki, currentPage } = this.ctx
    const sections: [string, unknown][] = [
      ['Site Metadata', wiki.siteInfo],
      ['User Info', wiki.userInfo],
      [
        'Current Page',
        {
          title: currentPage.wikiTitle?.getPrefixedText() ?? null,
          namespace: currentPage.wikiTitle?.getNamespaceId() ?? null,
          action: currentPage.action,
          oldRevisionId: currentPage.oldRevisionId,
          url: currentPage.url.href,
          pageContext: currentPage.pageContext,
        },
      ],
    ]
    const content = document.createElement('div')
    const dispose = render(
      () =>
        sections.map(([title, data]) => [
          <h2>{title}</h2>,
          <pre style={{ 'max-height': '20em', overflow: 'auto' }}>
            {JSON.stringify(data, null, 2)}
          </pre>,
        ]),
      content
    )
    const modal = this.ctx.modal.createObject({ title: 'Debug Info', content }).init()
    modal.on(modal.Event.Destroy, () => void dispose())
    return modal.show()
  }
}

export default DebugPlugin
