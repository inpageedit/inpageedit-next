import type { KVStore, StorageDriver, StorageEntry } from '@inpageedit/engine'
import { IDBPlus } from 'idb-plus'

class IDBKVStore implements KVStore {
  private readonly db: IDBPlus<string, StorageEntry>
  constructor(dbName: string, storeName: string) {
    this.db = new IDBPlus<string, StorageEntry>(dbName, storeName)
  }
  get(key: string) {
    return this.db.get(key)
  }
  async set(key: string, entry: StorageEntry) {
    await this.db.set(key, entry)
  }
  async delete(key: string) {
    await this.db.delete(key)
  }
  entries() {
    return this.db.entries()
  }
  clear() {
    return this.db.clear()
  }
}

/** One IndexedDB database per namespace, one object store per engine database. */
export class IDBStorageDriver implements StorageDriver {
  open(namespace: string, store: string): KVStore {
    return new IDBKVStore(namespace, store)
  }
}

class LocalStorageKVStore implements KVStore {
  constructor(private readonly prefix: string) {}
  private keyOf(key: string) {
    return `${this.prefix}${key}`
  }
  async get(key: string) {
    const raw = localStorage.getItem(this.keyOf(key))
    if (raw === null) return undefined
    try {
      return JSON.parse(raw) as StorageEntry
    } catch {
      return undefined
    }
  }
  async set(key: string, entry: StorageEntry) {
    localStorage.setItem(this.keyOf(key), JSON.stringify(entry))
  }
  async delete(key: string) {
    localStorage.removeItem(this.keyOf(key))
  }
  private ownKeys() {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(this.prefix)) keys.push(key)
    }
    return keys
  }
  async *entries(): AsyncIterable<[string, StorageEntry]> {
    for (const key of this.ownKeys()) {
      const entry = await this.get(key.slice(this.prefix.length))
      if (entry) yield [key.slice(this.prefix.length), entry]
    }
  }
  async clear() {
    for (const key of this.ownKeys()) localStorage.removeItem(key)
  }
}

/** Used where IndexedDB is unavailable (some private modes, sandboxed iframes). */
export class LocalStorageDriver implements StorageDriver {
  open(namespace: string, store: string): KVStore {
    return new LocalStorageKVStore(`${namespace}:${store}:`)
  }
}

export function createBrowserStorageDriver(): StorageDriver {
  return typeof indexedDB !== 'undefined' && indexedDB !== null
    ? new IDBStorageDriver()
    : new LocalStorageDriver()
}
