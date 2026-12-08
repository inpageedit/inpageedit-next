# API 参考

::: info WIP

本章节内容仍在编写中，部分 API 可能尚未记录完整，敬请谅解。各服务的完整签名请以 TypeScript 类型定义为准。

:::

## 获取 InPageEdit 实例

### 1. `window.__IPE_MODULES__`（推荐）

`__IPE_MODULES__` 是代码配置和快速扩展的唯一入口。数组中的每一项都会交给 `ipe.plugin()` 加载，因此可以是函数、对象或类三种插件形式中的任意一种，并且可以被追踪、卸载。

- IPE 加载之前 `push` 的模块，会在内置服务就绪后安装；
- IPE 加载之后 `push`（或直接赋值）的模块，同样会被安装。

```ts twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  //                                   ^?
  // `ctx` 是这个模块的插件上下文
})
```

对象形式的模块可以声明依赖：

```ts twoslash
;(window.__IPE_MODULES__ ||= []).push({
  name: 'my-module',
  inject: ['quickEditUI'],
  apply(ctx) {
    ctx.on('quick-edit-ui/opened', (view) => {
      view.setSummary('[[Special:MyPage|via IPE]]')
    })
  },
})
```

### 2. `mw.hook('InPageEdit.ready')`

为兼容现有的 gadget 而保留。它在 `__IPE_MODULES__` 中的模块安装完成后触发，回调参数是 IPE 的根实例：

```ts twoslash
mw.hook('InPageEdit.ready').add((ipe) => {
  //                             ^?
  ipe.plugin((ctx) => {
    // ...
  })
})
```

新代码请使用 `__IPE_MODULES__`。

### 3. `window.ipe`（仅供调试）

自动加载器会把根实例注册为全局变量 `window.ipe`，方便在控制台中调试。不要在插件或 gadget 中依赖它：脚本的执行时机无法保证。

```ts twoslash
const instance = window.ipe
//    ^?
```

### 4. 在 Node.js 中使用 engine

`@inpageedit/engine` 不依赖浏览器，可以在 Node.js 中作为库使用。你需要自己提供 API 客户端（以及可选的存储驱动），并加载需要的逻辑服务：

```ts
import { InPageEdit, QuickEditService } from '@inpageedit/engine'
import { MediaWikiApi } from 'wiki-saikou'

const ipe = new InPageEdit({
  api: { client: new MediaWikiApi('https://example.org/w/api.php') },
})
ipe.plugin(QuickEditService)
await ipe.start()

const ctx = await ipe.withInject(['quickEdit'])
const session = await ctx.quickEdit.load({ title: 'Sandbox' })
```

插件也可以在 Node.js 中使用：`npm i` 安装后 import，再调用 `ipe.plugin()`。因此插件入口的顶层不能 import 浏览器专属的东西。

## `InPageEdit`

`InPageEdit` 继承自 Cordis 的 `Context`。除了 `plugin`、`inject`、`on`、`emit`、`effect`、`set` 等 Cordis 方法外，它还提供：

| 成员 | 说明 |
| --- | --- |
| `version` | 版本号 |
| `logger(name)` | 创建带名字的日志记录器 |
| `ready` | 所有内置服务就绪时 resolve 的 Promise |
| `withInject(inject)` | 给定的服务都可用时，resolve 一个包含它们的上下文 |

## 服务

服务一览见[服务与依赖](../plugins-101/4.services.md)，事件一览见[事件系统](../plugins-101/2.event.md#事件一览)。

### `ctx.preferences`

| 方法 | 说明 |
| --- | --- |
| `define(namespace, { schema, form })` | 声明配置，返回句柄 `{ get, getAll, set, watch }` |
| `get(namespace, key)` / `getAll(namespace)` | 读取有效值 |
| `set(namespace, key, value)` | 保存用户值；被锁定的字段会抛错 |
| `watch(namespace, key, callback)` | 监听有效值变化 |
| `setDefaults(namespace, values)` | 站点默认值 |
| `lock(namespace, values)` | 锁定值 |
| `getLock(namespace, key)` | 读取锁定信息 `{ value, source }` |
| `exportStored()` / `importStored(record)` | 导出、导入用户保存的值 |

详见[插件配置](../plugins-101/5.configuration.md)。

### `ctx.i18n`

| 方法 | 说明 |
| --- | --- |
| `define(namespace, sources)` | 注册词条；`define('$<语言>', messages)` 注册覆盖层 |
| `$(key, params?)`（也可写作 `ctx.$`） | 翻译 |
| `text(keyOrText, params?)` | 词条存在时翻译，否则原样返回 |
| `has(key)` | 词条是否存在 |
| `language` / `setLanguage(language)` | 当前语言 |

详见[国际化](../plugins-101/6.i18n.md)。

### `ctx.storage`

```ts twoslash
const db = ctx.storage.createDatabase<{ count: number }>('my-plugin', {
  ttl: 24 * 60 * 60 * 1000, // 可选：过期时间（毫秒）
})
await db.set('stats', { count: 1 })
const stats = await db.get('stats')
//    ^?
```

所有接口都是异步的。数据库默认按 wiki 隔离；`scope: 'global'` 可以在多个 wiki 之间共享。浏览器中使用 IndexedDB，不可用时退回 localStorage。

### `ctx.preset`

| 方法 | 说明 |
| --- | --- |
| `register(preset)` | 注册一个 preset（插件列表加默认配置） |
| `use(name)` | 在代码中选择 preset（锁定 `preset.name`） |
| `list()` / `active` | 已注册的 preset、当前生效的 preset |

官方提供 `standard`（全部官方功能，默认）和 `minimal`（快速编辑、预览、差异与设置面板）。

### `ctx.toolbox`

```ts twoslash
ctx.inject(['toolbox'], (ctx) => {
  ctx.toolbox.addButton({
    id: 'my-button', // 相同 id 会替换已有按钮
    icon: '⭐', // DOM 节点、文本，或返回 JSX 的函数
    tooltip: () => ctx.$('std.cancel'),
    group: 'auto', // 'group1' 竖排，'group2' 横排
    index: 10, // 排序
    disabled: () => false,
    onClick: (event) => {},
  })
})
```

### `ctx.mount`

```ts twoslash
const node = document.createElement('div')
const unmount = ctx.mount(document.body, node) // 插件卸载时自动移除
```

第二个参数也可以是返回 Solid JSX 的函数；第三个参数是插入位置 `'append' | 'prepend' | 'before' | 'after'`。

### `ctx.resourceLoader`

```ts twoslash
await ctx.resourceLoader.loadStyle('https://example.org/my-plugin.css')
await ctx.resourceLoader.loadScript('https://example.org/lib.js')
```

样式表在最后一个使用它的插件卸载时移除；脚本无法卸载，同一地址只会加载一次。

### `ctx.modal`

```ts twoslash
const modal = ctx.modal.show({
  title: 'Hello',
  content: 'hello, world',
})
ctx.modal.notify('success', { content: '保存成功' })
```

通过 `ctx.modal` 打开的弹窗会在插件卸载时关闭。

### `ctx.api`

[wiki-saikou](https://github.com/moegirlwiki/wiki-saikou) 的 MediaWiki API 客户端，已配置好当前 wiki 的地址：

```ts twoslash
const { data } = await ctx.api.get({
  action: 'query',
  meta: 'siteinfo',
})
```
