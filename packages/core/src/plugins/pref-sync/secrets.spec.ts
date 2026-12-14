// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { Schema } from '@inpageedit/engine'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('keeps secret fields out of the public user page and lock code', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    ipe.preferences.define('demo', {
      schema: Schema.object({
        token: Schema.string().default(''),
        color: Schema.string().default(''),
      }),
      form: {
        fields: [
          { key: 'token', type: 'secret', label: 'Token' },
          { key: 'color', type: 'text', label: 'Color' },
        ],
      },
    })
    await ipe.preferences.set('demo', 'token', 's3cret')
    await ipe.preferences.set('demo', 'color', 'red')

    expect(JSON.parse(ipe.prefSync.exportJSON())['demo.token']).toBe('s3cret')
    expect(ipe.prefSync.lockCode()).toContain('red')
    expect(ipe.prefSync.lockCode()).not.toContain('s3cret')

    const title = await ipe.prefSync.exportToUserPage()
    const page = await ipe.wikiPage.newFromTitle(title.getPrefixedText())
    const saved = JSON.parse(page.revisions[0].content)
    expect(saved['demo.color']).toBe('red')
    expect(saved).not.toHaveProperty(['demo.token'])
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
