# ctx.preferences

偏好设置：声明、读写、默认值与锁定。engine 层，在 Node.js 中同样可用。

概念、表单格式和优先级见[插件配置](/development/plugins-101/5.configuration)。值按 wiki 和用户分别保存在 `ctx.storage` 中，启动时一次性读入，所以读取是同步的。

## 声明

### `define(namespace, { schema, form? }): PreferencesHandle`

声明一个命名空间的配置。`schema` 是 `ctx.Schema.object(…)`；没有 `form` 的配置不出现在设置面板中。随调用方插件卸载而移除。`namespace` 为空或含有 `.` 时抛错。

返回的句柄绑定了命名空间，并带有 schema 推导出的类型：

| 成员 | 说明 |
| --- | --- |
| `namespace`、`schema` | 声明时传入的值 |
| `get(key)` | 读取有效值 |
| `getAll()` | 读取整个命名空间 |
| `set(key, value): Promise<void>` | 保存用户值，同下文的 `set` |
| `watch(key, callback): () => void` | 监听有效值变化。随**调用 `define()` 的插件**卸载而取消，与调用 `watch()` 的插件无关 |

| 方法 | 说明 |
| --- | --- |
| `getDefinition(namespace)` | 已声明的定义 `{ namespace, schema, form?, owner }`，未声明时为 `undefined` |
| `getDefinitions()` | 所有已声明的定义 |

## 读写

以下方法可以读写任何命名空间，包括其他插件的配置。

| 方法 | 说明 |
| --- | --- |
| `get(namespace, key): unknown` | 有效值：锁定值 > 用户值 > 站点默认值 > schema 默认值。不符合 schema 的用户值被忽略 |
| `getAll(namespace): Record<string, unknown>` | 整个命名空间的有效值；未声明的命名空间返回 `{}` |
| `getEffectiveDefault(namespace, key): unknown` | 用户没有保存时使用的值：站点默认值，否则 schema 默认值 |
| `set(namespace, key, value): Promise<void>` | 保存用户值。`undefined` 或等于有效默认值时删除用户值，使它跟随默认值的变化 |
| `setMany(namespace, values): Promise<void>` | 依次 `set` 多个值 |
| `watch(namespace, key, callback): () => void` | 监听 `namespace.key` 的有效值变化，随调用方卸载而取消 |

`set` 在以下情况抛错：

- 该字段被锁定：抛出 `Error`；
- 值不符合 schema：抛出 Schemastery 的校验错误（`TypeError`）。

尚未声明的命名空间（例如插件还没加载）不做校验，值原样保存，声明后再按 schema 读取。

```ts twoslash
const dispose = ctx.preferences.watch('quickEdit', 'minor', (value) => {
  console.log('minor 变为', value)
})
```

## 默认值与锁定

| 方法 | 说明 |
| --- | --- |
| `setDefaults(namespace, values, priority = DEFAULTS_PRIORITY.site): () => void` | 站点默认值，用户仍然可以修改。preset 的默认值使用 `DEFAULTS_PRIORITY.preset`（低于站点）。随调用方卸载而移除 |
| `lock(namespace, values): () => void` | 锁定值：设置面板中禁用该字段并显示来源。随调用方卸载而移除 |
| `getLock(namespace, key): PreferenceLock \| undefined` | 锁定信息 `{ value, source }`，`source` 是锁定它的插件名 |

不符合 schema 的默认值和锁定值被忽略。返回的函数可以提前移除。

## 导入导出

| 方法 | 说明 |
| --- | --- |
| `exportStored(): Record<string, unknown>` | 用户保存的值，键形如 `namespace.key`，按键排序 |
| `importStored(record): Promise<{ skipped: string[] }>` | 写回用户值；格式错误、不符合 schema 或被锁定的条目跳过并列在 `skipped` 中 |
| `database: Database` | 底层的数据库，仅用于一次性的数据迁移 |

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `preferences/changed` | `{ namespace, key, value }` | `namespace.key` 的有效值可能已改变（用户保存、默认值或锁定的增删）。`value` 是新的有效值 |
| `preferences/definitions-changed` | — | 有命名空间被声明或移除，表单应重新渲染 |
