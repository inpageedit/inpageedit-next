import { describe, expect, it } from 'vitest'
import { bootEngine } from './utils/index.js'
import type { WikiFileRepo } from '../types/WikiMetadata.js'

describe('apiService.getClientByFileRepo', () => {
  it('uses the primary client for a local repo without scriptDirUrl', async () => {
    // MediaWiki omits scriptDirUrl when the repo config leaves it unset (seen on prts.wiki)
    const { ipe } = await bootEngine()
    const repo: WikiFileRepo = {
      name: 'local',
      displayname: 'Local',
      rootUrl: 'https://media.example.com',
      local: true,
      url: '/img_auth.php',
      thumbUrl: '/img_auth.php/thumb',
      initialCapital: true,
      canUpload: true,
    }
    expect(ipe.apiService.getClientByFileRepo(repo)).toBe(ipe.api)
  })
})
