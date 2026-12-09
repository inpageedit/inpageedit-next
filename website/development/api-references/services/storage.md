# ctx.storage

异步键值存储。engine 层，在 Node.js 中同样可用。

浏览器中使用 IndexedDB，不可用时退回 localStorage。Node.js 中由宿主提供存储驱动，未提供时数据只保存在内存中。

## `createDatabase<T>(name, options?): Database<T>`

打开（不存在时创建）一个数据库。同名数据库共享数据。

| 选项 | 说明 |
| --- | --- |
| `ttl?: number` | 过期时间（毫秒）。超过时间的条目读取为 `undefined`；默认永不过期 |
| `version?: number \| string` | 数据版本。用其他版本写入的条目读取为 `undefined` |
| `scope?: 'wiki' \| 'global'` | `wiki`（默认）按 wiki 隔离；`global` 在多个 wiki 之间共享 |

```ts twoslash
const db = ctx.storage.createDatabase<{ count: number }>('my-plugin', {
  ttl: 24 * 60 * 60 * 1000,
})
await db.set('stats', { count: 1 })
const stats = await db.get('stats')
//    ^?
```

## `Database<T>`

所有方法都是异步的。值必须可以被结构化克隆（structured clone）。

| 方法 | 说明 |
| --- | --- |
| `get(key, ttl?): Promise<T \| undefined>` | 读取。`ttl` 覆盖数据库的过期时间 |
| `getEntry(key): Promise<StorageEntry<T> \| undefined>` | 读取值和写入时间 `{ value, time, version? }`，忽略过期时间，用于先返回旧值、再后台刷新 |
| `has(key): Promise<boolean>` | 是否存在未过期的值 |
| `set(key, value): Promise<void>` | 写入。`undefined` 或 `null` 删除该键 |
| `delete(key): Promise<void>` | 删除 |
| `entries(): AsyncIterable<[string, T]>` | 遍历所有有效条目：`for await (const [key, value] of db.entries())` |
| `clear(): Promise<void>` | 清空数据库 |

## 宿主配置

`InPageEditConfig.storage` 接受 `{ driver?, namespace? }`。`namespace` 是最外层前缀，默认 `InPageEdit`。驱动实现以下接口：

```ts
interface StorageDriver {
  open(namespace: string, store: string): KVStore
}

interface KVStore {
  get(key: string): Promise<StorageEntry | undefined>
  set(key: string, entry: StorageEntry): Promise<void>
  delete(key: string): Promise<void>
  entries(): AsyncIterable<[string, StorageEntry]>
  clear(): Promise<void>
}
```

engine 导出的 `MemoryStorageDriver` 是默认的内存实现。
