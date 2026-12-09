import type { InPageEdit } from '@inpageedit/engine'
import { render } from '@solidjs/web'
import { IconBugFilled } from '../../ui/icons'

/**
 * Developer aid for dev builds: a toolbox button showing the wiki metadata and the current
 * page as the engine sees them. Strings are not translated on purpose; never ship it.
 */
export class DebugPlugin {
  static inject = ['toolbox', 'modal', 'wiki', 'currentPage']

  constructor(public ctx: InPageEdit) {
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
