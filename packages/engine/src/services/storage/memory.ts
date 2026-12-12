import type { KVStore, StorageDriver, StorageEntry } from './index.js'

export class MemoryKVStore implements KVStore {
  private readonly map = new Map<string, StorageEntry>()
  async get(key: string) {
    const entry = this.map.get(key)
    return entry && structuredClone(entry)
  }
  async set(key: string, entry: StorageEntry) {
    this.map.set(key, structuredClone(entry))
  }
  async delete(key: string) {
    this.map.delete(key)
  }
  async *entries(): AsyncIterable<[string, StorageEntry]> {
    for (const [key, entry] of [...this.map.entries()]) yield [key, structuredClone(entry)]
  }
  async clear() {
    this.map.clear()
  }
}

export class MemoryStorageDriver implements StorageDriver {
  private readonly stores = new Map<string, MemoryKVStore>()
  open(namespace: string, store: string): KVStore {
    const key = `${namespace}/${store}`
    let kv = this.stores.get(key)
    if (!kv) this.stores.set(key, (kv = new MemoryKVStore()))
    return kv
  }
}
