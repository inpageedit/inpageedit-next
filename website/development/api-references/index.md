# API 参考

::: info WIP

本章节内容仍在编写中，部分 API 可能尚未记录完整，敬请谅解。各服务的完整签名请以 TypeScript 类型定义为准。

:::

## 获取 InPageEdit 实例

### 1. `window.__IPE_MODULES__`（推荐）

`__IPE_MODULES__` 是代码配置和快速扩展的唯一入口。数组中的每一项都会交给 `ipe.plugin()` 加载，因此可以是函数、对象或类三种插件形式中的任意一种，并且可以被追踪、卸载。

- IPE 加载之前 `push` 的模块，会在内置服务就绪后安装；
- IPE 加载之后 `push`（或直接赋值）的模块，同样会被安装。

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  //                                                                    ^?
  // `ctx` 是这个模块的插件上下文
})
```

对象形式的模块可以声明依赖：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'my-module',
  inject: ['quickEditUI'],
  apply: function (ctx) {
    ctx.on('quick-edit-ui/opened', function (view) {
      view.setSummary('[[Special:MyPage|via IPE]]')
    })
  },
})
```

### 2. `mw.hook('InPageEdit.ready')`

为兼容现有的 gadget 而保留。它在 `__IPE_MODULES__` 中的模块安装完成后触发，回调参数是 IPE 的根实例：

```js twoslash
mw.hook('InPageEdit.ready').add(function (ipe) {
  //                                      ^?
  ipe.plugin(function (ctx) {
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

const session = await ipe.quickEdit.load({ title: 'Sandbox' })
```

插件也可以在 Node.js 中使用：`npm i` 安装后 import，再调用 `ipe.plugin()`。因此插件入口的顶层不能 import 浏览器专属的东西。

## `InPageEdit`

`InPageEdit` 继承自 Cordis 的 `Context`。除了 `plugin`、`inject`、`on`、`emit`、`effect`、`set` 等 Cordis 方法外，它还提供：

| 成员 | 说明 |
| --- | --- |
| `version` | 版本号 |
| `previousVersion` | 宿主创建实例时传入的上次运行版本，可用于判断升级或降级。浏览器中是上次在这个浏览器运行的版本，首次运行时为 `undefined` |
| `Schema` | IPE 自带的 Schemastery，用于声明偏好（见[插件配置](../plugins-101/5.configuration.md)） |
| `logger(name)` | 创建带名字的日志记录器 |
| `ready` | 所有内置服务就绪时 resolve 的 Promise |

## 服务与功能

- [内置服务](./services/)：`ctx.api`、`ctx.wiki`、`ctx.wikiPage`、`ctx.preferences`、`ctx.i18n`、`ctx.modal` 等，每个服务一页，包括它的事件。
- [内置功能](./features/)：快速编辑、移动、上传等功能的服务接口、slots 与事件。

