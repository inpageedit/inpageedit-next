/// <reference types="types-mediawiki" />
/// <reference types="@types/jquery" />

// Globals the documentation samples rely on. Loaded into every twoslash sample.
import type { InPageEdit, IPEPlugin } from '@inpageedit/core'

declare global {
  /** The instance the autoloader creates (`window.ipe`) */
  const ipe: InPageEdit
  /** A plugin context, as received by `apply(ctx)` */
  const ctx: InPageEdit

  interface Window {
    /** Code configuration entry: every module is installed with `ipe.plugin()` */
    __IPE_MODULES__: { push(...modules: IPEPlugin[]): number } | IPEPlugin[]
  }

  namespace mw {
    /** Fired by the autoloader after `__IPE_MODULES__` are installed */
    function hook(name: 'InPageEdit.ready'): {
      add(...handlers: ((ipe: InPageEdit) => void)[]): unknown
    }
  }
}
