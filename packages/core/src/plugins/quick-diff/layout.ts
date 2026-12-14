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

function tableToInline(body: string): string | undefined {
  if (!body) return ''
  if (!hasDiffRows(body)) return
  // The HTML comes from the same MediaWiki comparison already used by the side-by-side view.
  // Parse in a detached template and move only the existing diff cells' children into the result.
  const template = document.createElement('template')
  template.innerHTML = `<table><tbody>${body}</tbody></table>`
  const table = template.content.querySelector('table')
  if (!table?.rows.length) return

  const output = document.createElement('div')
  output.className = 'ipe-inline-fallback'
  const appendLine = (
    cell: HTMLTableCellElement,
    kind: 'deleted' | 'added' | 'context',
    sign: string
  ) => {
    const line = document.createElement('div')
    line.className = `ipe-inline-fallback-line mw-diff-inline-${kind}`
    const marker = document.createElement('span')
    marker.className = 'ipe-inline-fallback-marker'
    marker.textContent = sign
    const text = document.createElement('div')
    text.className = 'ipe-inline-fallback-text'
    text.append(...cell.childNodes)
    line.append(marker, text)
    output.append(line)
  }

  for (const row of table.rows) {
    const cells = [...row.cells]
    if (cells.length && cells.every((cell) => cell.classList.contains('diff-lineno'))) {
      const header = document.createElement('div')
      header.className = 'mw-diff-inline-header'
      const labels = cells.map((cell) => cell.textContent?.trim()).filter(Boolean)
      header.textContent = [...new Set(labels)].join(' / ')
      output.append(header)
      continue
    }

    // Do not silently discard unknown rows from custom content models or site extensions.
    if (
      cells.some(
        (cell) =>
          !cell.matches(
            '.diff-marker, .diff-empty, .diff-context, .diff-deletedline, .diff-addedline'
          )
      )
    )
      return
    const deleted = cells.find((cell) => cell.classList.contains('diff-deletedline'))
    const added = cells.find((cell) => cell.classList.contains('diff-addedline'))
    const context = cells.find((cell) => cell.classList.contains('diff-context'))
    if (deleted || added) {
      if (deleted) appendLine(deleted, 'deleted', '−')
      if (added) appendLine(added, 'added', '+')
    } else if (context) {
      appendLine(context, 'context', '')
    } else {
      return
    }
  }
  return output.outerHTML
}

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
  const reflow = (data: CompareResult, inlineOptionRejected = false): DiffComparison => {
    const body = tableToInline(data.body)
    if (body === undefined) {
      return {
        data,
        options: fallback,
        layout: 'table',
        inlineUnavailable: true,
        inlineOptionRejected,
      }
    }
    return {
      data: { ...data, body },
      options: fallback,
      layout: 'inline',
      inlineUnavailable: false,
      inlineOptionRejected,
    }
  }

  if (!nativeInline) return reflow(await compare(fallback))
  const options = { ...input, difftype: 'inline' as const }
  let data: CompareResult
  try {
    data = await compare(options)
  } catch (error) {
    const reason = inlineError(error)
    if (!reason) throw error
    return reflow(await compare(fallback), reason === 'option')
  }
  // Some wikis ignore difftype or return table markup for another content model.
  return hasDiffRows(data.body) && !hasNativeInline(data.body)
    ? reflow(data)
    : { data, options, layout: 'inline', inlineUnavailable: false }
}
