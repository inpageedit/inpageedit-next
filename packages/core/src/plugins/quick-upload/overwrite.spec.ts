// @vitest-environment happy-dom
import { sanitizeFilename } from '@inpageedit/engine'
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import type { QuickUploadView } from './index'

type Scenario = {
  initial: string
  renamed?: string
  batch?: boolean
  warned?: string
  retry: boolean
}

function change(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function startUpload(view: QuickUploadView) {
  view.modal
    .get$window()
    .querySelector<HTMLButtonElement>('.ipe-is-primary.ipe-quick-upload__action')!
    .click()
}

const scenarios: Record<string, Scenario> = {
  'skips a lone exists warning for the same sanitized target': {
    initial: 'Original  file.jpg',
    renamed: ' Original file.jpg ',
    retry: true,
  },
  'does not skip the warning for a different name in the target input': {
    initial: 'A.jpg',
    renamed: 'B.jpg',
    retry: false,
  },
  'does not skip the warning for a name changed by the batch rename pattern': {
    initial: 'A.jpg',
    batch: true,
    retry: false,
  },
  'does not skip a warning reported for a different name by the upload service': {
    initial: 'A.jpg',
    warned: 'B.jpg',
    retry: false,
  },
}
it.each(Object.entries(scenarios))('%s', async (_name, scenario) => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const upload = vi.spyOn(ipe.quickUpload, 'upload').mockImplementation(async (request) => {
      const filename = scenario.warned ?? sanitizeFilename(request.filename)
      if (request.ignoreWarnings || filename === 'Other.jpg') {
        return { result: 'Success', filename, fileUrl: '', pageUrl: '' }
      }
      return { result: 'Warning', filename, warnings: { exists: true }, filekey: 'stash' }
    })
    const files = [new File(['new file content'], 'B.jpg', { type: 'image/jpeg' })]
    if (scenario.batch) files.push(new File(['more content'], 'Other.jpg', { type: 'image/jpeg' }))
    const view = await ipe.quickUploadUI.open({
      filename: scenario.initial,
      overwrite: true,
      files,
    })
    expect(view).toBeDefined()
    if (!view) throw new Error('Quick Upload did not open')
    const first = view.items()[0]
    if (scenario.renamed) {
      change(view.root.querySelector<HTMLInputElement>('input[id$="-filename"]')!, scenario.renamed)
    } else if (scenario.batch) {
      view.root.querySelector<HTMLButtonElement>('.ipe-quick-upload__toolbar button')!.click()
      await vi.waitFor(() =>
        expect(view.root.querySelector('.ipe-quick-upload__pattern button')).not.toBeNull()
      )
      view.root.querySelector<HTMLButtonElement>('.ipe-quick-upload__pattern button')!.click()
      expect(first.state().filename).toBe('B.jpg')
    }

    startUpload(view)
    await vi.waitFor(() => {
      expect(first.state().status).toBe(scenario.retry ? 'success' : 'warning')
      if (scenario.batch) expect(view.items()[1].state().status).toBe('success')
    })
    const requests = upload.mock.calls.map(([request]) => request)
    expect(requests[0]).toMatchObject({
      filename: scenario.batch ? 'B.jpg' : (scenario.renamed ?? scenario.initial),
      ignoreWarnings: false,
    })
    const retries = requests.filter((request) => request.ignoreWarnings)
    expect(retries).toHaveLength(scenario.retry ? 1 : 0)
    if (scenario.retry) expect(retries[0]).toMatchObject({ filekey: 'stash' })
    if (!scenario.retry && scenario.renamed) {
      view.root
        .querySelector<HTMLButtonElement>('.ipe-quick-upload__warning-actions .ipe-is-danger')!
        .click()
      await vi.waitFor(() => expect(first.state().status).toBe('success'))
      expect(upload.mock.calls.at(-1)?.[0]).toMatchObject({
        filename: scenario.renamed,
        filekey: 'stash',
        ignoreWarnings: true,
      })
    }
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
