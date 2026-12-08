import { LoggerLevel } from '@inpageedit/logger'
import { InPageEdit } from '../../InPageEdit.js'
import { MockWiki } from './mockWiki.js'
import { MOCK_USER_INFO } from './constants.js'
import { MemoryStorageDriver } from '../../services/storage/memory.js'

export async function bootEngine(options: { wiki?: MockWiki; driver?: MemoryStorageDriver } = {}) {
  const wiki = options.wiki ?? new MockWiki()
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    storage: { driver: options.driver ?? new MemoryStorageDriver() },
    bootstrap: { user: { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name } },
    logLevel: LoggerLevel.silent,
  })
  await ipe.start()
  await ipe.ready
  return { ipe, wiki }
}
