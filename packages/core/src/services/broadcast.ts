import { InPageEdit, Service, type BroadcastMessages } from '@inpageedit/engine'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    /** Messages to and from InPageEdit in the other tabs of this wiki (same origin) */
    broadcast: BroadcastService
  }
}

/**
 * A message type. Declare types and their data by extending `BroadcastMessages` with
 * `declare module '@inpageedit/engine'`; data must survive `structuredClone` (no functions,
 * DOM nodes or class instances).
 */
export type BroadcastType = keyof BroadcastMessages & string
type Envelope = { type: string; data: unknown }

/**
 * The channel carries the major version: message types are public API and change shape only in
 * a major release. Do not use the full version: the CDN URL is not pinned, so a window opened
 * after an update loads a newer IPE than the tab that opened it.
 */
export const BROADCAST_CHANNEL = `inpageedit@${InPageEdit.version.split('.')[0]}`

export class BroadcastService extends Service {
  private channel?: BroadcastChannel
  private readonly listeners = new Map<string, Set<(data: any) => void>>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'broadcast', true)
    if (typeof BroadcastChannel === 'undefined') return
    ctx.effect(() => {
      const channel = (this.channel = new BroadcastChannel(BROADCAST_CHANNEL))
      channel.onmessage = ({ data }: MessageEvent<Envelope>) => {
        if (!data || typeof data.type !== 'string') return
        for (const listener of [...(this.listeners.get(data.type) ?? [])]) {
          try {
            listener(data.data)
          } catch (error) {
            this.ctx.logger('BROADCAST').error(data.type, error)
          }
        }
      }
      return () => {
        channel.close()
        this.channel = undefined
      }
    })
  }

  /** Send to the other tabs; this tab does not receive it */
  post<T extends BroadcastType>(type: T, data: BroadcastMessages[T]) {
    this.channel?.postMessage({ type, data } satisfies Envelope)
  }

  /** Listen to messages from the other tabs until the calling plugin is disposed */
  on<T extends BroadcastType>(type: T, listener: (data: BroadcastMessages[T]) => void) {
    return this.ctx.effect(() => {
      let set = this.listeners.get(type)
      if (!set) this.listeners.set(type, (set = new Set()))
      set.add(listener)
      return () => void set.delete(listener)
    })
  }
}
