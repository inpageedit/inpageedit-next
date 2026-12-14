import { describe, expect, it } from 'vitest'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { reauthOperation } from './reauth'

const apiError = (errors: object[]) => new MediaWikiApiError(errors as any)

describe('reauthOperation', () => {
  it('reads the operation of a reauthenticate error, wherever it sits in the list', () => {
    const error = apiError([
      { code: 'cascadeprotected', text: '' },
      { code: 'reauthenticate', text: '', data: { operation: 'editsitejscss' } },
    ])
    expect(reauthOperation(error)).toBe('editsitejscss')
  })

  it('ignores other errors', () => {
    expect(reauthOperation(apiError([{ code: 'protectedpage', text: '' }]))).toBe(undefined)
    expect(reauthOperation(new Error('reauthenticate'))).toBe(undefined)
  })
})
