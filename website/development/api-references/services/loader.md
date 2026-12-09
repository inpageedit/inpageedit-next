# ctx.loader

插件加载器：按持久化的开关决定装哪些插件。内置功能和插件市场安装的插件都是它的条目。engine 层，在 Node.js 中同样可用。

开关存为偏好：命名空间 `loader`，键是条目 id，值为布尔值，没有设置时视为开启。是否开启的优先级：`required` > 锁定 > 用户设置 > 站点 `setDefaults('loader', …)` > 开启。改动后立即生效：开启的条目由本服务 `ctx.plugin()` 装上，关闭时 `dispose()`；加载、注入、去重都交给 Cordis。关闭的条目不会安装，除非有插件包安装它。用户看到的开关与插件包见[内置功能开关](/plugins/official/features)。

## 条目

```ts
interface LoaderEntry {
  /** 开关的偏好键，唯一，例如 "quickEdit" */
  id: string
  /** 插件本身；与 load 二选一 */
  plugin?: IPEPlugin
  /** 每次开启时取得插件，例如下载市场插件 */
  load?: () => Promise<IPEPlugin>
  /** i18n 词条或文本 */
  title?: string
  description?: string
  /** 始终开启，开关不能关闭 */
  required?: boolean
  /** 分组，供只列出部分条目的界面使用，例如 "builtin" */
  group?: string
}
```

官方功能的条目由插件 `OfficialFeatures` 加入，id 见[内置功能开关](/plugins/official/features)，`group` 为 `builtin`；市场插件的 id 是 `market:<registry>#<id>`。

## 成员

| 成员 | 说明 |
| --- | --- |
| `add(entry: LoaderEntry)` | 加入条目，开关开启时立即安装。随调用方卸载而移除，移除时卸载它装上的插件。id 重复时抛错 |
| `list(group?): LoaderEntry[]` | 已加入的条目，可按 `group` 过滤 |
| `get(id): LoaderEntry \| undefined` | 按 id 取得条目，插件包用它的 `plugin` 安装内置功能 |
| `state(id): LoaderState \| undefined` | 运行状态 `{ status, error? }`，`status` 为 `disabled`、`loading`、`active` 或 `error`；`error` 是加载时抛出的错误 |
| `isEnabled(id): boolean` | 开关的有效值。`required` 的条目总是 `true` |
| `getLock(id): PreferenceLock \| undefined` | 被代码锁定时的锁定信息 `{ value, source }` |
| `setEnabled(id, enabled): Promise<void>` | 保存用户的选择；与有效默认值相同时不存储，以后站点默认值的变化仍然生效。对 `required` 的条目或被锁定时抛错 |
| `reset(id): Promise<void>` | 清除用户的选择，例如卸载插件时。被锁定时不做任何事 |
| `loadedBy(id): string[]` | 除本服务外安装了这个条目插件的插件（插件包）的名称 |

```ts
ipe.plugin({
  name: 'word-count-switch',
  apply(ctx) {
    ctx.loader.add({
      id: 'wordCount',
      title: '字数统计',
      plugin: lazy(() => import('./word-count')),
    })
  },
})
```

## lazy

`lazy(() => import('./my-plugin'))` 从 `@inpageedit/engine`（或 `@inpageedit/core`）导入，返回一个插件：安装时才 import 模块，再安装它的默认导出。可以直接传给 `ctx.plugin()`，也可以作为条目的 `plugin`。

Cordis 按对象身份去重插件：同一个插件被多处安装时只运行一份，所有引用都卸载后才真正卸载。所以要复用每个模块的 `lazy()` 结果，不要每次重新创建。官方功能从 `@inpageedit/core/browser` 逐个导出（`QuickEditFeature` 等，见 [SDK 模式](/development/sdk)）。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `loader/changed` | — | 有条目被加入或移除、开启或关闭、运行状态变化，或被插件包安装或卸载 |
