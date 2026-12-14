import { describe, expect, it } from 'vitest'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { ReauthService } from '.'

const apiError = (errors: object[]) => new MediaWikiApiError(errors as any)

describe('ReauthService.operationOf', () => {
  it('reads the operation of a reauthenticate error, wherever it sits in the list', () => {
    const error = apiError([
      { code: 'cascadeprotected', text: '' },
      { code: 'reauthenticate', text: '', data: { operation: 'editsitejscss' } },
    ])
    expect(ReauthService.operationOf(error)).toBe('editsitejscss')
  })

  it('ignores other errors', () => {
    expect(ReauthService.operationOf(apiError([{ code: 'protectedpage', text: '' }]))).toBe(
      undefined
    )
    expect(ReauthService.operationOf(new Error('reauthenticate'))).toBe(undefined)
  })
})
