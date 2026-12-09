# SDK 模式

一般用户加载的 `dist/index.js` 是**自动加载器**：它创建 IPE 实例，登记全部内置功能的开关，装上插件商店，再处理 `__IPE_MODULES__`。在这种模式下，大多数内置功能可以在插件商店中[逐个关闭](/plugins/official/features)，但工具盒和设置面板不能关闭。

想完全决定加载什么时，用 SDK 模式：不加载自动加载器，从 `@inpageedit/core/browser` 导入各个部件，自己组装一个 IPE。适用于：

- 只想要快速编辑等少数功能，连工具盒、设置面板或插件商店都不要；
- 把 IPE 嵌进自己的用户脚本、小工具或应用，由你决定启动时机和界面。

## 最小示例

下面的例子只装工具盒、设置面板和快速编辑：

::: code-group

```js [打包工具]
import {
  createBrowserInPageEdit,
  features,
  readPageContext,
} from '@inpageedit/core/browser'
import '@inpageedit/core/style.css'

// mw.config 由 MediaWiki 的 startup 模块填入，在 RLQ 回调中读取
;(window.RLQ ||= []).push(async () => {
  const ipe = createBrowserInPageEdit({
    page: readPageContext(),
    features: false,
    pluginStore: false,
  })
  ipe.plugin(features.toolbox)
  ipe.plugin(features.preferencesUI)
  ipe.plugin(features.quickEdit)
  await ipe.start()
})
```

```js [浏览器直接加载]
// 1.0 正式发布前，请使用 @canary 版本
const CORE = 'https://cdn.jsdelivr.net/npm/@inpageedit/core@canary/dist'

;(window.RLQ ||= []).push(async () => {
  const { createBrowserInPageEdit, features, readPageContext } = await import(
    `${CORE}/browser.js`
  )
  const ipe = createBrowserInPageEdit({
    page: readPageContext(),
    features: false,
    pluginStore: false,
  })
  ipe.inject(['resourceLoader'], (ctx) => void ctx.resourceLoader.loadStyle(`${CORE}/style.css`))
  ipe.plugin(features.toolbox)
  ipe.plugin(features.preferencesUI)
  ipe.plugin(features.quickEdit)
  await ipe.start()
})
```

:::

要点：

- **页面上下文**：`readPageContext()` 读取 `mw.config`。站点信息（`wgServer`、`wgUserLanguage` 等）由 MediaWiki 的 startup 模块填入，所以要在 `RLQ` 回调中调用；不是 MediaWiki 页面时抛出 `MissingPageContextError`。
- **样式表**：IPE 的样式在单独的 `@inpageedit/core/style.css` 中，打包时 import 它，直接加载时用 `ctx.resourceLoader.loadStyle()` 加载。
- **`features: false`**：不登记任何功能开关，只安装你用 `ipe.plugin(features.xxx)` 选择的功能。省略时与自动加载器相同：登记全部内置功能，用户可以在插件商店中开关。
- **`pluginStore: false`**：不装插件商店。
- 每个 `features.xxx` 是一个普通插件，安装时一起装上逻辑服务和界面插件，界面代码按需下载。可用的功能名见[内置功能开关](/plugins/official/features)。
- 第三方插件同样用 `ipe.plugin()` 安装。

## 支持 `__IPE_MODULES__`

自己组装的实例默认不处理 `window.__IPE_MODULES__`。想让站点和用户的配置代码照常生效，在 `start()` 之前调用 `installModuleQueue(ipe)`：

```js
import { installModuleQueue } from '@inpageedit/core/browser'

const modulesInstalled = installModuleQueue(ipe)
await ipe.start()
await modulesInstalled
```

## 完整参考

官方的自动加载器 [`packages/core/src/index.ts`](https://github.com/inpageedit/inpageedit-next/blob/master/packages/core/src/index.ts) 只用 `@inpageedit/core/browser` 的公开接口写成，可以作为完整示例。它在最小示例之外还处理了：一个页面只运行一个 IPE（新版本替换旧版本）、上次运行的版本、`window.ipe`、`mw.hook('InPageEdit.ready')` 以及插件开发用的热更新运行时（`installHmrRuntime`）。
