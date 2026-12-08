import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import { MemoryStorageDriver } from './memory.js'

export interface StorageEntry<T = unknown> {
  /** last update time (ms) */
  time: number
  value: T
  version?: number | string
}

/** One key-value store. Values must be structured-cloneable. */
export interface KVStore {
  get(key: string): Promise<StorageEntry | undefined>
  set(key: string, entry: StorageEntry): Promise<void>
  delete(key: string): Promise<void>
  entries(): AsyncIterable<[string, StorageEntry]>
  clear(): Promise<void>
}

/** Supplied by the host: IndexedDB in browsers, files in Node, memory in tests. */
export interface StorageDriver {
  open(namespace: string, store: string): KVStore
}

export interface StorageServiceConfig {
  driver?: StorageDriver
  /** Outermost prefix, e.g. "InPageEdit" */
  namespace?: string
}

export interface DatabaseOptions {
  /** Entries older than this (ms) read as missing. Default: never expire. */
  ttl?: number
  /** Entries written with another version read as missing. */
  version?: number | string
  /**
   * `wiki` (default) isolates the store per wiki, so hosts holding several wikis do not mix data.
   * `global` shares it across wikis.
   */
  scope?: 'wiki' | 'global'
}

declare module '../../InPageEdit.js' {
  interface InPageEdit {
    storage: StorageService
  }
}

export class Database<T = unknown> {
  constructor(
    readonly store: KVStore,
    readonly options: DatabaseOptions = {}
  ) {}

  private isValid(entry: StorageEntry | undefined, ttl = this.options.ttl): entry is StorageEntry {
    if (!entry) return false
    if (this.options.version !== undefined && entry.version !== this.options.version) return false
    if (ttl && ttl > 0 && ttl !== Infinity && Date.now() - entry.time > ttl) return false
    return true
  }

  async get(key: string, ttl?: number): Promise<T | undefined> {
    const entry = await this.store.get(key)
    return this.isValid(entry, ttl) ? (entry.value as T) : undefined
  }

  /** Read with metadata (e.g. for stale-while-revalidate). Ignores ttl. */
  async getEntry(key: string): Promise<StorageEntry<T> | undefined> {
    const entry = await this.store.get(key)
    return this.isValid(entry, Infinity) ? (entry as StorageEntry<T>) : undefined
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== undefined
  }

  /** `undefined` / `null` deletes the key. */
  async set(key: string, value: T | null | undefined): Promise<void> {
    if (value === undefined || value === null) return this.store.delete(key)
    await this.store.set(key, { time: Date.now(), value, version: this.options.version })
  }

  delete(key: string) {
    return this.store.delete(key)
  }

  async *entries(): AsyncIterable<[string, T]> {
    for await (const [key, entry] of this.store.entries()) {
      if (this.isValid(entry)) yield [key, entry.value as T]
    }
  }

  clear() {
    return this.store.clear()
  }
}

export class StorageService extends Service<StorageServiceConfig> {
  readonly driver: StorageDriver
  readonly namespace: string

  constructor(
    public ctx: InPageEdit,
    config: StorageServiceConfig = {}
  ) {
    super(ctx, 'storage', true)
    this.driver = config.driver ?? new MemoryStorageDriver()
    this.namespace = config.namespace || 'InPageEdit'
  }

  createDatabase<T = unknown>(name: string, options: DatabaseOptions = {}): Database<T> {
    const store = options.scope === 'global' ? name : `${this.ctx.root.apiService.wikiKey}|${name}`
    return new Database<T>(this.driver.open(this.namespace, store), options)
  }
}

export { MemoryStorageDriver }
