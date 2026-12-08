# ctx.preset

功能组合 (preset)：一组插件加一组默认配置。engine 层，在 Node.js 中同样可用。

用户在设置面板中选择 preset（偏好 `preset.name`，默认 `standard`）。选择的优先级：`use()` 锁定 > 用户设置 > 站点 `setDefaults('preset', { name })` > `standard`。切换 preset 时，旧 preset 的插件被卸载，新 preset 的插件被安装。官方 preset 的内容见[功能组合](/plugins/official/presets)。

## 成员

| 成员 | 说明 |
| --- | --- |
| `register(preset: Preset): () => void` | 注册一个可选的 preset，随调用方卸载而移除；移除的是生效中的 preset 时，它的插件一并卸载 |
| `list(): Preset[]` | 已注册的 preset |
| `active: string \| undefined` | 当前生效的 preset 名称 |
| `use(name: string): () => void` | 在代码中选择 preset，等价于 `ctx.preferences.lock('preset', { name })`，随调用方卸载而解除 |
| `lazy(load): LazyPlugin` | 与导出的 `lazy` 相同，供只拿得到上下文的代码使用 |

```ts
interface Preset {
  name: string
  /** i18n 词条或文本 */
  title: string
  description?: string
  plugins: PluginEntry[]
  /** 命名空间 → 默认值，优先级低于站点默认值 */
  preferences?: Record<string, Record<string, unknown>>
}

type PluginEntry = IPEPlugin | LazyPlugin | { plugin: IPEPlugin | LazyPlugin; config?: unknown }
```

`LazyPlugin` 由 `lazy(() => import('./my-plugin'))` 创建，在 preset 生效时才加载。打包的插件从 `@inpageedit/engine` 或 `@inpageedit/core` 导入 `lazy`；common.js 这类只拿得到上下文的代码用 `ctx.preset.lazy`。

```ts twoslash
import type { Plugin } from '@inpageedit/core'
declare const wordCount: Plugin
// ---cut---
ipe.plugin({
  name: 'reader-preset',
  apply(ctx) {
    ctx.preset.register({
      name: 'reader',
      title: '阅读模式',
      plugins: [wordCount],
      preferences: { theme: { theme: 'dark' } },
    })
  },
})
```

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `preset/applied` | `{ name }` | preset 已生效，它的插件已开始安装 |
| `preset/registered` | — | 有新的 preset 可以选择 |
