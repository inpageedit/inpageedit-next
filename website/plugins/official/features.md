---
title: 内置功能开关
---

# 内置功能开关

每个内置功能都可以单独开关。开关在[设置面板](./preferences.md)的「功能」分页中，每项一个开关，改动后立即生效，不需要刷新页面。同一分页的「已安装的插件」分组列出从[插件市场](./market.md)安装的插件，也是每项一个开关：关闭的插件仍然保留，设置也不会丢失；卸载要到插件市场。关闭的功能完全不加载，它的界面代码也不会下载。

| 功能 | 名称 | 说明 |
| --- | --- | --- |
| [工具盒](./toolbox.md) | `toolbox` | 始终开启 |
| [设置面板](./preferences.md) | `preferencesUI` | 始终开启 |
| [快速编辑](./quick-edit.md) | `quickEdit` | |
| [快速预览](./quick-preview.md) | `quickPreview` | |
| [快速差异](./quick-diff.md) | `quickDiff` | |
| [快速移动](./quick-move.md) | `quickMove` | |
| [快速重定向](./quick-redirect.md) | `quickRedirect` | |
| [模板与图片](./quick-usage.md) | `quickUsage` | |
| [快速上传](./quick-upload.md) | `quickUpload` | |
| [页内链](./in-article-links.md) | `inArticleLinks` | |
| [同步](./pref-sync.md) | `prefSync` | |
| [使用统计](./analytics.md) | `analytics` | |

- 所有功能默认开启。
- 已开启的功能有自己的设置时，开关旁有设置按钮，点击打开它的设置。
- **工具盒**和**设置面板**锁定为开启：设置面板是重新打开其他功能的唯一入口，工具盒是打开设置面板的入口。想完全自定义加载哪些功能，请使用 [SDK 模式](/development/sdk)。
- 被代码锁定的开关显示为禁用，并注明锁定它的插件或脚本。

## 设置

命名空间 `loader`，键是上表中的名称，值为布尔值，没有设置时视为开启。市场插件的开关也在这个命名空间中，键是 `market:<注册表地址>#<插件 id>`。这些设置不在设置面板的表单中显示，只在插件市场中切换。

站点想默认关闭部分功能时：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('loader', { quickMove: false, quickRedirect: false })
})
```

用户仍可以在「功能」分页中重新开启。要强制开关，用 `ctx.preferences.lock()`，通常写在用户自己的 common.js 中：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.lock('loader', { analytics: false })
})
```

## 插件包

插件包就是一个普通插件，在 `apply` 里逐个 `ctx.plugin(…)` 安装其中的插件。它可以发布到插件市场，也可以直接写在 common.js 里。要把内置功能放进包里，用 `ctx.loader.get()` 取得这个功能的插件：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  // 这个名字会显示在开关下方
  name: 'my-editing-pack',
  apply: function (ctx) {
    const entry = ctx.loader.get('quickEdit')
    if (entry && entry.plugin) ctx.plugin(entry.plugin)
    // 其他插件……
  },
})
```

- 运行时加载的插件包要这样取得内置功能，不要从 `@inpageedit/core` 导入 `QuickEditFeature`：那是另一份代码里的另一个对象，Cordis 按对象身份去重，会把它当成另一个插件再装一遍。
- 包里的插件已经单独装过（或功能开关已开启）时不会重复执行：只是给运行中的那一份多挂一个引用，控制台出现一条 `duplicate plugin detected` 警告。卸载插件包时，单独安装的那一份保留。
- 关闭了某个功能，它又被插件包加载时，功能照常可用，开关仍显示你的选择，下方注明「已关闭，但被 xxx 加载。」，其中 xxx 是插件包的名字。卸载插件包后功能随之卸载。

## 开发者参考

服务接口与事件见 [API 参考：ctx.loader](/development/api-references/services/loader)。
