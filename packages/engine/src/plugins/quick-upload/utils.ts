import { MediaWikiApiError } from 'wiki-saikou/core'

export interface LicenseOption {
  /** Template name; empty for group headings */
  value: string
  label: string
  /** Group headings are not selectable */
  disabled?: boolean
  /** Nesting level, for indentation */
  depth: number
}

/**
 * Parse MediaWiki:Licenses into options, as Special:Upload does.
 * Lines `*** Template|Label` are options, `** Heading` lines open (nested) groups.
 * @see https://doc.wikimedia.org/mediawiki-core/master/php/Licenses_8php_source.html
 */
export function parseLicenses(msg = ''): LicenseOption[] {
  const text = msg.trim()
  if (!text || text === '-') return []

  const options: LicenseOption[] = []
  const levels: string[] = []

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.startsWith('*')) continue
    let stars = 0
    while (raw[stars] === '*') stars++
    const line = raw.slice(stars).replace(/^ +/, '')
    if (!line) continue

    if (line.includes('|')) {
      const pipe = line.lastIndexOf('|')
      options.push({
        value: line.slice(0, pipe),
        label: line.slice(pipe + 1),
        depth: levels.length,
      })
    } else {
      if (stars < levels.length) levels.length = stars
      if (stars === levels.length) levels[stars - 1] = line
      else levels.push(line)
      options.push({ value: '', label: line, disabled: true, depth: levels.length - 1 })
    }
  }

  return options
}

/**
 * File page text: the description, then the license template under the license heading,
 * as Special:Upload writes it. A description that already contains the template is kept as is.
 */
export function buildFilePageText(description = '', license = '', licenseHeader = ''): string {
  const wrapped = license && `{{${license}}}`
  if (!wrapped || description.includes(wrapped)) return description
  return `${description}${description ? '\n' : ''}== ${licenseHeader} ==\n${wrapped}\n`
}

/** Collapse whitespace runs to one space and trim. */
export function sanitizeFilename(name: string): string {
  return (name || '').replace(/\s+/g, ' ').trim()
}

/** Whether the wiki accepts this file name's extension. An empty list accepts everything. */
export function isExtensionAllowed(filename: string, extensions: string[]): boolean {
  if (!extensions.length) return true
  const lower = filename.toLowerCase()
  return extensions.some((ext) => lower.endsWith(`.${ext.toLowerCase()}`))
}

export type UploadErrorKind = 'tooLarge' | 'network' | 'other'

export interface UploadErrorInfo {
  kind: UploadErrorKind
  /** Messages from the error and its causes */
  reasons: string[]
  /** Uploading the same file again may succeed */
  retryable: boolean
}

const PERMANENT_URL_CODES = ['copyuploaddisabled', 'copyuploadbaddomain']
const TOO_LARGE_CODES = ['file-too-large', 'filetoolarge', 'file-exceeds-max-size']

/** Classify an upload failure: too large files are not worth retrying, network errors are. */
export function classifyUploadError(error: unknown): UploadErrorInfo {
  const reasons: string[] = []
  let cur: any = error
  while (cur) {
    if (typeof cur === 'string') reasons.push(cur)
    else if (cur?.data?.error?.info) reasons.push(String(cur.data.error.info))
    else if (cur?.error?.info) reasons.push(String(cur.error.info))
    else if (cur?.message) reasons.push(String(cur.message))
    cur = cur instanceof Error && cur.cause instanceof Error ? cur.cause : undefined
  }
  const unique = [...new Set(reasons.filter(Boolean))]
  const lower = unique.join('\n').toLowerCase()

  if (
    (MediaWikiApiError.is(error) && TOO_LARGE_CODES.includes(error.code)) ||
    lower.includes('file is larger') ||
    lower.includes('files larger than') ||
    lower.includes('maximum upload size')
  ) {
    return { kind: 'tooLarge', reasons: unique, retryable: false }
  }
  if (MediaWikiApiError.is(error) && PERMANENT_URL_CODES.includes(error.code)) {
    return { kind: 'other', reasons: unique, retryable: false }
  }
  if (lower.includes('network') || lower.includes('timeout') || lower.includes('timed out')) {
    return { kind: 'network', reasons: unique, retryable: true }
  }
  return { kind: 'other', reasons: unique, retryable: true }
}

/**
 * The key MediaWiki compares file names by: spaces for underscores, whitespace collapsed, first
 * letter upper-cased (file titles are first-letter case-insensitive on every wiki).
 */
export function fileTitleKey(name: string): string {
  const s = sanitizeFilename((name || '').replace(/_/g, ' '))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * Names for a batch from a pattern: `{name}` is the original name without its extension, `{ext}`
 * the original extension (no dot), `{n}` the 1-based position, zero-padded to the batch size's
 * digits. Unknown placeholders are kept as typed.
 */
export function renameByPattern(pattern: string, names: string[]): string[] {
  const width = String(names.length).length
  return names.map((original, i) => {
    const dot = original.lastIndexOf('.')
    const base = dot > 0 ? original.slice(0, dot) : original
    const ext = dot > 0 ? original.slice(dot + 1) : ''
    const n = String(i + 1).padStart(width, '0')
    return sanitizeFilename(
      pattern.replace(/\{(name|ext|n)\}/g, (_, key: string) =>
        key === 'name' ? base : key === 'ext' ? ext : n
      )
    )
  })
}
