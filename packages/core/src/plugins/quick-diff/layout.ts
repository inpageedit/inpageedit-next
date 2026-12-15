import type { CompareOptions, CompareResult } from '@inpageedit/engine'

export type DiffLayout = 'table' | 'inline'
// MediaWiki can prefix the diff rows with a cache comment. Scan one comment at a time.
export function hasDiffRows(body: string) {
  let i = 0
  while (i < body.length) {
    if (/\s/.test(body.charAt(i))) {
      i++
    } else if (body.startsWith('<!--', i)) {
      const end = body.indexOf('-->', i + 4)
      if (end === -1) return false
      i = end + 3
    } else {
      return /^<tr(?:\s|>)/i.test(body.slice(i, i + 4))
    }
  }
  return false
}

const hasNativeInline = (body: string) =>
  /class=["'][^"']*\bmw-diff-inline-(?:added|changed|context|deleted|header|moved)\b/i.test(body)

type Request = Partial<CompareOptions>
type Compare = (options: Request) => Promise<CompareResult>

export interface DiffComparison {
  data: CompareResult
  options: Request
  layout: DiffLayout
  inlineUnavailable: boolean
  inlineOptionRejected?: boolean
}

const inlineError = (error: unknown) => {
  if (typeof error !== 'object' || !error) return
  const { code, message } = error as { code?: string; message?: string }
  if (code === 'badvalue' && typeof message === 'string' && message.includes('difftype')) {
    return 'option'
  }
  if (code === 'baddiff' || (code === 'invalidparammix' && message?.includes('difftype'))) {
    return 'comparison'
  }
}

export async function compareDiffLayout(
  compare: Compare,
  input: Request,
  preference: DiffLayout,
  nativeInline = true
): Promise<DiffComparison> {
  if ((input.difftype ?? preference) !== 'inline') {
    return { data: await compare(input), options: input, layout: 'table', inlineUnavailable: false }
  }

  const fallback = { ...input, difftype: 'table' as const }
  const tableResult = (data: CompareResult, inlineOptionRejected = false): DiffComparison => ({
    data,
    options: fallback,
    layout: 'table',
    inlineUnavailable: true,
    inlineOptionRejected,
  })

  if (!nativeInline) return tableResult(await compare(fallback))
  const options = { ...input, difftype: 'inline' as const }
  let data: CompareResult
  try {
    data = await compare(options)
  } catch (error) {
    const reason = inlineError(error)
    if (!reason) throw error
    return tableResult(await compare(fallback), reason === 'option')
  }
  // Some wikis ignore difftype or return table markup for another content model.
  return hasDiffRows(data.body) && !hasNativeInline(data.body)
    ? tableResult(data)
    : { data, options, layout: 'inline', inlineUnavailable: false }
}
