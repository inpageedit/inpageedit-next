import type { InPageEdit } from '../InPageEdit.js'

/**
 * Emit an event that reports a write the wiki has already made. Cordis' `emit` lets a listener's
 * error escape to the caller, which would report the saved write as failed (and invite a retry of
 * a write that went through): log the error instead.
 */
export function emitAfterWrite(ctx: InPageEdit, event: string, emit: () => void) {
  try {
    emit()
  } catch (error) {
    ctx.logger('InPageEdit').error(`A ${event} listener failed; the write itself succeeded`, error)
  }
}
