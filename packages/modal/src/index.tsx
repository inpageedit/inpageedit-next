import './style.scss'

/* --------------------------------------------------------------------------
 * IPEModal (DOM-only modal/toast utility)
 * --------------------------------------------------------------------------
 * - No jQuery
 * - DOM-only API
 * - Basic a11y (aria-modal, role, focus trap, ESC)
 * - CSS-driven animations via classes
 * - Helpers: dialog, confirm, notify (toast)
 * -------------------------------------------------------------------------- */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type SsiModalSizeClass =
  | 'dialog'
  | 'small'
  | 'smallToMedium'
  | 'medium'
  | 'mediumToLarge'
  | 'large'
  | 'full'
  | 'auto'

export type IPEModalAnimation =
  | string
  | {
      /** animation name when showing; set false to disable */
      show?: string | false
      /** animation name when hiding; set false to disable */
      hide?: string | false
    }
  | false

export type AnyContent = string | Node | any

export interface IPEModalButtonOptions {
  /** Button label content (text node by default; not parsed as HTML). */
  label: AnyContent
  /** Render as <button> (default) or <a>. */
  type?: 'button' | 'link'
  /** Extra class names. */
  className?: string
  /** Enable the button after N ms; set false to skip. */
  enableAfter?: number | false
  /** Element id attribute. */
  id?: string
  /** Click handler; `this` is the element; receives mouse event and modal instance. */
  method?: (this: HTMLButtonElement | HTMLAnchorElement, event: MouseEvent, modal: IPEModal) => void
  /** Button group side within footer. */
  side?: 'left' | 'right'
  /** Keyboard shortcut for this button (e.g. 'Enter' | 'Escape' | 'y'). */
  keyPress?: string
  /** Close modal after N ms once the button is clicked; set false to skip. */
  closeAfter?: number | false
  /** Only for type:'link'. */
  href?: string
}

export interface IPEModalOptions {
  // --- visual --------------------------------------------------------------
  /** Extra class names applied to the window element. */
  className?: string
  /** Predefined size class. */
  sizeClass?: SsiModalSizeClass
  /** Center the modal (adds .ipe-is-centered on host). */
  center?: boolean
  /** Keep a fixed height (px) or enable fixed-height mode; layout via CSS. */
  fixedHeight?: boolean | number
  /** Fullscreen layout helper. */
  fitScreen?: boolean
  /**
   * Fill the screen on narrow viewports (600px or less) instead of floating as a card. For
   * workspaces with plenty of content, such as an editor or a preview.
   */
  narrowFullscreen?: boolean
  /** Render icon-style buttons in header (styling only). */
  iconButtons?: boolean
  /** Show close (×) icon in header. */
  closeIcon?: boolean
  /** Accessible name of the close (×) button. Defaults to 'Close'. */
  closeLabel?: string

  // --- content -------------------------------------------------------------
  title?: AnyContent
  content?: AnyContent
  buttons?: Partial<IPEModalButtonOptions>[]

  // --- behavior ------------------------------------------------------------
  /** true (default): a backdrop per modal; false: no backdrop (floating window). */
  backdrop?: boolean
  /**
   * Close when clicking on the backdrop. Ignored when `backdrop === false`.
   */
  outSideClose?: boolean
  /**
   * Allow body scrolling while the modal is open. Default: **false** (lock scroll).
   */
  bodyScroll?: boolean
  /** Enable drag only when `backdrop === false`. */
  draggable?: boolean
  /**
   * Resize by dragging the edges and corners. Defaults to `draggable`: only floating windows
   * resize.
   */
  resizable?: boolean

  // --- timing & animations -------------------------------------------------
  /** Window animation (or legacy `animation`). */
  animation?: IPEModalAnimation
  /** Preferred: animation for modal window element. */
  modalAnimation?: IPEModalAnimation
  /** Animation for backdrop element. */
  backdropAnimation?: IPEModalAnimation
  /**
   * Fallback duration (ms) used when CSS events are not observable.
   */
  animationSpeed?: number
  /** Auto-close options. */
  closeAfter?:
    | {
        /**
         * Close the modal/toast after `time` ms. For toast: defaults to 3000ms.
         */
        time: number
        /** Reset countdown when hovered. */
        resetOnHover?: boolean
      }
    | number

  // --- callbacks -----------------------------------------------------------
  /** Return false to cancel showing. */
  beforeShow?: (modal: IPEModal) => boolean | void
  onShow?: (modal: IPEModal) => void
  /** Return false to cancel closing. */
  beforeClose?: (modal: IPEModal) => boolean | void
  onClose?: (modal: IPEModal) => void
  /**
   * Called when clicking the close icon. If a function returns false or value is `false`,
   * the modal will NOT close. If value is `true` or omitted, it closes as usual.
   */
  onClickClose?: boolean | ((modal: IPEModal) => boolean | void)
}

/**
 * Width of a dragged window kept inside the viewport: 10% of the window, at least 200px. Wide
 * enough on either side to hold free header beside the header's buttons, which do not start a drag.
 */
const dragKeepVisible = (width: number) => Math.min(width, Math.max(width * 0.1, 200))

/** Smallest size a window can be resized to */
const RESIZE_MIN_WIDTH = 280
const RESIZE_MIN_HEIGHT = 160
/** Resize handles: the four edges and the four corners */
const RESIZE_EDGES = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const
type ResizeEdge = (typeof RESIZE_EDGES)[number]

export type IPEModalNotifyType =
  | 'default'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'confirm'
  | string
export type IPEModalNotifyPosition = 'top right' | 'top left' | 'bottom right' | 'bottom left'

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
export enum IPEModalEvent {
  Init = 'modal.init',
  BeforeShow = 'modal.beforeShow',
  Show = 'modal.show',
  BeforeClose = 'modal.beforeClose',
  Close = 'modal.close',
  Destroy = 'modal.destroy',
  ToastShow = 'toast.show',
  ToastClose = 'toast.close',
}

export type IPEModalHook = (ev: CustomEvent<IPEModal>) => boolean | void

declare global {
  interface HTMLElementEventMap {
    'modal.init': CustomEvent<IPEModal>
    'modal.beforeShow': CustomEvent<IPEModal>
    'modal.show': CustomEvent<IPEModal>
    'modal.beforeClose': CustomEvent<IPEModal>
    'modal.close': CustomEvent<IPEModal>
    'modal.destroy': CustomEvent<IPEModal>
    'toast.show': CustomEvent<IPEModal>
    'toast.close': CustomEvent<IPEModal>
  }
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
let uid = 0
const nextId = (prefix: string) => `${prefix}-${++uid}`

function toNode(v: AnyContent): Node {
  // Already a Node (HTMLElement, Text, DocumentFragment, etc.)
  if (v instanceof Node) return v
  // Strings are treated as textContent for safety
  return document.createTextNode(String(v))
}

function assertEl<T extends HTMLElement>(el: T | null | undefined, name?: string): T {
  if (!el) throw new Error(`${name ?? 'Element'} not found`)
  return el
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  const sel = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',')
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter(
    (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  )
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: { className?: string; attrs?: Record<string, string>; html?: string; text?: string } = {}
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (opts.className) el.className = opts.className
  if (opts.html != null) el.innerHTML = opts.html
  if (opts.text != null) el.textContent = opts.text
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) el.setAttribute(k, v)
  }
  return el
}

// Platform helper for 'mod' alias (Command on macOS, Control elsewhere)
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
const MODIFIER_KEYS = ['ctrl', 'alt', 'shift', 'meta']

// Normalize a key-combo string to a canonical form like:
//  - "ctrl+s"
//  - "ctrl+alt+s"
//  - "enter"
// Input accepts separators '+', '-', or spaces, case-insensitive, and aliases:
//  ctrl|control, alt|option, shift, meta|cmd|command|super, mod (maps to meta on macOS, ctrl otherwise),
//  esc|escape, return|enter, space|spacebar.
function normalizeKeyComboString(combo: string): string | null {
  if (!combo) return null
  const parts = String(combo)
    .trim()
    .toLowerCase()
    .split(/[+\-\s]+/g)
    .filter(Boolean)

  const mods: string[] = []
  let key: string | null = null

  const pushMod = (m: string) => {
    if (!mods.includes(m)) mods.push(m)
  }

  for (const raw of parts) {
    let t = raw
    // aliases for modifiers
    if (t === 'control' || t === 'ctrl') {
      pushMod('ctrl')
      continue
    }
    if (t === 'alt' || t === 'option') {
      pushMod('alt')
      continue
    }
    if (t === 'shift') {
      pushMod('shift')
      continue
    }
    if (t === 'meta' || t === 'cmd' || t === 'command' || t === 'super') {
      pushMod('meta')
      continue
    }
    if (t === 'mod') {
      pushMod(IS_MAC ? 'meta' : 'ctrl')
      continue
    }

    // aliases for common non-modifier keys
    if (t === 'esc') t = 'escape'
    if (t === 'return') t = 'enter'
    if (t === 'space' || t === 'spacebar') t = 'space'

    key = t
  }

  // Ensure deterministic modifier order
  const orderedMods = MODIFIER_KEYS.filter((m) => mods.includes(m))
  if (!key || key === '') return orderedMods.length ? orderedMods.join('+') : null
  return orderedMods.length ? `${orderedMods.join('+')}+${key}` : key
}

// Create normalized combo string from a keyboard event
function getKeyComboFromEvent(e: KeyboardEvent): string {
  const mods: string[] = []
  if (e.ctrlKey) mods.push('ctrl')
  if (e.altKey) mods.push('alt')
  if (e.shiftKey) mods.push('shift')
  if (e.metaKey) mods.push('meta')

  const key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  const orderedMods = MODIFIER_KEYS.filter((m) => mods.includes(m))
  return orderedMods.length ? `${orderedMods.join('+')}+${key}` : key
}

// Simple stack manager（仅管理“模态”窗口，不含 Toast）
class ModalStackManager {
  zBase = 1000
  stack: IPEModal[] = []

  push(modal: IPEModal) {
    this.stack.push(modal)
    this.syncZ()
  }
  remove(modal: IPEModal) {
    this.stack = this.stack.filter((m) => m !== modal)
    this.syncZ()
  }
  top(): IPEModal | undefined {
    return this.stack[this.stack.length - 1]
  }
  removeAll() {
    ;[...this.stack].forEach((m) => m.destroy())
    this.stack = []
  }
  private syncZ() {
    // Keep each modal above its own backdrop
    this.stack.forEach((m, i) => m.setZIndex(this.zBase + i * 2))
  }

  lockBodyScroll() {
    document.body.classList.add('ipe-modal-no-scroll')
  }

  unlockBodyScroll() {
    document.body.classList.remove('ipe-modal-no-scroll')
  }
}
const STACK = new ModalStackManager()

// ---------------------------------------------------------------------------
// IPEModal class (DOM-only)
// ---------------------------------------------------------------------------
export class IPEModal {
  // public ids
  readonly backdropId = nextId('ipe-modal-backdrop')
  readonly modalId = nextId('ipe-modal')
  readonly numberId = this.modalId.split('-')[1]
  private _isDestroyed = false
  get isDestroyed() {
    return this._isDestroyed
  }

  // options
  options: IPEModalOptions
  /** Logical grouping for stack ops (e.g., 'toast'). */
  pluginName = 'normalModal'

  // elements
  private $backdrop?: HTMLDivElement
  private staticPulse?: ReturnType<typeof setTimeout>
  private $modal?: HTMLDivElement & { modal: IPEModal } // host container (independent from backdrop)
  private $window?: HTMLDivElement & { modal: IPEModal } // actual dialog window
  private $header?: HTMLDivElement
  private $title?: HTMLHeadingElement
  private $icons?: HTMLDivElement
  private $content?: HTMLDivElement
  private $footer?: HTMLDivElement
  private $buttonsLeft?: HTMLDivElement
  private $buttonsRight?: HTMLDivElement

  // maintain current button elements by side for indexing and updates
  private buttonElsLeft: (HTMLButtonElement | HTMLAnchorElement)[] = []
  private buttonElsRight: (HTMLButtonElement | HTMLAnchorElement)[] = []
  private keyMap: Map<string, HTMLElement> = new Map() // 键盘快捷键映射

  // state
  private isOpen = false
  private lastFocused?: HTMLElement | null
  /** Whether the opener showed a focus ring, i.e. the modal was opened from the keyboard */
  private lastFocusVisible = false
  private closeTimer?: number
  private isToast = false

  // drag state
  private isDragging = false
  /** The pointer that started the drag: other fingers and a later mouse never move the window */
  private dragPointerId = -1
  private dragStartX = 0
  private dragStartY = 0
  private modalStartX = 0
  private resizing?: {
    edge: ResizeEdge
    pointerId: number
    x: number
    y: number
    /** The window's rect when the resize started, in page coordinates */
    width: number
    height: number
    left: number
    top: number
    /** Where the window sits inside its host (the host is what gets positioned) */
    offsetX: number
    offsetY: number
  }
  private modalStartY = 0

  // public helpers
  Event = IPEModalEvent

  static DEFAULT_OPTIONS: IPEModalOptions = {
    className: '',
    sizeClass: 'auto',
    center: true,
    fitScreen: false,
    closeIcon: true,
    bodyScroll: false,
    outSideClose: true,
    backdrop: true,
    animation: {
      show: 'ipe-modal-fade-in',
      hide: 'ipe-modal-fade-out',
    },
    animationSpeed: 200,
  }

  constructor(options: Partial<IPEModalOptions> = {}) {
    this.options = { ...IPEModal.DEFAULT_OPTIONS, ...options }
    // If there's no backdrop, allow page scroll unless user explicitly overrides
    if (this.options.backdrop === false && options.bodyScroll === undefined) {
      this.options.bodyScroll = true
    }
  }

  static extends(defaultOptions: Partial<IPEModalOptions> = {}): typeof IPEModal {
    return class extends this {
      constructor(options: Partial<IPEModalOptions> = {}) {
        super({ ...defaultOptions, ...options })
      }
    }
  }

  // ------------------------------ lifecycle ------------------------------ //
  init(): this {
    if (this.$modal) return this

    const hasBackdrop = this.options.backdrop !== false

    // Backdrop (only when needed)
    let $backdrop: HTMLDivElement | undefined
    if (hasBackdrop) {
      $backdrop = createEl('div', {
        className: 'ipe-modal-backdrop',
        attrs: { id: this.backdropId, 'data-modal-id': this.modalId },
      }) as HTMLDivElement
    }

    // Host
    const $modal = createEl('div', {
      className: 'ipe-modal-modal',
      attrs: { id: this.modalId, role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
    }) as HTMLDivElement & { modal: IPEModal }
    $modal.modal = this

    // If no backdrop, absolutely position around viewport top-center
    if (!hasBackdrop) {
      $modal.classList.add('ipe-no-backdrop')
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop
      const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft
      const viewportWidth = window.innerWidth

      // 60px: style.scss caps a floating window's height from this offset
      $modal.style.top = `${scrollTop + 60}px`
      this.once(IPEModalEvent.Show, () => {
        $modal.style.left = `${scrollLeft + viewportWidth / 2 - $modal.offsetWidth / 2}px`
      })
    }

    // Window
    const $window = createEl('div', {
      className: `ipe-ui ipe-modal-modal__window ipe-modal-size--${this.options.sizeClass || 'auto'} ipe-modal-plugin--${
        this.pluginName
      }`,
    }) as HTMLDivElement & { modal: IPEModal }
    $window.modal = this

    // Header
    const $header = createEl('div', { className: 'ipe-modal-modal__header' })

    const titleId = `${this.modalId}-title`
    const $title = createEl('h2', {
      className: 'ipe-modal-modal__title',
      attrs: { id: titleId, role: 'heading', 'aria-level': '2' },
    }) as HTMLHeadingElement
    $modal.setAttribute('aria-labelledby', titleId)

    const $icons = createEl('div', { className: 'ipe-modal-modal__icons' })

    if (this.options.closeIcon) {
      const closeBtn = createEl('button', {
        className: 'ipe-modal-modal__close',
        attrs: { type: 'button', 'aria-label': this.options.closeLabel ?? 'Close' },
        html: '&times;',
      }) as HTMLButtonElement
      closeBtn.addEventListener('click', () => {
        let proceed = true
        if (typeof this.options.onClickClose === 'function') {
          const res = this.options.onClickClose(this)
          if (res === false) proceed = false
        } else if (this.options.onClickClose === false) {
          proceed = false
        }
        if (proceed) this.close()
      })
      $icons.appendChild(closeBtn)
    }

    $header.append($title, $icons)

    // Enable drag (only when no backdrop)
    if (this.options.draggable && hasBackdrop) {
      this.options.draggable = false
    }
    if (this.options.draggable) {
      $header.style.userSelect = 'none'
      $header.addEventListener('pointerdown', this.onDragStart.bind(this))
      $modal.classList.add('ipe-is-draggable')
    }
    const resizable = this.options.resizable ?? this.options.draggable
    const $resizeHandles =
      resizable && !hasBackdrop
        ? RESIZE_EDGES.map((edge) => {
            const handle = createEl('div', {
              className: `ipe-modal-modal__resize ipe-modal-modal__resize--${edge}`,
              attrs: { 'aria-hidden': 'true' },
            })
            handle.addEventListener('pointerdown', (e) => this.onResizeStart(e, edge))
            return handle
          })
        : []

    // Content
    const $content = createEl('div', { className: 'ipe-modal-modal__content' })

    // Footer (buttons)
    const $footer = createEl('div', { className: 'ipe-modal-modal__footer' })

    const $btnsLeft = createEl('div', {
      className: 'ipe-modal-modal__buttons ipe-modal-modal__buttons--left',
    })

    const $btnsRight = createEl('div', {
      className: 'ipe-modal-modal__buttons ipe-modal-modal__buttons--right',
    })

    $footer.append($btnsLeft, $btnsRight)

    $window.append($header, $content, $footer, ...$resizeHandles)
    $modal.appendChild($window)

    // store refs
    this.$backdrop = $backdrop
    this.$modal = $modal
    this.$window = $window
    this.$header = $header
    this.$title = $title
    this.$icons = $icons
    this.$content = $content
    this.$footer = $footer
    this.$buttonsLeft = $btnsLeft as HTMLDivElement
    this.$buttonsRight = $btnsRight as HTMLDivElement

    // content + title + buttons
    if (this.options.title) this.setTitle(this.options.title)
    if (this.options.content) this.setContent(this.options.content)
    if (this.options.buttons?.length) {
      this.setButtons(this.options.buttons)
    } else {
      // hide footer if no buttons
      $footer.style.display = 'none'
    }

    // position helpers & classes
    if (this.options.center) this.$modal.classList.add('ipe-is-centered')
    if (this.options.fitScreen) this.$modal.classList.add('ipe-is-fullscreen')
    if (this.options.narrowFullscreen) this.$modal.classList.add('ipe-is-narrow-fullscreen')
    if (this.options.iconButtons) this.$header.classList.add('ipe-has-icon-buttons')
    if (this.options.className) {
      this.$window.classList.add(...this.options.className.split(/[\s\.#+]+/g).filter(Boolean))
    }

    // fixedHeight 支持：true => 使用 CSS 布局；number => 直接设定高度
    if (typeof this.options.fixedHeight === 'number') {
      this.$window.style.height = `${Math.max(0, this.options.fixedHeight)}px`
    } else if (this.options.fixedHeight === true) {
      this.$window.classList.add('ipe-is-fixed-height')
    }

    // interactions - backdrop close
    if ($backdrop) {
      $backdrop.addEventListener('pointerup', (e) => {
        if (e.target !== $backdrop) return
        if (this.options.outSideClose) return void this.close()
        // Locked backdrop: a quick pulse says "answer the window first"
        this.flash()
      })
    }

    // Bring draggable modal to front when clicking inside the window
    if (this.options.draggable) {
      $window.addEventListener('pointerdown', (e) => {
        if (e.target && $window.contains(e.target as Node)) {
          this.bringToFront()
        }
      })
    }

    // keyboard
    this.onKeyDown = this.onKeyDown.bind(this)

    // lifecycle: init
    this.emit(IPEModalEvent.Init)
    return this
  }

  show(): this {
    if (!this.$modal) this.init()
    if (!this.$modal) throw new Error('Failed to initialize modal')
    if (this.isOpen) return this // 避免重复 show

    // beforeShow lifecycle (cancelable)
    {
      const allowedByEvent = this.emit(IPEModalEvent.BeforeShow, true)
      const allowedByHook = this.options.beforeShow ? this.options.beforeShow(this) !== false : true
      if (!allowedByEvent || !allowedByHook) return this
    }

    // save focus & trap
    this.lastFocused = (document.activeElement as HTMLElement) ?? null
    this.lastFocusVisible = !!this.lastFocused?.matches?.(':focus-visible')

    // mount nodes
    if (this.$backdrop) document.body.appendChild(this.$backdrop)
    document.body.appendChild(this.$modal)

    // lock body scroll if needed (only for backdrop modals)
    if (this.isSoleScrollLock()) STACK.lockBodyScroll()

    requestAnimationFrame(() => {
      this.$backdrop?.classList.add('ipe-is-open')
      this.$modal!.classList.add('ipe-is-open')
      this.applyAnimation(true)
      this.focusFirst()
    })

    document.addEventListener('keydown', this.onKeyDown)
    STACK.push(this)

    this.isOpen = true
    this.options.onShow?.(this)
    this.emit(IPEModalEvent.Show)

    // auto close
    const closeAfterTime =
      typeof this.options.closeAfter === 'number'
        ? this.options.closeAfter
        : this.options.closeAfter?.time
    const resetOnHover =
      typeof this.options.closeAfter === 'number' ? true : this.options.closeAfter?.resetOnHover
    if (closeAfterTime) {
      this.startCloseTimer(closeAfterTime)
      if (resetOnHover) {
        this.$window?.addEventListener('mouseenter', this.stopCloseTimer)
        this.$window?.addEventListener('mouseleave', () => this.startCloseTimer(closeAfterTime))
      }
    }

    return this
  }

  close(): this {
    if (!this.isOpen) return this

    // beforeClose lifecycle (cancelable)
    {
      const allowedByEvent = this.emit(IPEModalEvent.BeforeClose, true)
      const allowedByHook = this.options.beforeClose
        ? this.options.beforeClose(this) !== false
        : true
      if (!allowedByEvent || !allowedByHook) return this
    }

    this.applyAnimation(false)
    if (this.isToast) {
      this.emit(IPEModalEvent.Close)
      this.emit(IPEModalEvent.ToastClose)
    } else {
      this.$backdrop?.classList.remove('ipe-is-open')
      this.$modal?.classList.remove('ipe-is-open')
      this.emit(IPEModalEvent.Close)
    }

    // Destroy after the leave animation: prefer CSS events, fall back to the configured duration
    const fallback = this.isAnimationDisabled() ? 0 : (this.options.animationSpeed ?? 200)
    let done = false
    const finish = () => {
      if (done) return
      done = true
      this.destroy()
      this.options.onClose?.(this)
    }
    if (fallback > 0 && this.$window) {
      this.$window.addEventListener('transitionend', finish, { once: true })
      this.$window.addEventListener('animationend', finish, { once: true })
      window.setTimeout(finish, fallback + 20)
    } else {
      window.setTimeout(finish, fallback)
    }

    return this
  }

  /** Immediately removes DOM and listeners */
  destroy(): this {
    if (this._isDestroyed) return this
    // Set before anything runs: Destroy listeners (e.g. core's ModalService) call destroy() again
    this._isDestroyed = true

    this.stopCloseTimer()
    document.removeEventListener('keydown', this.onKeyDown)

    // cleanup drag listeners if any
    if (this.isDragging) this.stopDrag()
    if (this.resizing) this.stopResize()

    this.$window?.removeEventListener('mouseenter', this.stopCloseTimer)

    if (this.isToast) {
      // Toast: only remove window node
      if (this.$window?.parentElement) this.$window.parentElement.removeChild(this.$window)
      // Remove from TOASTS registry
      const idx = TOASTS.indexOf(this)
      if (idx !== -1) TOASTS.splice(idx, 1)
    } else {
      if (this.$backdrop?.parentElement) this.$backdrop.parentElement.removeChild(this.$backdrop)
      if (this.$modal?.parentElement) this.$modal.parentElement.removeChild(this.$modal)
      STACK.remove(this)
      // unlock body scroll if this was the last locking modal
      if (this.isSoleScrollLock()) STACK.unlockBodyScroll()
    }

    this.isOpen = false

    // Restore focus the way the modal was opened: closing with Esc counts as keyboard input, so a
    // plain focus() would ring the opener even after a mouse click opened the modal.
    this.lastFocused?.focus?.({ focusVisible: this.lastFocusVisible } as FocusOptions)

    this.emit(IPEModalEvent.Destroy)
    return this
  }

  // ------------------------------ getters ------------------------------- //
  get$backdrop(): HTMLDivElement | undefined {
    return this.$backdrop
  }
  get$modal(): HTMLDivElement {
    return assertEl(this.$modal!, 'modal')
  }
  get$window(): HTMLDivElement {
    return assertEl(this.$window!, 'window')
  }
  get$header(): HTMLDivElement {
    return assertEl(this.$header!, 'header')
  }
  get$title(): HTMLHeadingElement {
    return assertEl(this.$title!, 'title')
  }
  get$content(): HTMLDivElement {
    return assertEl(this.$content!, 'content')
  }
  get$icons(): HTMLDivElement {
    return assertEl(this.$icons!, 'icons')
  }
  get$buttons(type?: 'buttons' | 'leftButtons' | 'rightButtons') {
    if (type === 'leftButtons') return assertEl(this.$buttonsLeft!, 'leftButtons')
    if (type === 'rightButtons') return assertEl(this.$buttonsRight!, 'rightButtons')
    return assertEl(this.$footer!, 'buttons')
  }

  // ------------------------------ content ------------------------------- //
  setTitle(title: AnyContent): this {
    const el = this.get$title()
    el.innerHTML = ''
    el.append(toNode(title))
    return this
  }

  setContent(content: AnyContent, method: 'replace' | 'append' | 'prepend' = 'replace'): this {
    const el = this.get$content()
    if (method === 'replace') {
      el.innerHTML = ''
      el.append(toNode(content))
    } else if (method === 'append') {
      el.append(toNode(content))
    } else {
      el.prepend(toNode(content))
    }
    return this
  }

  setIcons(icons: { className: string; method: () => void }[]): this {
    const wrap = this.get$icons()
    wrap.innerHTML = ''
    for (const ic of icons) {
      const btn = createEl('button', {
        className: `ipe-modal-modal__icon ${ic.className}`,
        attrs: { type: 'button' },
      }) as HTMLButtonElement
      btn.addEventListener('click', ic.method)
      wrap.appendChild(btn)
    }
    return this
  }

  setButtons(buttons: Partial<IPEModalButtonOptions>[], area?: HTMLElement): this {
    const left = this.$buttonsLeft!
    const right = this.$buttonsRight!
    ;[left, right].forEach((c) => (c.innerHTML = ''))
    this.buttonElsLeft = []
    this.buttonElsRight = []
    this.keyMap.clear()

    const target = area ?? this.$footer!

    if (target === this.$footer) {
      // Use footer containers (with sides)
      buttons.forEach((b) => this.addButton(b))
      if (buttons.length === 0) this.$footer!.style.display = 'none'
    } else {
      // Custom area: render buttons directly into the provided container
      target.innerHTML = ''
      for (const b of buttons) {
        const el = this.generateButton(b)
        target.appendChild(el)
      }
    }

    return this
  }

  generateButton(opts: Partial<IPEModalButtonOptions>): HTMLButtonElement | HTMLAnchorElement {
    const type = opts.type ?? 'button'
    const base = (
      type === 'link' ? createEl('a') : createEl('button', { attrs: { type: 'button' } })
    ) as HTMLAnchorElement | HTMLButtonElement

    if (opts.id) base.id = opts.id
    base.className = `ipe-modal-btn ${opts.className ?? ''}`.trim()

    const labelNode = toNode(opts.label ?? 'OK')
    base.append(labelNode)

    if (type === 'link' && opts.href) (base as HTMLAnchorElement).href = opts.href

    // Click method
    if (opts.method) {
      base.addEventListener('click', (e) => {
        // Ignore click when temporarily disabled via enableAfter
        if ((base as any)._ipe_tmpDisabled) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
        opts.method!.call(base as any, e as MouseEvent, this)
      })
    }

    // Delayed close after click
    if (typeof opts.closeAfter === 'number' && opts.closeAfter >= 0) {
      base.addEventListener('click', () => {
        window.setTimeout(() => this.close(), opts.closeAfter as number)
      })
    }

    // Enable after N ms (works for <a> and <button>)
    if (typeof opts.enableAfter === 'number' && opts.enableAfter > 0) {
      if (type === 'button') base.setAttribute('disabled', 'true')
      ;(base as any)._ipe_tmpDisabled = true
      base.setAttribute('aria-disabled', 'true')
      const unblock = () => {
        if (type === 'button') base.removeAttribute('disabled')
        delete (base as any)._ipe_tmpDisabled
        base.removeAttribute('aria-disabled')
      }
      window.setTimeout(unblock, opts.enableAfter)
    }

    // Keyboard shortcut mapping (supports modifiers like ctrl/alt/shift/meta, with '+', '-' or space separators)
    if (opts.keyPress) {
      const raw = String(opts.keyPress)
      // allow multiple alternatives via comma or pipe
      const combos = raw
        .split(/[\,\|]+/g)
        .map((s) => s.trim())
        .filter(Boolean)
      for (const c of combos) {
        const norm = normalizeKeyComboString(c)
        if (norm) this.keyMap.set(norm, base)
      }
    }

    return base
  }

  /** Dynamically add button(s) into footer. Supports insertion index per side. */
  addButton(opts: Partial<IPEModalButtonOptions>, index?: number): this {
    if (this.$footer) this.$footer.style.display = ''

    const side = opts.side ?? 'right'
    const container = side === 'left' ? this.$buttonsLeft! : this.$buttonsRight!
    const list = side === 'left' ? this.buttonElsLeft : this.buttonElsRight
    const el = this.generateButton(opts)

    const insertAt = Math.max(0, Math.min(index ?? list.length, list.length))
    if (insertAt >= container.children.length) container.appendChild(el)
    else container.insertBefore(el, container.children[insertAt])
    list.splice(insertAt, 0, el)
    return this
  }

  /** Remove button by element / id / global index (left first, then right). */
  removeButton(target: number | string | HTMLElement | '*'): this {
    const left = this.buttonElsLeft
    const right = this.buttonElsRight
    const combined = [...left, ...right]

    let el: HTMLElement | null = null
    if (target === '*') {
      combined.forEach((e) => e.remove())
      this.buttonElsLeft = []
      this.buttonElsRight = []
      this.keyMap.clear()
      if (this.$footer) this.$footer.style.display = 'none'
      return this
    }
    if (typeof target === 'number') el = combined[target] ?? null
    else if (typeof target === 'string') el = combined.find((e) => e.id === target) ?? null
    else if (target instanceof HTMLElement) el = combined.find((e) => e === target) ?? null

    if (!el) return this

    // 同步移除 keyMap 中的快捷键映射（若存在）
    for (const [k, v] of this.keyMap.entries()) if (v === el) this.keyMap.delete(k)

    let idx = left.indexOf(el as any)
    if (idx !== -1) {
      left.splice(idx, 1)
      el.parentElement?.removeChild(el)
    } else {
      idx = right.indexOf(el as any)
      if (idx !== -1) {
        right.splice(idx, 1)
        el.parentElement?.removeChild(el)
      }
    }

    if (left.length === 0 && right.length === 0 && this.$footer) this.$footer.style.display = 'none'
    return this
  }

  changePreviewState(): this {
    this.get$modal().classList.toggle('ipe-is-fullscreen')
    return this
  }

  setModalHeight(
    offset: number,
    option: 'height' | 'min-height' | 'max-height' = 'height'
  ): number {
    const win = this.get$window()
    const h = Math.max(0, window.innerHeight - offset)
    ;(win.style as any)[option] = `${h}px`
    return h
  }

  setOptions<T extends keyof IPEModalOptions>(option: T, value: IPEModalOptions[T]): this
  setOptions(options: Partial<IPEModalOptions>): this
  setOptions(a: any, b?: any): this {
    if (typeof a === 'string') {
      ;(this.options as any)[a] = b
    } else {
      Object.assign(this.options, a)
    }
    return this
  }

  setPluginName(name: string): this {
    if (this.$window) {
      this.$window.className = this.$window.className.replace(
        `ipe-modal-plugin--${this.pluginName}`,
        `ipe-modal-plugin--${name}`
      )
    }
    this.pluginName = name
    return this
  }

  // ------------------------------ helpers ------------------------------- //
  private applyAnimation(show: boolean) {
    const modal = this.get$modal()
    const win = this.get$window()
    const bdp = this.$backdrop

    const animWin = this.options.modalAnimation ?? this.options.animation
    const nameWin =
      typeof animWin === 'string' ? animWin : animWin && (show ? animWin.show : animWin.hide)
    const animBdp = this.options.backdropAnimation ?? this.options.animation
    const nameBdp =
      typeof animBdp === 'string' ? animBdp : animBdp && (show ? animBdp.show : animBdp.hide)

    if (nameWin) {
      modal.style.removeProperty('transition')
      // A drag leaves an inline `animation: none`, whose 0s duration would make this animation
      // finish at once: clear the shorthand before naming the animation
      win.style.removeProperty('animation')
      win.style.animationName = nameWin
    } else {
      modal.style.transition = 'none'
      win.style.animation = 'none'
    }

    if (bdp) {
      if (nameBdp) bdp.style.removeProperty('transition')
      else bdp.style.transition = 'none'
    }
  }

  private _hooks: { type: IPEModalEvent; listener: IPEModalHook }[] = []
  on(type: IPEModalEvent, listener: IPEModalHook) {
    this._hooks.push({ type, listener })
    return () => this.off(type, listener)
  }
  off(type: IPEModalEvent, listener?: IPEModalHook) {
    this._hooks = this._hooks.filter(
      (event) => event.type !== type || (listener !== undefined && event.listener !== listener)
    )
    return this
  }
  once(type: IPEModalEvent, listener: IPEModalHook) {
    const dispose = this.on(type, (ev) => {
      dispose()
      return listener(ev)
    })
    return dispose
  }
  private emit(type: IPEModalEvent, cancelable?: boolean): boolean {
    // Fire internal hooks first
    const hooks = this._hooks.filter((event) => event.type === type)
    let proceed = true
    for (const hook of hooks) {
      const ev = new CustomEvent(type, { detail: this, cancelable })
      const ret = hook.listener(ev)
      if (ev.defaultPrevented) proceed = false
      if (ret === false) proceed = false
      if (!proceed) break
    }

    // Then dispatch a DOM event for external listeners
    const target = this.$modal ?? document.body
    const domEv = new CustomEvent(type, { detail: this, cancelable })
    const dispatched = target.dispatchEvent(domEv)
    if (!dispatched || domEv.defaultPrevented) proceed = false

    return proceed
  }

  private focusFirst() {
    const modal = this.get$modal()
    const fs = getFocusable(modal)
    // Floating windows are positioned using the page scroll offset at open time.
    if (fs.length) fs[0].focus({ preventScroll: !this.$backdrop })
    else modal.focus({ preventScroll: true })
  }

  private onKeyDown(e: KeyboardEvent) {
    // Only top-most modal responds（Toast 不绑定全局 keydown）
    if (STACK.top() !== this) return

    // Close on ESC regardless of current focus
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
      return
    }

    // Focus trap only when focus is inside current modal
    const modal = this.get$modal()
    if (!modal.contains(document.activeElement)) return

    if (e.key === 'Tab') {
      const f = getFocusable(modal)
      if (!f.length) return
      const first = f[0]
      const last = f[f.length - 1]
      const active = document.activeElement as HTMLElement
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }

    const hasModifier = e.ctrlKey || e.altKey || e.metaKey // 注意：此处的shift被故意忽略
    const target = e.target as HTMLElement
    // 如果正处于输入状态，并且没有任何修饰键被按下，则忽略快捷键处理
    if (
      !hasModifier &&
      (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)
    ) {
      return // skip inputs
    }

    // button keyPress mapping with modifiers（O(1) 查表）
    const combo = getKeyComboFromEvent(e)
    const hit = this.keyMap.get(combo)
    if (hit) {
      e.preventDefault()
      ;(hit as HTMLElement).click()
      return
    }
  }

  private startCloseTimer = (ms: number) => {
    this.stopCloseTimer()
    this.closeTimer = window.setTimeout(() => this.close(), ms)
  }

  private stopCloseTimer = () => {
    if (this.closeTimer) window.clearTimeout(this.closeTimer)
    this.closeTimer = undefined
  }

  setZIndex(z: number) {
    // ensure modal is above its backdrop
    if (this.$backdrop) this.$backdrop.style.zIndex = String(z)
    if (this.$modal) this.$modal.style.zIndex = String(z + 1)
  }

  /** A quick pulse of the window, to point the user at it. */
  flash(): this {
    const $window = this.$window
    if (!$window) return this
    clearTimeout(this.staticPulse)
    $window.classList.add('ipe-is-static')
    this.staticPulse = setTimeout(() => $window.classList.remove('ipe-is-static'), 150)
    return this
  }

  /** Bring this modal to the top of the stack. */
  bringToFront(): this {
    STACK.remove(this)
    STACK.push(this)
    return this
  }

  private isAnimationDisabled(): boolean {
    const anim = this.options.modalAnimation ?? this.options.animation
    return anim === false || anim == null
  }

  private locksBodyScroll(): boolean {
    return this.options.backdrop !== false && this.options.bodyScroll === false
  }

  /** True when this modal locks body scroll and no other open modal does. */
  private isSoleScrollLock(): boolean {
    return this.locksBodyScroll() && !STACK.stack.some((m) => m !== this && m.locksBodyScroll())
  }

  // ------------------------------ drag handlers ------------------------------- //
  private onDragStart(e: PointerEvent): void {
    // Only when no backdrop & draggable
    if (this.options.backdrop !== false || !this.options.draggable) return
    // Controls in the header (the close button) are clicked, not dragged
    if ((e.target as Element).closest('button, a, input, select, textarea')) return
    // Primary button or a touch only; a second finger does not restart the drag
    if (e.button !== 0 || this.isDragging) return

    e.preventDefault()

    this.isDragging = true
    this.dragPointerId = e.pointerId

    // Re-stack on drag start
    this.bringToFront()

    this.dragStartX = e.clientX
    this.dragStartY = e.clientY

    const modal = this.get$modal()
    const rect = modal.getBoundingClientRect()

    this.modalStartX = rect.left + window.pageXOffset
    this.modalStartY = rect.top + window.pageYOffset

    // switch to left/top positioning for dragging
    modal.style.transform = 'none'
    modal.style.left = `${this.modalStartX}px`
    modal.style.top = `${this.modalStartY}px`

    document.addEventListener('pointermove', this.onDragMove)
    document.addEventListener('pointerup', this.onDragEnd)
    // A touch the browser takes over ends with pointercancel and never sends pointerup: without
    // this the window stays in the drag and follows every later pointer
    document.addEventListener('pointercancel', this.onDragEnd)

    modal.classList.add('ipe-is-dragging')
  }

  private onDragMove = (e: PointerEvent): void => {
    if (!this.isDragging || e.pointerId !== this.dragPointerId) return
    e.preventDefault()

    const modal = this.get$modal()
    const { width } = modal.getBoundingClientRect()
    const header = this.get$header().getBoundingClientRect()
    // Keep part of the header on screen, so the window can always be dragged back or closed. The
    // visual viewport is what a pinch-zoomed touch screen shows.
    const view = window.visualViewport
    const viewLeft = view?.pageLeft ?? window.scrollX
    const viewTop = view?.pageTop ?? window.scrollY
    const visible = dragKeepVisible(width)
    const minX = viewLeft + visible - width
    const maxX = viewLeft + (view?.width ?? window.innerWidth) - visible
    const minY = viewTop
    const maxY = viewTop + (view?.height ?? window.innerHeight) - header.height

    const newX = this.modalStartX + e.clientX - this.dragStartX
    const newY = this.modalStartY + e.clientY - this.dragStartY

    modal.style.left = `${Math.min(Math.max(newX, minX), maxX)}px`
    modal.style.top = `${Math.min(Math.max(newY, minY), maxY)}px`
  }

  private onDragEnd = (e: PointerEvent): void => {
    if (e.pointerId === this.dragPointerId) this.stopDrag()
  }

  private stopDrag(): void {
    if (!this.isDragging) return

    this.isDragging = false
    this.dragPointerId = -1

    document.removeEventListener('pointermove', this.onDragMove)
    document.removeEventListener('pointerup', this.onDragEnd)
    document.removeEventListener('pointercancel', this.onDragEnd)

    this.get$modal().classList.remove('ipe-is-dragging')
    // 移除 ipe-is-dragging 会让窗口重播进入动画，故以内联 animation: none 关掉动画；
    // 不要在此之后再设置 animation-name，否则动画会重新播放
    this.get$window().style.animation = 'none'
  }

  // ------------------------------ resize handlers ------------------------------ //
  private onResizeStart(e: PointerEvent, edge: ResizeEdge): void {
    if (e.button !== 0 || this.resizing || this.isDragging) return
    e.preventDefault()
    e.stopPropagation()
    this.bringToFront()

    const modal = this.get$modal()
    const host = modal.getBoundingClientRect()
    const win = this.get$window().getBoundingClientRect()
    this.resizing = {
      edge,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      width: win.width,
      height: win.height,
      left: win.left + window.scrollX,
      top: win.top + window.scrollY,
      offsetX: win.left - host.left,
      offsetY: win.top - host.top,
    }
    // Same left/top positioning as a drag, so the north and west edges can move the window
    modal.style.transform = 'none'
    modal.style.left = `${host.left + window.scrollX}px`
    modal.style.top = `${host.top + window.scrollY}px`

    document.addEventListener('pointermove', this.onResizeMove)
    document.addEventListener('pointerup', this.onResizeEnd)
    document.addEventListener('pointercancel', this.onResizeEnd)
    modal.classList.add('ipe-is-resizing')
  }

  private onResizeMove = (e: PointerEvent): void => {
    const start = this.resizing
    if (!start || e.pointerId !== start.pointerId) return
    e.preventDefault()

    // The moving edge stops at the visual viewport's edge; an edge already off screen (the window
    // was dragged partly out) cannot go further out.
    const view = window.visualViewport
    const viewLeft = view?.pageLeft ?? window.scrollX
    const viewTop = view?.pageTop ?? window.scrollY
    const viewRight = viewLeft + (view?.width ?? window.innerWidth)
    const viewBottom = viewTop + (view?.height ?? window.innerHeight)
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    const right = start.left + start.width
    const bottom = start.top + start.height

    let { left, top, width, height } = start
    if (start.edge.includes('e')) {
      width = Math.min(start.width + dx, Math.max(right, viewRight) - left)
    }
    if (start.edge.includes('w')) {
      left = Math.max(start.left + dx, Math.min(start.left, viewLeft))
      left = Math.min(left, right - RESIZE_MIN_WIDTH)
      width = right - left
    }
    if (start.edge.includes('s')) {
      height = Math.min(start.height + dy, Math.max(bottom, viewBottom) - top)
    }
    if (start.edge.includes('n')) {
      top = Math.max(start.top + dy, Math.min(start.top, viewTop))
      top = Math.min(top, bottom - RESIZE_MIN_HEIGHT)
      height = bottom - top
    }
    width = Math.max(width, RESIZE_MIN_WIDTH)
    height = Math.max(height, RESIZE_MIN_HEIGHT)

    const modal = this.get$modal()
    const win = this.get$window()
    modal.style.left = `${left - start.offsetX}px`
    modal.style.top = `${top - start.offsetY}px`
    win.style.width = `${width}px`
    win.style.height = `${height}px`
    win.classList.add('ipe-is-resized')
  }

  private onResizeEnd = (e: PointerEvent): void => {
    if (e.pointerId === this.resizing?.pointerId) this.stopResize()
  }

  private stopResize(): void {
    if (!this.resizing) return
    this.resizing = undefined
    document.removeEventListener('pointermove', this.onResizeMove)
    document.removeEventListener('pointerup', this.onResizeEnd)
    document.removeEventListener('pointercancel', this.onResizeEnd)
    this.get$modal().classList.remove('ipe-is-resizing')
    // As after a drag: keep the open animation from replaying
    this.get$window().style.animation = 'none'
  }

  // ------------------------------ toast ------------------------------- //
  /** Show as toast (no backdrop, container stack). */
  showToast(
    options: Partial<{
      position: IPEModalNotifyPosition
    }>
  ): this {
    if (!this.$window) this.init()
    const container = ensureToastContainer(options.position ?? 'top right')
    const win = this.get$window()
    this.isToast = true
    win.style.pointerEvents = 'auto' // allow interactions on toast

    // 让 Toast 也具备进入动画
    this.applyAnimation(true)

    container.appendChild(win)

    // auto close (default 3000ms; hover to pause)
    const closeAfterTime =
      (typeof this.options.closeAfter === 'number'
        ? this.options.closeAfter
        : this.options.closeAfter?.time) ?? 3000
    const resetOnHover =
      (typeof this.options.closeAfter === 'number'
        ? true
        : this.options.closeAfter?.resetOnHover) ?? true
    if (closeAfterTime > 0) {
      this.startCloseTimer(closeAfterTime)
      if (resetOnHover) {
        win.addEventListener('mouseenter', this.stopCloseTimer)
        win.addEventListener('mouseleave', () => this.startCloseTimer(closeAfterTime))
      }
    }

    this.isOpen = true
    this.options.onShow?.(this)
    TOASTS.push(this)
    this.emit(IPEModalEvent.ToastShow)
    this.emit(IPEModalEvent.Show)
    return this
  }

  // ------------------------------ static helpers --------------------------- //
  static show(options: Partial<IPEModalOptions>) {
    const m = new this(options)
    return m.init().show()
  }

  static createObject(options: Partial<IPEModalOptions>) {
    return new this(options)
  }

  static close(modalId?: string | HTMLElement) {
    // 先找 modal 堆栈，再找 toast
    if (!modalId) {
      const top = STACK.top()
      top?.close()
      return top
    }
    const id = typeof modalId === 'string' ? modalId : modalId.id
    const modal = STACK.stack.find((m) => m.modalId === id)
    if (modal) {
      modal.close()
      return modal
    }
    const toast = TOASTS.find((t) => t.modalId === id)
    toast?.close()
    return toast
  }

  static closeAll(group?: string | string[], except?: string | string[]) {
    // 统一关闭：Modal + Toast
    const groups = group ? [group].flat() : []
    const excepts = except ? [except].flat() : []
    const matches = (m: IPEModal) =>
      (!groups.length || groups.includes(m.pluginName)) && !excepts.includes(m.modalId)

    // close modals from top to bottom to respect stacking
    ;[...STACK.stack]
      .reverse()
      .filter(matches)
      .forEach((m) => m.close())
    ;[...TOASTS].filter(matches).forEach((t) => t.close())

    return STACK.top() ?? new IPEModal()
  }

  static removeAll() {
    STACK.removeAll()
    ;[...TOASTS].forEach((t) => t.destroy())
  }

  static dialog(
    options: Partial<IPEModalOptions>,
    callback?: (e: MouseEvent, m: IPEModal) => void
  ) {
    const m = new this({
      sizeClass: 'dialog',
      buttons: [
        {
          label: 'OK',
          className: 'ipe-is-primary ipe-is-ghost',
          method: (e, mm) => {
            callback?.(e, mm)
            if (!e.defaultPrevented) m.close()
          },
          keyPress: 'Enter',
        },
      ],
      ...options,
    })
    return m.init().show()
  }

  /**
   * The callback runs exactly once: `true` from OK, `false` from Cancel or from any other way the
   * dialog goes away (Esc, ×, backdrop, destroy). Callers await it, so it must never be skipped.
   */
  static confirm(
    options: Partial<IPEModalOptions> &
      Partial<{
        okBtn: Partial<Pick<IPEModalButtonOptions, 'label' | 'className'>>
        cancelBtn: Partial<Pick<IPEModalButtonOptions, 'label' | 'className'>>
      }>,
    callback: (result: boolean, m: IPEModal, ev?: MouseEvent) => void
  ) {
    options.title ??= 'Confirm'
    options.content ??= 'Are you sure you want to perform this action?'
    const ok = options.okBtn ?? { label: 'OK', className: 'ipe-is-primary ipe-is-ghost' }
    const cancel = options.cancelBtn ?? { label: 'Cancel', className: 'ipe-is-danger ipe-is-ghost' }
    let answered = false
    const answer = (result: boolean, m: IPEModal, ev?: MouseEvent) => {
      if (answered) return
      answered = true
      callback(result, m, ev)
    }
    const m = new this({
      sizeClass: 'dialog',
      ...options,
      buttons: [
        {
          label: cancel.label,
          className: cancel.className,
          keyPress: 'n',
          method: (e, m) => {
            answer(false, m, e)
            m.close()
          },
        },
        {
          label: ok.label,
          className: ok.className,
          keyPress: 'y',
          method: (e, m) => {
            answer(true, m, e)
            if (!e.defaultPrevented) m.close()
          },
        },
      ],
    })
    m.on(IPEModalEvent.Destroy, () => answer(false, m))
    return m.init().show()
  }

  static getDefaultNotifyIcon(type: IPEModalNotifyType) {
    switch (type) {
      case 'success':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="icon icon-tabler icons-tabler-filled icon-tabler-circle-check"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-1.293 5.953a1 1 0 0 0 -1.32 -.083l-.094 .083l-3.293 3.292l-1.293 -1.292l-.094 -.083a1 1 0 0 0 -1.403 1.403l.083 .094l2 2l.094 .083a1 1 0 0 0 1.226 0l.094 -.083l4 -4l.083 -.094a1 1 0 0 0 -.083 -1.32z" />
          </svg>
        )
      case 'error':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="icon icon-tabler icons-tabler-filled icon-tabler-alert-triangle"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M12 1.67c.955 0 1.845 .467 2.39 1.247l.105 .16l8.114 13.548a2.914 2.914 0 0 1 -2.307 4.363l-.195 .008h-16.225a2.914 2.914 0 0 1 -2.582 -4.2l.099 -.185l8.11 -13.538a2.914 2.914 0 0 1 2.491 -1.403zm.01 13.33l-.127 .007a1 1 0 0 0 0 1.986l.117 .007l.127 -.007a1 1 0 0 0 0 -1.986l-.117 -.007zm-.01 -7a1 1 0 0 0 -.993 .883l-.007 .117v4l.007 .117a1 1 0 0 0 1.986 0l.007 -.117v-4l-.007 -.117a1 1 0 0 0 -.993 -.883z" />
          </svg>
        )
      case 'warning':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="icon icon-tabler icons-tabler-filled icon-tabler-alert-circle"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M12 2c5.523 0 10 4.477 10 10a10 10 0 0 1 -19.995 .324l-.005 -.324l.004 -.28c.148 -5.393 4.566 -9.72 9.996 -9.72zm.01 13l-.127 .007a1 1 0 0 0 0 1.986l.117 .007l.127 -.007a1 1 0 0 0 0 -1.986l-.117 -.007zm-.01 -8a1 1 0 0 0 -.993 .883l-.007 .117v4l.007 .117a1 1 0 0 0 1.986 0l.007 -.117v-4l-.007 -.117a1 1 0 0 0 -.993 -.883z" />
          </svg>
        )
      case 'info':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="icon icon-tabler icons-tabler-filled icon-tabler-info-circle"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M12 2c5.523 0 10 4.477 10 10a10 10 0 0 1 -19.995 .324l-.005 -.324l.004 -.28c.148 -5.393 4.566 -9.72 9.996 -9.72zm0 9h-1l-.117 .007a1 1 0 0 0 0 1.986l.117 .007v3l.007 .117a1 1 0 0 0 .876 .876l.117 .007h1l.117 -.007a1 1 0 0 0 .876 -.876l.007 -.117l-.007 -.117a1 1 0 0 0 -.764 -.857l-.112 -.02l-.117 -.006v-3l-.007 -.117a1 1 0 0 0 -.876 -.876l-.117 -.007zm.01 -3l-.127 .007a1 1 0 0 0 0 1.986l.117 .007l.127 -.007a1 1 0 0 0 0 -1.986l-.117 -.007z" />
          </svg>
        )
      case 'dialog':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="icon icon-tabler icons-tabler-outline icon-tabler-message-dots"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M12 11v.01" />
            <path d="M8 11v.01" />
            <path d="M16 11v.01" />
            <path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3z" />
          </svg>
        )
      case 'confirm':
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="icon icon-tabler icons-tabler-filled icon-tabler-copy-check"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M18.333 6a3.667 3.667 0 0 1 3.667 3.667v8.666a3.667 3.667 0 0 1 -3.667 3.667h-8.666a3.667 3.667 0 0 1 -3.667 -3.667v-8.666a3.667 3.667 0 0 1 3.667 -3.667zm-3.333 -4c1.094 0 1.828 .533 2.374 1.514a1 1 0 1 1 -1.748 .972c-.221 -.398 -.342 -.486 -.626 -.486h-10c-.548 0 -1 .452 -1 1v9.998c0 .32 .154 .618 .407 .805l.1 .065a1 1 0 1 1 -.99 1.738a3 3 0 0 1 -1.517 -2.606v-10c0 -1.652 1.348 -3 3 -3zm1.293 9.293l-3.293 3.292l-1.293 -1.292a1 1 0 0 0 -1.414 1.414l2 2a1 1 0 0 0 1.414 0l4 -4a1 1 0 0 0 -1.414 -1.414" />
          </svg>
        )
      default:
        return null
    }
  }
  static notify(
    type: IPEModalNotifyType,
    options: Partial<IPEModalOptions> &
      Partial<{
        icon: string | Element
        okBtn: Partial<Pick<IPEModalButtonOptions, 'label' | 'className'>>
        cancelBtn: Partial<Pick<IPEModalButtonOptions, 'label' | 'className'>>
        overrideOther: boolean
        position: IPEModalNotifyPosition
      }>,
    callback?: (result: boolean, modal: IPEModal, ev?: MouseEvent) => void
  ) {
    if (options?.overrideOther) {
      ;[...TOASTS].forEach((t) => t.close())
    }

    if (typeof options.title === 'undefined') {
      const defaultTitle = type || 'Notification'
      options.title = defaultTitle[0].toUpperCase() + defaultTitle.slice(1).toLowerCase()
    }
    const icon = options.icon ?? this.getDefaultNotifyIcon(type)
    if (icon) {
      if (icon instanceof Element) {
        icon.classList.add('ipe-modal-notify-icon')
      }
      options.title = (
        <>
          {icon}
          {options.title}
        </>
      )
    }

    // If it's a confirm toast
    if (type === 'confirm') {
      // do NOT auto close by default
      if (typeof options.closeAfter === 'undefined') {
        options.closeAfter = 0
      }
      // ensure ok button exists
      if (!options.okBtn) {
        options.okBtn = { label: 'OK' }
      }
    }

    if (options.okBtn) {
      if (typeof options.okBtn !== 'object') {
        options.okBtn = { label: 'OK' }
      }
      options.okBtn.label ??= 'OK'
      options.okBtn.className ??= 'ipe-is-primary ipe-is-text ipe-modal-ok-btn'
      ;(options.okBtn as Partial<IPEModalButtonOptions>).method = (e, m) => {
        callback?.(true, m, e)
        m.close()
      }
    }
    if (options.cancelBtn) {
      if (typeof options.cancelBtn !== 'object') {
        options.cancelBtn = { label: 'Cancel' }
      }
      options.cancelBtn.label ??= 'Cancel'
      options.cancelBtn.className ??= 'ipe-is-danger ipe-is-text ipe-modal-cancel-btn'
      ;(options.cancelBtn as Partial<IPEModalButtonOptions>).method = (e, m) => {
        callback?.(false, m, e)
        m.close()
      }
    }
    options.buttons = [options.cancelBtn, options.okBtn, ...(options.buttons ?? [])].filter(
      Boolean
    ) as Partial<IPEModalButtonOptions>[]

    const classes = `ipe-is-notify ipe-modal-type--${type || 'default'} ${options.className ?? ''}`
    const m = new this({
      ...options,
      className: classes,
      sizeClass: 'auto',
      center: false,
      fitScreen: false,
      closeIcon: true,
      outSideClose: false,
      bodyScroll: true,
      buttons: options.buttons ?? [],
    })
    m.setPluginName('toast')
    return m.showToast({
      position: options.position ?? 'top right',
    })
  }
}

// ------------------------------ toast utils ------------------------------- //
const TOASTS: IPEModal[] = []
function ensureToastContainer(position: IPEModalNotifyPosition = 'top right'): HTMLDivElement {
  const className = 'ipe-modal-toast-container'
  const id = `${className}-${position.replace(/[\s-\.|\/]+/g, '-')}`
  let el = document.getElementById(id) as HTMLDivElement | null
  if (!el) {
    el = createEl('div', {
      className: [className, ...position.split(' ').map((side) => `${className}--${side}`)].join(
        ' '
      ),
      attrs: { id, 'data-position': position },
    }) as HTMLDivElement
    document.body.appendChild(el)
  }
  return el
}
