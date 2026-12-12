import { describe, expect, it, vi } from 'vitest'
import { LoggerLevel } from '@inpageedit/logger'
import { InPageEdit } from '../InPageEdit.js'
import { QuickUploadService, QuickUploadAbortError } from '../plugins/quick-upload/index.js'
import { MockWiki } from './utils/mockWiki.js'
import { MockFileRepo } from './utils/mockFileRepo.js'
import { MOCK_USER_INFO } from './utils/constants.js'

async function boot(repo = new MockFileRepo()) {
  const wiki = new MockWiki()
  const ipe = new InPageEdit({
    api: {
      client: wiki.createClient(),
      createClient: (endpoint) => {
        if (endpoint !== repo.endpoint) throw new Error(`unexpected endpoint ${endpoint}`)
        return repo.createClient()
      },
    },
    bootstrap: { user: { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name } },
    logLevel: LoggerLevel.silent,
  })
  ipe.plugin(QuickUploadService)
  await ipe.start()
  await ipe.ready
  return { ipe, wiki, repo }
}

const png = (content: string) => new Blob([content], { type: 'image/png' })

describe('quick-upload 全流程（Node + mock 外部文件仓库）', () => {
  it('上传到可写的外部仓库，读取其扩展名与许可协议', async () => {
    const { ipe, repo } = await boot()
    const target = await ipe.quickUpload.getTarget()
    expect(target.isPrimary).toBe(false)
    expect(target.extensions).toEqual(['png', 'jpg'])

    const licenses = await ipe.quickUpload.getLicenses()
    expect(licenses.header).toBe('Licensing')
    expect(licenses.options.at(-1)).toMatchObject({ value: 'cc-by-4.0' })

    const result = await ipe.quickUpload.upload({
      filename: '  Foo  bar.png ',
      file: png('a'),
      description: 'desc',
      license: 'cc-by-4.0',
    })
    expect(result).toMatchObject({
      result: 'Success',
      filename: 'Foo bar.png',
      fileUrl: 'https://upload.example.com/images/Foo bar.png',
    })
    expect(repo.files.get('Foo bar.png')).toMatchObject({
      text: 'desc\n== Licensing ==\n{{cc-by-4.0}}\n',
      comment: '[IPE-NEXT] Quick upload',
    })
  })

  it('uses the target wiki identity for recent uploads, never a primary-wiki fallback', async () => {
    const { ipe, repo } = await boot()
    await ipe.quickUpload.getRecentUploads()
    expect(repo.requests.find((params) => params.generator === 'allimages')?.gaiuser)
      .toBe('Foreign Uploader')

    repo.userInfo = { id: 0, name: 'Anonymous' }
    repo.requests.length = 0
    await expect(ipe.quickUpload.getRecentUploads()).resolves.toEqual({ files: [] })
    expect(repo.requests.some((params) => params.generator === 'allimages')).toBe(false)
  })

  it('asks the repository for the file URL when a successful upload omits imageinfo', async () => {
    const { ipe, repo } = await boot()
    repo.uploadImageInfo = false
    repo.fileUrl = 'https://upload.example.com/custom/files/Actual.png'
    await expect(ipe.quickUpload.upload({ filename: 'Ok.png', file: png('a') }))
      .resolves.toMatchObject({ result: 'Success', fileUrl: repo.fileUrl })
    expect(repo.requests).toContainEqual(expect.objectContaining({
      action: 'query', prop: 'imageinfo', titles: 'File:Ok.png',
    }))
    expect(repo.files.size).toBe(1)
  })

  it('keeps the current target promise when an older lookup rejects after clearing cache', async () => {
    const { ipe, repo } = await boot()
    let rejectOld!: (error: Error) => void
    let started!: () => void
    const startedOld = new Promise<void>((resolve) => { started = resolve })
    const oldResponse = new Promise<void>((_, reject) => { rejectOld = reject })
    repo.beforeSiteInfo = () => { started(); return oldResponse }
    const oldTarget = ipe.quickUpload.getTarget()
    const oldOutcome = oldTarget.catch(() => undefined)
    await startedOld
    await ipe.parallel('clear-cache')
    repo.beforeSiteInfo = undefined
    const current = ipe.quickUpload.getTarget()
    rejectOld(new Error('old siteinfo lookup failed'))
    await oldOutcome
    expect(ipe.quickUpload.getTarget()).toBe(current)
    await current
  })

  it('does not persist in-flight foreign siteinfo after clearing cache', async () => {
    const { ipe, repo } = await boot()
    let allowOld!: () => void
    let started!: () => void
    const startedOld = new Promise<void>((resolve) => { started = resolve })
    const oldResponse = new Promise<void>((resolve) => { allowOld = resolve })
    repo.beforeSiteInfo = () => { started(); return oldResponse }
    const oldTarget = ipe.quickUpload.getTarget()
    await startedOld
    await ipe.parallel('clear-cache')
    repo.beforeSiteInfo = undefined
    repo.extensions = ['webp']
    allowOld()
    await expect(oldTarget).resolves.toMatchObject({ extensions: ['png', 'jpg'] })
    await expect(ipe.quickUpload.getTarget()).resolves.toMatchObject({ extensions: ['webp'] })
  })

  it('重名与重复文件返回警告，用 filekey + ignoreWarnings 重试成功', async () => {
    const { ipe, repo } = await boot()
    await ipe.quickUpload.upload({ filename: 'A.png', file: png('same') })

    const warned = await ipe.quickUpload.upload({ filename: 'A.png', file: png('same') })
    expect(warned.result).toBe('Warning')
    if (warned.result !== 'Warning') return
    expect(warned.warnings).toEqual({ exists: 'A.png', duplicate: ['A.png'] })

    const retried = await ipe.quickUpload.upload({
      filename: 'B.png',
      filekey: warned.filekey,
      ignoreWarnings: true,
    })
    expect(retried.result).toBe('Success')
    expect(repo.files.has('B.png')).toBe(true)
  })

  it('before-upload 可改写请求或中止', async () => {
    const { ipe, repo } = await boot()
    const dispose = ipe.on('quick-upload/before-upload', ({ request }) => {
      if (request.filename === 'Stop.png') return 'blocked'
      request.summary = 'changed'
    })
    await ipe.quickUpload.upload({ filename: 'Go.png', file: png('x') })
    expect(repo.files.get('Go.png')?.comment).toBe('changed')
    await expect(
      ipe.quickUpload.upload({ filename: 'Stop.png', file: png('y') })
    ).rejects.toBeInstanceOf(QuickUploadAbortError)
    dispose()
  })

  it('preserves a committed upload when local URL or plugin callbacks fail', async () => {
    const { ipe, repo } = await boot()
    vi.spyOn(ipe.wiki, 'getUrl').mockImplementation(() => { throw new Error('cannot build URL') })
    const published: string[] = []
    ipe.on('quick-upload/upload-result', async () => { throw new Error('result listener failed') })
    ipe.on('quick-upload/uploaded', (_, result) => void published.push(result.filename))
    ipe.on('quick-upload/uploaded', () => { throw new Error('observer failed') })
    await expect(ipe.quickUpload.upload({ filename: 'Ok.png', file: png('a') }))
      .resolves.toMatchObject({ result: 'Success', filename: 'Ok.png', pageUrl: '' })
    expect(published).toEqual(['Ok.png'])
    expect(repo.files.size).toBe(1)
  })

  it('API 错误直接抛出', async () => {
    const { ipe } = await boot()
    await expect(
      ipe.quickUpload.upload({ filename: 'Big.png', file: png('x'.repeat(2048)) })
    ).rejects.toMatchObject({ code: 'file-too-large' })
  })

  it('upload-result turns an API error into a pending result instead of throwing', async () => {
    const { ipe } = await boot()
    const uploaded: string[] = []
    ipe.on('quick-upload/uploaded', (_, r) => void uploaded.push(r.filename))
    ipe.on('quick-upload/upload-result', ({ request, error }) => {
      if ((error as { code?: string })?.code === 'file-too-large')
        return { result: 'Pending', filename: request.filename, message: 'queued' }
    })
    const result = await ipe.quickUpload.upload({
      filename: 'Big.png',
      file: png('x'.repeat(2048)),
    })
    expect(result).toEqual({ result: 'Pending', filename: 'Big.png', message: 'queued' })
    expect(uploaded).toEqual([])
  })

  it('upload-result rewritten to Success emits uploaded; no return keeps the result', async () => {
    const { ipe } = await boot()
    const uploaded: string[] = []
    ipe.on('quick-upload/uploaded', (_, r) => void uploaded.push(r.filename))
    ipe.on('quick-upload/upload-result', ({ request, error }) => {
      if (error)
        return { result: 'Success', filename: request.filename, fileUrl: 'u', pageUrl: 'p' }
    })
    expect((await ipe.quickUpload.upload({ filename: 'Ok.png', file: png('a') })).result).toBe(
      'Success'
    )
    const rewritten = await ipe.quickUpload.upload({
      filename: 'Big.png',
      file: png('x'.repeat(2048)),
    })
    expect(rewritten).toMatchObject({ result: 'Success', fileUrl: 'u' })
    expect(uploaded).toEqual(['Ok.png', 'Big.png'])
  })
})
