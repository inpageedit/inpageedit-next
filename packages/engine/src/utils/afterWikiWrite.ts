import type { InPageEdit } from '../InPageEdit.js'

/** Auxiliary work must not turn a confirmed MediaWiki write into a failed operation. */
export function afterWikiWrite<T>(
  ctx: InPageEdit,
  operation: string,
  work: () => T,
  fallback: T
): T {
  try {
    return work()
  } catch (error) {
    ctx.logger('ENGINE').warn(`${operation} succeeded, but local follow-up failed`, error)
    return fallback
  }
}
