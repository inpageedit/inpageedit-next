# ctx.features

内置功能开关：一个功能由逻辑服务和界面插件组成，一起安装、一起卸载。engine 层，在 Node.js 中同样可用。

开关存为偏好：命名空间 `features`，键是功能名，值为布尔值，没有设置时视为开启。是否开启的优先级：`required` > 锁定 > 用户设置 > 站点 `setDefaults('features', …)` > 开启。开启的功能由本服务安装，关闭时卸载；关闭的功能不会安装，除非有插件包安装它。用户看到的开关与插件包见[内置功能开关](/plugins/official/features)。

## 成员

| 成员 | 说明 |
| --- | --- |
| `register(feature: Feature): () => void` | 把功能登记为可开关，开启时立即安装。随调用方卸载而移除，移除时卸载本服务安装的那一份 |
| `list(): Feature[]` | 已登记的功能 |
| `get(name): Feature \| undefined` | 按名称取得功能，插件包用它安装内置功能 |
| `isEnabled(name): boolean` | 开关的有效值。`required` 的功能总是 `true` |
| `getLock(name): PreferenceLock \| undefined` | 被代码锁定时的锁定信息 `{ value, source }` |
| `setEnabled(name, enabled): Promise<void>` | 保存用户的选择；与有效默认值相同时不存储。对 `required` 的功能抛错，被锁定时抛错 |
| `loadedBy(name): string[]` | 除本服务外安装了这个功能的插件（插件包）的名称 |

## defineFeature

`defineFeature(options): Feature` 从 `@inpageedit/engine`（或 `@inpageedit/core`）导入。返回的 `Feature` 是一个普通的 Cordis 插件：安装时依次 `ctx.plugin()` 它的每个插件。可以交给 `register()`，也可以直接 `ctx.plugin()`。

```ts
interface FeatureOptions {
  /** 偏好键与插件名，例如 "quickEdit" */
  name: string
  /** i18n 词条或文本 */
  title: string
  description?: string
  /** 始终开启，不能关闭 */
  required?: boolean
  /** 功能的逻辑服务与界面插件 */
  plugins: IPEPlugin[]
}
```

Cordis 按对象身份去重插件：同一个 `Feature` 被多处安装时只运行一份，所有引用都卸载后才真正卸载。所以要复用 `defineFeature()` 的结果，不要每次重新创建。官方功能从 `@inpageedit/core/browser` 的 `features` 导出（见 [SDK 模式](/development/sdk)）。

## lazy

`lazy(() => import('./my-plugin'))` 返回一个插件，安装时才 import 模块，再安装它的默认导出。可以直接传给 `ctx.plugin()`，也可以放进 `defineFeature` 的 `plugins`。同样要复用每个模块的 `lazy()` 结果。

```ts
import { defineFeature, lazy } from '@inpageedit/core'

const wordCount = defineFeature({
  name: 'wordCount',
  title: '字数统计',
  plugins: [lazy(() => import('./word-count'))],
})

ipe.plugin({
  name: 'word-count-feature',
  apply(ctx) {
    ctx.features.register(wordCount)
  },
})
```

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `features/changed` | — | 有功能被登记或移除、开启或关闭，或被插件包安装或卸载 |
