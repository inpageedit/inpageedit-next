# SDK 模式

一般用户加载的 `dist/index.js` 是**自动加载器**：它创建 IPE 实例，登记全部内置功能的开关，装上插件市场，再处理 `__IPE_MODULES__`。在这种模式下，大多数内置功能可以在设置面板的「功能」分页中[逐个关闭](/plugins/official/features)，但工具盒和设置面板不能关闭。

想完全决定加载什么时，用 SDK 模式：不加载自动加载器，从 `@inpageedit/core/browser` 导入各个部件，自己组装一个 IPE。适用于：

- 只想要快速编辑等少数功能，连工具盒、设置面板或插件市场都不要；
- 把 IPE 嵌进自己的用户脚本、小工具或应用，由你决定启动时机和界面。

## 最小示例

下面的例子只装工具盒、设置面板和快速编辑。「浏览器直接加载」例子可在浏览器控制台或外部脚本中运行，不要直接贴到 ResourceLoader 处理的 common.js 或小工具中。

::: code-group

```js [打包工具]
import {
  createBrowserInPageEdit,
  PreferencesUIFeature,
  QuickEditFeature,
  readPageContext,
  ToolboxFeature,
} from '@inpageedit/core/browser'
import '@inpageedit/core/style.css'

// mw.config 由 MediaWiki 的 startup 模块填入，在 RLQ 回调中读取
;(window.RLQ ||= []).push(async () => {
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  ipe.plugin(ToolboxFeature)
  ipe.plugin(PreferencesUIFeature)
  ipe.plugin(QuickEditFeature)
  await ipe.start()
})
```

```js [浏览器直接加载]
// 1.0 正式发布前，请使用 @canary 版本
const CORE = 'https://cdn.jsdelivr.net/npm/@inpageedit/core@canary/dist'

;(window.RLQ ||= []).push(async () => {
  const {
    createBrowserInPageEdit,
    PreferencesUIFeature,
    QuickEditFeature,
    readPageContext,
    ToolboxFeature,
  } = await import(`${CORE}/browser.js`)
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  ipe.inject(['resourceLoader'], (ctx) => void ctx.resourceLoader.loadStyle(`${CORE}/style.css`))
  ipe.plugin(ToolboxFeature)
  ipe.plugin(PreferencesUIFeature)
  ipe.plugin(QuickEditFeature)
  await ipe.start()
})
```

:::

要点：

- **页面上下文**：`readPageContext()` 读取 `mw.config`。站点信息（`wgServer`、`wgUserLanguage` 等）由 MediaWiki 的 startup 模块填入，所以要在 `RLQ` 回调中调用；不是 MediaWiki 页面时抛出 `MissingPageContextError`。
- **样式表**：IPE 的样式在单独的 `@inpageedit/core/style.css` 中，打包时 import 它，直接加载时用 `ctx.resourceLoader.loadStyle()` 加载。
- **`createBrowserInPageEdit`** 只装浏览器服务（弹窗、主题、资源加载等），不带任何功能，也不带插件市场。功能由你用 `ipe.plugin()` 逐个安装。
- **功能**：每个功能单独导出（`ToolboxFeature`、`PreferencesUIFeature`、`QuickEditFeature`、`QuickPreviewFeature`、`QuickDiffFeature`、`QuickMoveFeature`、`QuickRedirectFeature`、`QuickUsageFeature`、`QuickUploadFeature`、`InArticleLinksFeature`、`PrefSyncFeature`、`AnalyticsFeature`），是一个普通插件，安装时一起装上逻辑服务和界面插件，界面代码按需下载。各功能的说明见[内置功能开关](/plugins/official/features)。
- **只打包用到的功能**：打包工具会去掉你没有 import 的功能（tree-shaking），上面的例子里不包含快速差异、快速移动等其他功能的代码。浏览器直接加载的 `browser.js` 是打包好的发行版，没有这个效果，但未安装的功能的界面代码不会下载。
- 第三方插件同样用 `ipe.plugin()` 安装。

## 加上开关和插件市场

想让用户也能像自动加载器那样开关内置功能、安装市场插件，就装上自动加载器用的两个插件：

```js
import {
  createBrowserInPageEdit,
  Market,
  OfficialFeatures,
  readPageContext,
} from '@inpageedit/core/browser'

;(window.RLQ ||= []).push(async () => {
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  // 把全部官方功能登记为可开关的条目，开着的立即安装
  ipe.plugin(OfficialFeatures)
  // 插件市场：设置分页立即可用，市场本体在需要时才下载
  ipe.plugin(Market)
  await ipe.start()
})
```

`OfficialFeatures` 引用了全部官方功能，装上它就不再有按功能裁剪的效果。开关的读写见 [ctx.loader](/development/api-references/services/loader)。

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
