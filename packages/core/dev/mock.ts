import { MockWiki, MOCK_ENDPOINT } from '../../engine/src/__test__/utils/mockWiki'
import { MOCK_USER_INFO } from '../../engine/src/__test__/utils/constants'

/**
 * Turn the current page into a fake MediaWiki page: an RLCONF for "Example" and an in-memory
 * API answering on the mock endpoint. Call before loading the autoloader.
 */
export function setupMockWiki() {
  const wiki = new MockWiki()
  wiki.write(
    'Example',
    'This is a simulated page. Feel free to save: nothing leaves your browser.\n\n== History ==\nSome history.\n\n== Usage ==\nSome usage.\n'
  )
  const endpoint = new URL(MOCK_ENDPOINT)
  window.RLCONF = {
    wgServer: endpoint.origin,
    wgScriptPath: '/w',
    wgArticlePath: '/wiki/$1',
    wgPageName: 'Example',
    wgNamespaceNumber: 0,
    wgArticleId: 1,
    wgRevisionId: 100,
    wgCurRevisionId: 100,
    wgAction: 'view',
    wgIsArticle: true,
    wgIsMainPage: false,
    wgUserId: MOCK_USER_INFO.id,
    wgUserName: MOCK_USER_INFO.name,
    wgUserLanguage: 'zh-cn',
    wgContentLanguage: 'zh',
  }
  const realFetch = window.fetch.bind(window)
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    return url.startsWith(MOCK_ENDPOINT) ? wiki.fetch(input, init) : realFetch(input, init)
  }
  return wiki
}
