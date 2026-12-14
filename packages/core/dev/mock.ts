import { MOCK_ENDPOINT } from '../../engine/src/__test__/utils/mockWiki'
import { MockDevWiki } from './mockDevWiki'
import { installMockMwGlobal } from './mockMwGlobal'
import { MockFileRepo } from '../../engine/src/__test__/utils/mockFileRepo'
import { MOCK_SITE_INFO, MOCK_USER_INFO } from '../../engine/src/__test__/utils/constants'

/**
 * Turn the current page into a fake MediaWiki page: `mw.config` for "Example" and `mw.hook` (see
 * mockMwGlobal), an RLQ that runs like it does once MediaWiki has loaded, and an in-memory API. The wiki claims this origin as its server (as a real wiki page would), so in-page links
 * and URLs resolve like on a wiki; API calls to `<origin>/w/api.php` go to the mock.
 * Call before loading the autoloader.
 */
export function setupMockWiki(options: { blankPage?: boolean } = {}) {
  const wiki = new MockDevWiki()
  wiki.write('MediaWiki:Common.js', '/* Site JavaScript: saving it asks for reauthentication */\n')
  wiki.write(
    'Example',
    'This is a simulated page. Feel free to save: nothing leaves your browser.\n\n== History ==\nSome history.\n\n== Usage ==\nSome usage.\n'
  )
  wiki.write(
    'Example',
    wiki.pages.get('Example')!.revisions.at(-1)!.content + '{{Notice}}\n[[File:Example.png]]\n'
  )
  wiki.write('Template:Notice', "'''Notice'''")
  wiki.usage.set('Example', {
    templates: ['Template:Notice'],
    images: ['File:Sample 1.svg', 'File:Sample 2.svg', 'File:Missing photo.jpg', 'File:Manual.pdf'],
  })
  wiki.backlinks.set('Example', [
    { title: 'Mainpage' },
    { title: 'Help:Editing' },
    { title: 'Sample', redirlinks: ['Sandbox', 'User:Example/Notes'] },
    { title: 'Template:Notice', ns: 10 },
    { title: 'Old example', redirlinks: [] },
  ])
  wiki.embeddedin.set('Example', ['Mainpage', 'User:Example/Dashboard'])
  const latest = wiki.pages.get('Example')!.revisions.at(-1)!.revid
  const origin = location.origin
  MOCK_SITE_INFO.general.server = origin
  MOCK_SITE_INFO.general.base = `${origin}/wiki/Mainpage`
  MOCK_SITE_INFO.general.scriptpath = '/w'
  MOCK_SITE_INFO.general.script = '/w/index.php'
  const pageEndpoint = `${origin}/w/api.php`
  // As on a real wiki, the site facts come from the startup module and the page facts from RLCONF;
  // only mw.config holds both, which is what IPE reads.
  const config: Record<string, unknown> = {
    wgServer: origin,
    wgScriptPath: '/w',
    wgArticlePath: '/wiki/$1',
    wgPageName: 'Example',
    wgNamespaceNumber: 0,
    wgArticleId: 1,
    wgRevisionId: latest,
    wgCurRevisionId: latest,
    wgAction: 'view',
    wgIsArticle: true,
    wgIsMainPage: false,
    wgUserId: MOCK_USER_INFO.id,
    wgUserName: MOCK_USER_INFO.name,
    wgUserLanguage: 'zh-cn',
    wgContentLanguage: 'zh',
  }
  if (options.blankPage) {
    Object.assign(config, {
      wgPageName: 'Special:BlankPage',
      wgNamespaceNumber: -1,
      wgCanonicalSpecialPageName: 'Blankpage',
      wgArticleId: 0,
      wgRevisionId: 0,
      wgCurRevisionId: 0,
      wgIsArticle: false,
    })
  }
  const realFetch = window.fetch.bind(window)
  // The writable file repository in the mock siteinfo is a foreign one, as on most wiki farms:
  // its licence messages come from MockFileRepo, everything else (uploads) from the dev wiki.
  const fileRepo = new MockFileRepo()
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith(fileRepo.endpoint)) {
      if (new URL(url).searchParams.get('meta') === 'allmessages')
        return fileRepo.fetch(input, init)
      const target = MOCK_ENDPOINT + url.slice(fileRepo.endpoint.length)
      return wiki.fetch(input instanceof Request ? new Request(target, input) : target, init)
    }
    if (!url.startsWith(pageEndpoint)) return realFetch(input, init)
    const target = MOCK_ENDPOINT + url.slice(pageEndpoint.length)
    return wiki.fetch(input instanceof Request ? new Request(target, input) : target, init)
  }
  installMockMwGlobal(config)
  return wiki
}
