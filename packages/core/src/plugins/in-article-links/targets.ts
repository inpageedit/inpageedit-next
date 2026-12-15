import type { CompareOptions, QuickEditTarget, WikiLinkMetadata } from '@inpageedit/engine'

type LinkInfo = Pick<WikiLinkMetadata, 'title' | 'pageId' | 'params' | 'action'> & {
  redlink?: boolean
}

const RELATIVE = ['prev', 'next', 'cur'] as const
const isRelative = (s: string): s is (typeof RELATIVE)[number] =>
  (RELATIVE as readonly string[]).includes(s)
const isRevId = (s: string | null | undefined): s is string => !!s && /^\d+$/.test(s)

/**
 * Quick-edit target for an edit link (`action=edit|create`, `Special:Edit/X`,
 * `Special:NewSection/X`), or null when the link is not one quick edit can handle.
 */
export function quickEditTargetFromLink(
  info: LinkInfo,
  options: { redlinks: boolean }
): QuickEditTarget | null {
  const { title, pageId, params, action, redlink } = info
  if (redlink && !options.redlinks) return null

  const isSpecialEdit = !!title && (title.isSpecial('edit') || title.isSpecial('newsection'))
  if (isSpecialEdit) {
    // Special:Edit without a page name edits nothing
    if (title.getMainText().split('/').length < 2) return null
  } else if (!['edit', 'create'].includes(action)) {
    return null
  } else if (title && title.getNamespaceId() < 0) {
    // Special pages use action=edit for their own sub-actions (Special:Interwiki rows…)
    return null
  }
  // Preloaded text and undo need the real edit form, and `templatedata=edit` asks for
  // TemplateData's own editor: quick edit would open the plain page instead
  if (['preload', 'undo', 'undoafter', 'templatedata'].some((key) => params.has(key))) return null

  // Sections of transcluded templates are written "T-1"; the link title is the template
  const sectionRaw = params.get('section')?.replace(/^T-/, '')
  let section: QuickEditTarget['section']
  if (sectionRaw === 'new' || title?.isSpecial('newsection')) section = 'new'
  else if (sectionRaw && /^\d+$/.test(sectionRaw)) section = Number(sectionRaw)

  const oldid = params.get('oldid')
  return {
    title: title?.getPrefixedDBKey() || undefined,
    pageId: pageId || undefined,
    revision: isRevId(oldid) ? Number(oldid) : undefined,
    section,
  }
}

/**
 * Compare parameters for a diff link (`?diff=…&oldid=…`, `?diff=123`, `Special:Diff/1/2`,
 * `Special:Diff/1`), or null when the link is not a diff.
 */
export function compareFromLink(info: LinkInfo): Partial<CompareOptions> | null {
  const { title, params } = info
  let diff: string | null | undefined
  let oldid: string | null | undefined
  if (title?.isSpecial('diff')) {
    ;[, oldid, diff] = title.getMainDBKey().split('/')
    diff ||= 'prev'
  } else if (params.has('diff')) {
    diff = params.get('diff')
    oldid = params.get('oldid')
    // ?diff=123 alone: revision 123 against its parent
    if (!oldid && isRevId(diff)) [oldid, diff] = [diff, 'prev']
  } else {
    return null
  }
  if (!isRevId(oldid) || !diff) return null
  if (isRelative(diff)) return { fromrev: Number(oldid), torelative: diff }
  if (isRevId(diff)) return { fromrev: Number(oldid), torev: Number(diff) }
  return null
}
