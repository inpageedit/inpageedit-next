import type { CompareOptions, CompareResult } from '@inpageedit/engine'

export type DiffLayout = 'table' | 'inline'
type Request = Partial<CompareOptions>
type Compare = (options: Request) => Promise<CompareResult>

export interface DiffComparison {
  data: CompareResult
  options: Request
  layout: DiffLayout
  inlineUnavailable: boolean
}

const isUnsupportedInline = (error: unknown) => {
  if (typeof error !== 'object' || !error) return false
  const { code, message } = error as { code?: string; message?: string }
  return (
    code === 'baddiff' ||
    ((code === 'badvalue' || code === 'invalidparammix') &&
      typeof message === 'string' &&
      message.includes('difftype'))
  )
}

export async function compareDiffLayout(
  compare: Compare,
  input: Request,
  preference: DiffLayout
): Promise<DiffComparison> {
  if ((input.difftype ?? preference) !== 'inline') {
    return { data: await compare(input), options: input, layout: 'table', inlineUnavailable: false }
  }

  const options = { ...input, difftype: 'inline' as const }
  try {
    const data = await compare(options)
    // Some wikis ignore difftype or return table markup for a content model without an inline diff.
    if (/^\s*<(?:tr|tbody|table)(?:\s|>)/i.test(data.body)) {
      return {
        data,
        options: { ...input, difftype: 'table' },
        layout: 'table',
        inlineUnavailable: true,
      }
    }
    return { data, options, layout: 'inline', inlineUnavailable: false }
  } catch (error) {
    if (!isUnsupportedInline(error)) throw error
    const fallback = { ...input, difftype: 'table' as const }
    const data = await compare(fallback)
    return { data, options: fallback, layout: 'table', inlineUnavailable: true }
  }
}
