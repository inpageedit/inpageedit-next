# 迁移到 InPageEdit 1.0

## 总览

1.0 是一次不向后兼容的重构：

- **分层**：原来的 `@inpageedit/core` 拆成两层。环境无关的 **`@inpageedit/engine`** 负责上下文、偏好、i18n、存储和各功能的逻辑服务（`quickEdit`、`quickDiff`……）；**`@inpageedit/core`** 是浏览器层兼发行版，负责工具盒、弹窗、设置面板、插件市场和各功能的界面服务（`quickEditUI`、`quickDiffUI`……），并把 engine 打包在内。详见[开发者指南](./index.md#重新认识-inpageedit)。
- **插件写法**：删除 `BasePlugin` 和所有装饰器，只用 Cordis 原生的函数、对象、类三种写法。副作用由 IPE 自动回收，不再手写 `on('dispose')`。
- **偏好**：仍用 Schemastery，改由 `ctx.Schema` 提供；偏好按命名空间声明，有站点默认值（`setDefaults`）和代码锁定（`lock`）两层。
- **i18n**：显式 key，词条随插件打包；模板语法永远不执行代码。
- **代码配置**：唯一入口是 `window.__IPE_MODULES__`，每个模块都按插件加载。
- **UI**：内部从 Vue / jsx-dom 迁移到 Solid；对外的扩展点是事件加 slots。
- **插件分发**：插件可以在自己的仓库里用 `@inpageedit/vite-plugin` 开发，发布到 npm；插件商店更名为插件市场，改读 registry v2。

按你的身份跳到对应章节：

| 你是 | 要做的事 | 章节 |
| --- | --- | --- |
| 普通用户 | 基本不用做什么，设置会自动迁移 | [1.0 迁移指南（用户）](../guide/migration-1.0.md) |
| 插件作者 | 按清单改写插件，可选发布到 npm | [插件作者](#plugin-authors) |
| 注册表维护者 | 把插件移植到 1.0，把 v1 注册表迁移到 v2 | [注册表维护者](#registry-maintainers) |
| 站点管理员（common.js、gadget） | 加载地址不变；改写 `__IPE_MODULES__` 和 `mw.hook` 里的代码 | [站点管理员](#site-admins) |

::: tip 写给 AI agent
每节开头的检查清单可以逐条执行。清单里的搜索模式是字面字符串，用 `grep -rn` 或同类工具在插件源码中查找；每命中一处，按随后的对照表改写。
:::

## 普通用户 {#users}

普通用户需要了解的变化（设置自动迁移、编辑摘要、「过期」的注册表、新界面）已移到[1.0 迁移指南（用户）](../guide/migration-1.0.md)。其中的[设置项对照表](../guide/migration-1.0.md#设置会自动迁移)也适用于在代码中读写 0.19 设置项的站点管理员和插件作者。

## 插件作者 {#plugin-authors}

### 检查清单

按顺序执行。每条的搜索模式都是字面字符串。

1. [ ] **入口**：确认插件入口 `export default` 一个插件（函数、`{ name, inject, apply }` 对象或类）。registry 仓库中 `defineIPEPlugin({...})` 包裹的对象可以直接 `export default`。
2. [ ] **BasePlugin**：搜索 `BasePlugin`。改成普通类（`constructor(ctx, config)`，依赖写在 `static inject`）或对象插件；`start()` 的内容移进 constructor / `apply`；`stop()` 里撤销 IPE API 副作用的代码删除，撤销自己副作用的代码改用 `ctx.effect()`；`this.logger` 改为 `ctx.logger('名称')`。
3. [ ] **装饰器**：搜索 `@Inject(`，改成 `static inject = [...]`（类）或 `inject: [...]`（对象）。搜索 `@RegisterPreferences(`、`PreferencesSchema`，按第 5 条改写。删除 `experimentalDecorators` 之类的编译选项。
4. [ ] **依赖名**：在 `inject` 列表和代码中，把 0.19 服务名换成 1.0 服务名：`quickEdit` → `quickEditUI`（打开窗口）或 `quickEdit`（只用逻辑），`quickPreview` → `quickPreviewUI`，`quickDiff` → `quickDiffUI`，`quickMove` → `quickMoveUI`，`quickRedirect` → `quickRedirectUI`，`quickUpload` → `quickUploadUI`，`quickUsage` → `quickUsageUI`，`store` → `market`。从 `inject` 中删除 `$`、`$$`、`prefs`（不再存在）。内置服务（`api`、`wiki`、`preferences`、`i18n`、`storage`、`modal`、`resourceLoader`、`currentPage` 等）可以不写进 `inject`。
5. [ ] **偏好**：搜索 `Schema.`、`schemastery`、`ctx.schema`、`registerCustomConfig(`、`PreferencesMap`。每个插件改为在 `apply` 中调用一次 `ctx.preferences.define('<命名空间>', { schema: ctx.Schema.object({...}), form })`（`Schema` 取自 `ctx.Schema`，不要自己导入 schemastery），键名去掉命名空间前缀（`'myPlugin.foo'` → `foo`）。删除 `PreferencesMap` 的类型扩展，类型由返回的句柄推导。
6. [ ] **读写偏好**：搜索 `preferences.get(`、`preferences.set(`、`preferences.setMany(`、`prefs.`。`await ctx.preferences.get('ns.key')` 改为 `prefs.get('key')`（同步）；`set` 改为 `prefs.set('key', value)`。搜索 `'preferences/changed'`，能用 `prefs.watch('key', cb)` 的改用它。
7. [ ] **i18n**：搜索 `` $` ``、`` $$` ``、`$raw`、`$$raw`、<code v-pre>{{</code>。在插件目录建 `locales/en.json`（以及其他语言），用 `ctx.i18n.define('<命名空间>', { en, ... })` 注册；`` $`Some text` `` 改为 `ctx.$('.someKey')`；词条里的 <code v-pre>{{ $1 }}</code> / <code v-pre>{{ expr }}</code> 改为命名参数 `{name}`，并在调用处传 `ctx.$('.key', { name })`。
8. [ ] **手动回收**：搜索 `on('dispose'`、`once('dispose'`、`removeButton(`、`addDisposeHandler`、`removeStyle(`。IPE API 产生的副作用会自动回收，删掉这些清理代码；自己直接调用浏览器 API 产生的副作用改用 `ctx.effect(() => { ...; return undo })`。见[生命周期](./plugins-101/3.lifecycle.md)。
9. [ ] **根实例**：搜索 `window.ipe`、`ctx.root`、`ipe.on(`、`ipe.plugin(`（插件内部）。一律改用插件自己的 `ctx`，否则副作用不会被回收。
10. [ ] **事件**：搜索 `ctx.on('`，按[事件对照](#events-mapping)逐个改名并调整参数。1.0 的事件参数不再带 `ctx` 字段。搜索 `get$content(`、`querySelector(`、`MutationObserver`：往官方窗口中插入内容改为监听 `*-ui/opened` 并使用 `ctx.mount(view.slots.<slot>, el)`。
11. [ ] **服务方法**：搜索 `ctx.quickEdit(`、`.showModal(`、`comparePages(`、`createQuickDiffButton(`、`ctx.store`、`withInject(`、`mwConfig`、`getSciprtUrl`、`simpleKV`、`createDatabase(`，按[对照表](#api-mapping)改写。
12. [ ] **MediaWiki 全局**：搜索 `mw.config.get(`。在浏览器层插件里，`wgPageName` 等页面信息改从 `ctx.currentPage.pageContext` 读取，当前标题用 `ctx.currentPage.wikiTitle`；用户和站点信息用 `ctx.wiki`。仍需要 `mw`（例如 `mw.loader`）时可以继续使用，但插件就只能在 MediaWiki 页面中运行。
13. [ ] **导入路径**：搜索 `@inpageedit/core/`（带子路径）。`./core`、`./InPageEdit`、`./components`、`./models`、`./plugins`、`./services` 子路径已删除，类型从 `@inpageedit/core` 导入。类型扩展写 `declare module '@inpageedit/core' { interface InPageEdit {...}; interface Events {...} }`。
14. [ ] **页面模型与引擎**：搜索 `createOnly(`、`reloadSelfInfo(`、`newFromAnyKind(`、`createInstance(`、`.touched`、`ctx.provide(`、`ipe.ready`、`.submit(`，按[引擎与页面模型](#engine-mapping)改写。
15. [ ] **样式与弹窗**：在 CSS 和代码中搜索 `btn-tip`、`btn-group`、`toolbox-toggler`、`ipe-quick`、`quick-diff`、`quick-move`、`quick-redirect`、`ipe__in-article-link`、`icon-tabler`、`is-primary`、`is-danger`、`is-ghost`、`compact-buttons`、`size--`、`--ipe-modal-`，以及弹窗选项 `stack`、`navigation`、`position`、`displayTime`、`backdrop:`，按[样式类名](#css-classes)和[`@inpageedit/modal` 2.0](#modal-2) 改写。
16. [ ] **兼容声明**：在 `package.json` 的 `peerDependencies` 中写 `"@inpageedit/core": "^1.0.0-alpha.0"`（只用 engine 能力时写 `@inpageedit/engine`）。
17. [ ] **验证**：用 `@inpageedit/vite-plugin` 启动 dev server（见[下文](#vite-plugin)），在装有 IPE 1.0 的 wiki 页面控制台中执行 `import('<dev server 打印的入口地址>').then((m) => (window.fork = ipe.plugin(m.default)))`，确认插件生效、控制台没有 `is not registered` 警告；再执行 `fork.dispose()`，确认它加的按钮、样式、DOM 全部消失。

### 新旧 API 对照表 {#api-mapping}

#### 插件与依赖

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `class X extends BasePlugin { start() {} stop() {} }` | `class X { static inject = [...]; constructor(ctx, config) {} }`，或 `{ name, inject, apply(ctx, config) {} }` | 没有基类。见[第一个插件](./plugins-101/1.first-plugin.md) |
| `@Inject(['a', 'b'])` | `static inject = ['a', 'b']` / `inject: ['a', 'b']` | 不使用任何装饰器 |
| `this.name`、`this.logger`（BasePlugin） | `name` 字段；`ctx.logger('名称')` | |
| `addDisposeHandler(fn)`、`ctx.on('dispose', fn)` | 删除；自有副作用用 `ctx.effect(() => undo)` | 见[生命周期](./plugins-101/3.lifecycle.md) |
| `ctx.withInject([...])` | `ctx.inject([...], (ctx) => {...})` | `withInject` 已删除 |
| `ctx.root.set(...)`、`ctx.set(...)` 提供服务 | `ctx.set(...)` 或继承 `Service` | 不要往根实例上挂东西。见[服务与依赖](./plugins-101/4.services.md#提供服务) |
| `import { ... } from '@inpageedit/core/core'` 等子路径 | `import type { ... } from '@inpageedit/core'` | 子路径已删除 |
| `declare module '@inpageedit/core' { interface PreferencesMap {...} }` | 删除 | 偏好类型由 `define()` 的返回值推导 |
| 事件参数中的 `ctx` 字段 | 无 | 用监听器所在插件自己的 `ctx` |

#### 偏好

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `@RegisterPreferences(Schema.object({ 'ns.key': ... }))` / `static PreferencesSchema` | `const prefs = ctx.preferences.define('ns', { schema: ctx.Schema.object({ key: ... }), form })` | 在 `apply` / constructor 里调用；插件卸载时定义随之移除 |
| 自己导入的 `Schema`（schemastery）、`ctx.schema` | `ctx.Schema` | 同一个库，写法不变；用 IPE 提供的这一份，见下方[已知限制](#known-limitations) |
| `Schema.union([...])` 的选项文字 | field 的 `optionLabels` | |
| `.description('...')` | field 的 `label` / `help` | 可以写 i18n 词条（以 `.` 开头） |
| `.hidden()` | 不写进 `form.fields` | 隐藏配置 |
| `.role('keyshortcut')` | field `type: 'keyshortcut'` | |
| `.extra('category', 'editor')` | `form.category: 'editor'` | |
| `await ctx.preferences.get('ns.key')` | `prefs.get('key')` 或 `ctx.preferences.get('ns', 'key')` | 同步 |
| `await ctx.preferences.get()`（全部） | `prefs.getAll()` / `ctx.preferences.getAll('ns')` | 按命名空间 |
| `ctx.preferences.set('ns.key', v)` | `prefs.set('key', v)` 或 `ctx.preferences.set('ns', 'key', v)` | 异步；值先经过 schema 校验；被锁定的项会抛错 |
| `ctx.preferences.setMany({...})` | `ctx.preferences.setMany('ns', {...})` | |
| `ctx.preferences.registerCustomConfig(id, schema, category)` | `ctx.preferences.define(ns, { schema, form: { category } })` | |
| `ctx.preferences.defineCategory({ name, label, customRenderer, autoGenerateForm })` | `ctx.preferencesUI.defineCategory({ name, label, index, render })` | 需要 `inject: ['preferencesUI']`；`render(container)` 可返回清理函数 |
| `Schema.object({...}).role('raw-html')` 等自定义渲染 | `ctx.preferencesUI.customPanel(ns, (container) => ...)` | 渲染在该命名空间的标准表单下方 |
| `ctx.preferences.getExportableRecord()` | `ctx.preferences.exportStored()` | |
| `ctx.prefs` | `ctx.preferences` | 别名已删除 |
| `'preferences/changed'`，参数 `{ ctx, input, changes }` | `prefs.watch('key', cb)`；事件参数 `{ namespace, key, value }` | |

详见[插件配置](./plugins-101/5.configuration.md)。

#### i18n

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| 词条放在 plugin-registry 的 i18n 目录，联网下载 | 插件目录下的 `locales/en.json` 等，`ctx.i18n.define('ns', { en, 'zh-hans': () => import('./locales/zh-hans.json') })` | `en` 是源语言和最终回退 |
| `` ctx.$`English text` ``（以英文原文为 key） | `ctx.$('.key')` | 相对引用，解析到调用方定义的命名空间 |
| `` ctx.$$`key` `` | `ctx.$('ns.key')` | 绝对引用 |
| <code v-pre>ctx.$('dragon')`hello, {{ $1 }}`</code> | `ctx.$('.hello', { name: 'dragon' })`，词条 `hello, {name}` | 不支持位置参数 |
| 词条中的 <code v-pre>{{ expr }}</code>（会被执行） | `{x}`、`{a.b}`、`{#x}…{/x}`、`{^x}…{/x}` | 永远不执行代码。见[模板语法](./plugins-101/6.i18n.md#模板语法) |
| `ctx.$raw`、`ctx.$$raw` | 无 | |
| `ctx.i18n.language` | `ctx.i18n.language` | 不变 |
| `'i18n/changed'`，参数 `{ ctx, language }` | `'i18n/changed'`，参数 `{ language }` | |

#### 工具盒、弹窗、DOM 与资源

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `ctx.toolbox.addButton({...})` + `ctx.toolbox.removeButton(id)` | `ctx.toolbox.addButton({...})` | 插件卸载时自动移除；返回值是撤销函数。`removeButton` 已删除 |
| 按钮 `icon` 为字符串、元素或 jsx-dom 节点 | `Node`、字符串或返回 Solid JSX 的函数 | 任何返回真实 DOM 的写法都可以 |
| `'toolbox/button-added'`、`'toolbox/button-removed'` | 无 | |
| `ctx.modal.show / confirm / dialog / notify / createObject` | 同名方法 | 通过 `ctx.modal` 打开的弹窗在插件卸载时关闭 |
| `parent.append(el)` + 手动移除 | `ctx.mount(parent, el)` | 第三个参数 `'append' \| 'prepend' \| 'before' \| 'after'` |
| `ctx.resourceLoader.loadStyle(url)` + `removeStyle(url)` | `ctx.resourceLoader.loadStyle(url)` | 最后一个使用者卸载时自动移除。`removeStyle`、`removeScript`、`removeAll` 已删除 |
| `ctx.resourceLoader.loadScript(url)` | 同名 | 脚本无法卸载 |
| 插件自带 jsx-dom | 可以继续自带；或直接用 DOM API | core 不再包含 jsx-dom 和 Vue |

#### 功能服务

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `ctx.quickEdit(options)` / `ctx.quickEdit.showModal(options)` | `ctx.quickEditUI.open(options)` | `inject: ['quickEditUI']`。选项 `editSummary` → `summary`，`editMinor` → `minor`；`createOnly` 已删除（新建页面自动判定） |
| 无 | `ctx.quickEdit.load()` / `submit()` | 不打开窗口的逻辑流程，`inject: ['quickEdit']` |
| `ctx.quickPreview(text)` | `ctx.quickPreviewUI.previewWikitext(text)` | 只解析不显示：`ctx.quickPreview.parseWikitext(text)` |
| `ctx.quickDiff.comparePages(...)` | `ctx.quickDiffUI.open(compare)` | 只取对比结果：`ctx.quickDiff.compare(...)` |
| `ctx.quickDiff.createQuickDiffButton(...)` | `ctx.quickDiffUI.createLink(compare)` | 快速编辑链接：`ctx.quickEditUI.createLink(target)` |
| `ctx.quickMove.showModal(options)` | `ctx.quickMoveUI.open(options)` | 无界面：`ctx.quickMove.move(...)` |
| `ctx.quickRedirect.showModal(options)` | `ctx.quickRedirectUI.open(options)` | 无界面：`ctx.quickRedirect.create(...)` |
| `ctx.quickUpload.showModal()` | `ctx.quickUploadUI.open()` | |
| `ctx.quickUsage` | `ctx.quickUsageUI.show(kind, target)` | 数据：`ctx.quickUsage.templates(target)` / `images(target)` |
| `ctx.store`（插件商店） | `ctx.market`（插件市场） | `install(registry, id)`、`uninstall(registry, id)` |
| `ctx.store.showModal()` | `ctx.preferencesUI.open('market')` | |
| `ctx.preferencesUI.showModal()` | `ctx.preferencesUI.open(category?)` | |

#### 页面、站点与存储

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `ctx.wiki.mwConfig.get('wgPageName')` | `ctx.currentPage.pageContext.wgPageName` | 来自启动时的 `mw.config` 快照；`mwConfig` 已删除 |
| `ctx.currentPage.wikiTitle` | `ctx.currentPage.wikiTitle` | 不变 |
| `ctx.currentPage.wikiAction` | `ctx.currentPage.action` | |
| `ctx.currentPage.canonicalUrl` | 无 | 当前页面以 `mw.config` 为准 |
| `ctx.getSciprtUrl()`、`ctx.getMainpageUrl()` | `ctx.wiki.getScriptUrl()`、`ctx.wiki.getMainpageUrl()` | `ctx.getUrl()` 不变 |
| `ctx.storage.createDatabase(name, ttl, version, engine)` | `ctx.storage.createDatabase(name, { ttl, version, scope })` | 存储实现由宿主决定；默认按 wiki 隔离，`scope: 'global'` 跨 wiki 共享 |
| `db.get(key)` 返回 `null` | `db.get(key)` 返回 `undefined` | |
| `db.set({ a, b })` 批量写入 | 逐个 `db.set(key, value)` | |
| `db.keys()`、`db.values()`、`db.entries()`、`db.updatedAt()` | 无（有 `db.getEntry(key)`） | |
| `ctx.storage.kv`、`simpleKV`、`memoryKV` | 无 | 自己 `createDatabase()` |

#### 引擎与页面模型 {#engine-mapping}

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| 无 | `await ipe.ready`：所有内置服务就绪时 resolve；任一内置服务启动失败时以该错误 reject | 等待它的代码需要处理拒绝 |
| `wikiPage.createOnly(payload)` | `wikiPage.edit({ ...payload, createonly: 1 })` | `IWikiPage.createOnly()` 已删除 |
| `wikiPage.reloadSelfInfo()` | `await ctx.wikiPage.newFromTitle(title)` 重新获取 | `IWikiPage.reloadSelfInfo()` 已删除 |
| `WikiPage.newFromAnyKind({ title, pageId, revisionId })` | `ctx.wikiPage.newFromTitle()` / `newFromPageId()` / `newFromRevision()` | 已删除 |
| `wikiPage.edit(payload, params)` | `wikiPage.edit({ ...payload, ...params })` | 第二个参数已删除，额外的 API 参数并入第一个参数 |
| `ctx.wikiPage.createInstance(payload, noCache)` | `ctx.wikiPage.newFromTitle()` / `newFromPageId()` / `newFromRevision()` | `WikiPageService.createInstance()` 已删除 |
| `wikiPage.templates` / `wikiPage.images`（`newFromTitle()` 等取回的页面自带） | `await ctx.quickUsage.templates({ title })` / `images({ title })` | 取页面不再附带模板和图片，两者为空数组；需要时用 1.0 一栏的写法查询，会取完所有续页 |
| `newFromTitle(title, converttitles, rvsection, noCache)` 等末尾的 `noCache` | 删除该参数 | `newFromTitle`、`newFromPageId`、`newFromRevision` 每次都会请求 API |
| `PageInfo.touched` 总是存在 | `touched?: string` | 可能为 `undefined`，读取前先判断 |
| 同一次快速编辑可以反复 `submit()` | 一个 `quickEdit` 会话只保存一次 | 保存成功后再次提交会抛错，先 `ctx.quickEdit.refresh(session)` 或重新 `load()` |
| 用 `ctx.provide(name, value)` 提供服务 | `ctx.set(name, value)` 或继承 `Service` | 内置服务名（`api`、`preferences`、`wikiPage` 等）上，`provide(name, value)` 会被忽略 |

#### 样式类名 {#css-classes}

给 IPE 界面写过站点 CSS 或用选择器查找 IPE 元素的代码，按下表改写。1.0 的类名统一以 `ipe-` 开头，状态类以 `ipe-is-` 开头。

| 0.19 | 1.0 |
| --- | --- |
| `#ipe-edit-toolbox .btn-group`、`.btn-group.group1` / `.group2` | `.ipe-toolbox__group`、`.ipe-toolbox__group--group1` / `--group2` |
| `#ipe-edit-toolbox .btn-tip-group` | `.ipe-toolbox__item` |
| `#ipe-edit-toolbox .btn-tip` | `.ipe-toolbox__tip` |
| `#toolbox-toggler` | `.ipe-toolbox__toggler` |
| `#ipe-edit-toolbox.is-persistent` / `.is-hovered` | `#ipe-edit-toolbox.ipe-is-persistent` / `.ipe-is-hovered` |
| `.ipe-quickEdit` | `.ipe-quick-edit` |
| `.quick-diff` | `.ipe-quick-diff` |
| `.in-page-edit.ipe-quickPreview`、`.ipe-quickPreview__content` | `.ipe-quick-preview`、`.ipe-quick-preview__content` |
| `.quick-move`、`.quick-redirect`、`.ipe-quickUpload` | `.ipe-quick-move`、`.ipe-quick-redirect`、`.ipe-quick-upload` |
| `.ipe__in-article-link` | `.ipe-in-article-link` |
| `.icon-tabler`、`.icon-tabler-<名称>` | `.ipe-icon`、`.ipe-icon--<名称>`（名称不变，如 `pencil-bolt`） |
| 弹窗的 `.is-primary`、`.is-danger`、`.is-ghost`、`.is-text`、`.is-open` 等 | `.ipe-is-primary`、`.ipe-is-danger`、`.ipe-is-ghost`、`.ipe-is-text`、`.ipe-is-open` 等 |
| `.compact-buttons` | `.ipe-modal-compact-buttons` |
| `.size--<尺寸>` | `.ipe-modal-size--<尺寸>` |
| `.plugin--toast`、`.is-notify`、`.type-<类型>` | `.ipe-modal-plugin--toast`、`.ipe-is-notify`、`.ipe-modal-type--<类型>` |
| `.ipe-modal-toast-container.top.right` 等 | `.ipe-modal-toast-container--top.ipe-modal-toast-container--right` 等 |
| `.no-backdrop` | `.ipe-no-backdrop` |

快速编辑、移动、重定向、上传窗口里的元素结构可能随版本变化；要往窗口里加内容，请用 `view.slots`，不要依赖内部类名。

#### `@inpageedit/modal` 2.0 {#modal-2}

1.0 使用 `@inpageedit/modal` 2.0（`ctx.modal` 即它的实例）。除上表的类名外：

| 1.x | 2.0 | 注意 |
| --- | --- | --- |
| 选项 `stack`、`navigation`、`position` | 删除 | |
| `closeAfter: { time, displayTime, resetOnHover }` | `closeAfter: { time, resetOnHover }` | `displayTime` 已删除 |
| `backdrop: 'shared' \| 'byKindShared'` | `backdrop: true \| false` | 只接受布尔值 |
| `--ipe-modal-*` CSS 变量 | `--ipe-color-*`、`--ipe-radius` 等 IPE 设计变量 | 见 modal 的 README |
| `confirm()` 的回调只在点击按钮时调用 | 回调恰好调用一次：点“确定”为 `true`，取消、Esc、×、点击背景或弹窗被销毁时为 `false` | 依赖“关闭时不回调”的代码要改 |
| 无 | 按钮尺寸 `ipe-is-small` | |

#### 事件 {#events-mapping}

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `quick-edit/init-options` | `quick-edit/before-load`，参数 `{ target }` | 可拦截：原地修改 `target`，返回值表示中止原因 |
| `quick-edit/show-modal` | `quick-edit-ui/loading`，参数 `{ options, modal }` | |
| `quick-edit/wiki-page` | 逻辑：`quick-edit/loaded`（`session`）；界面：`quick-edit-ui/opened`（`view`） | 往窗口里加内容用 `view.slots` |
| `quick-edit/edit-notice` | 无 | 用 `quick-edit-ui/opened` + `view.slots.notices` 自行实现 |
| `quick-edit/submit` | 提交前：`quick-edit/before-submit`（`session, submission`，可拦截）；成功后：`quick-edit/submitted` | |
| `quick-edit/conflict`，参数 `{ wikiPage, text, error, ... }` | `quick-edit/conflict`（`session, submission, error`）；界面：`quick-edit-ui/conflict`（`view, { text }`） | |
| `quick-preview/show-modal` | `quick-preview-ui/show` | |
| `quick-preview/loaded` | `quick-preview-ui/loaded`（含 `output` 元素）；纯数据：`quick-preview/parsed` | |
| `quick-diff/init-options` | `quick-diff/before-compare`，可拦截 | |
| `quick-diff/loaded` | `quick-diff-ui/loaded`；纯数据：`quick-diff/compared` | |
| `quick-diff/quick-edit-modal` | `quick-edit-ui/opened` | |
| `quick-move/init-options`、`quick-move/show-modal` | `quick-move-ui/opened` | |
| `quick-move/submit` | `quick-move/before-submit`（可拦截）/ `quick-move/moved` | |
| `quick-redirect/init-options`、`quick-redirect/show-modal` | `quick-redirect-ui/opened` | |
| `quick-redirect/submit` | `quick-redirect/before-submit`（可拦截）/ `quick-redirect/created` | |
| `preferences-ui/modal-shown` | `preferences-ui/opened` | |
| `preferences-ui/form-data-saved` | `preferences-ui/saved` | |
| `preferences-ui/vue-app-mounted`、`preferences-ui/modal-tab-changed`、`preferences-ui/modal-closed` | 无 | |
| `plugin-store/registry-not-found`、`plugin-store/registry-removed` | 无 | |
| `current-page/popstate` | `current-page/changed` | |
| `current-page/resolve-title`、`current-page/resolve-action`、`current-page/resolve-main-page` | 无 | 当前页面以 `mw.config` 为准，不可覆盖 |
| `toolbox/toggle`、`toolbox/button-clicked`、`theme/changed`、`analytics/event`、`in-article-links/*` | 同名 | 参数不再带 `ctx` |
| `plugin-store/registry-fetched`、`plugin-store/plugin-installed`、`plugin-store/plugin-uninstalled` | `market/registry-fetched`、`market/plugin-installed`、`market/plugin-uninstalled` | 参数不再带 `ctx` |

完整的事件列表见 API 参考中的[内置功能](./api-references/features/)与[内置服务](./api-references/services/)。

#### 常见改写示例

一个 0.19 插件，用到了 `BasePlugin`、装饰器、Schemastery、`$` 模板和手动回收：

```ts
import { BasePlugin, Inject, RegisterPreferences, Schema, type InPageEdit } from '@inpageedit/core'

declare module '@inpageedit/core' {
  interface PreferencesMap {
    'wordCount.enabled': boolean
  }
}

@Inject(['quickEdit', 'preferences', '$'])
@RegisterPreferences(
  Schema.object({
    'wordCount.enabled': Schema.boolean().description('Show word count').default(true),
  }).extra('category', 'editor')
)
export default class PluginWordCount extends BasePlugin {
  constructor(ctx: InPageEdit) {
    super(ctx, {}, 'word-count')
  }
  protected start() {
    this.ctx.on('quick-edit/wiki-page', async ({ modal }) => {
      if (!(await this.ctx.preferences.get('wordCount.enabled'))) return
      const textarea = modal.get$content().querySelector('textarea')!
      const counter = document.createElement('span')
      counter.textContent = this.ctx.$`${textarea.value.length} characters`
      textarea.after(counter)
    })
  }
}
```

1.0 写法：

```ts twoslash
import type { InPageEdit } from '@inpageedit/core'

export default class WordCount {
  static inject = ['quickEditUI']

  constructor(ctx: InPageEdit) {
    ctx.i18n.define('wordCount', {
      en: { count: '{count} characters', enabled: 'Show word count' },
      'zh-hans': { count: '{count} 个字符', enabled: '显示字数' },
    })
    const prefs = ctx.preferences.define('wordCount', {
      schema: ctx.Schema.object({ enabled: ctx.Schema.boolean().default(true) }),
      form: {
        category: 'editor',
        fields: [{ key: 'enabled', type: 'boolean', label: '.enabled' }],
      },
    })

    ctx.on('quick-edit-ui/opened', (view) => {
      if (!prefs.get('enabled')) return
      const counter = document.createElement('span')
      counter.textContent = ctx.$('.count', { count: view.getText().length })
      ctx.mount(view.slots.afterEditor, counter)
    })
  }
}
```

### 完整改写示例：edit-any-page

以官方 registry 中的 [edit-any-page](https://github.com/inpageedit/plugin-registry/tree/master/packages/edit-any-page) 为例：它在工具盒中加一个按钮，点击后输入页面名并打开快速编辑。

改写前（0.19，`packages/edit-any-page/src/index.ts`）：

```ts
import { defineIPEPlugin } from '~~/defineIPEPlugin.js'

export default defineIPEPlugin({
  name: 'edit-any-page',
  inject: ['toolbox', 'quickEdit', 'modal'],
  apply(ctx) {
    const PencilBolt = () => {
      const i = document.createElement('i')
      i.classList.add('x-icon')
      i.innerHTML = `<svg>…</svg>` // 与原文相同，此处省略
      return i
    }
    ctx.toolbox.addButton({
      id: 'edit-any-page',
      icon: PencilBolt(),
      tooltip: 'Edit any page',
      onClick: () => {
        const form = document.createElement('form')
        const input = document.createElement('input')
        input.type = 'text'
        input.placeholder = 'Enter page name'
        input.value = mw.config.get('wgPageName')
        input.style.width = '100%'
        form.appendChild(input)
        const submit = () => {
          const pageName = input.value.trim()
          if (!pageName) return false
          ctx.quickEdit({
            title: pageName,
          })
          return true
        }
        const modal = ctx.modal.confirm(
          {
            title: 'Edit any page',
            content: form,
            center: true,
            className: 'in-page-edit',
          },
          (result) => {
            if (!result) return true
            return submit()
          }
        )
        // Press Enter to confirm
        form.addEventListener('submit', (e) => {
          e.preventDefault()
          if (submit()) {
            modal.close()
          }
        })
        // Auto focus and select all once the modal is mounted
        requestAnimationFrame(() => {
          input.focus()
          input.select()
        })
      },
    })

    ctx.on('dispose', () => {
      ctx.toolbox.removeButton('edit-any-page')
    })
  },
})
```

改写后（1.0）。按清单改动的地方：

- 第 1 条：`defineIPEPlugin(...)` 换成直接 `export default`，`apply(ctx: InPageEdit)` 标注类型；
- 第 4 条：`inject` 中的 `quickEdit` 换成 `quickEditUI`，`modal` 是内置服务，删掉；
- 第 8 条：删掉 `ctx.on('dispose', ...)` 和 `removeButton`；
- 第 11 条：`ctx.quickEdit({ title })` 换成 `ctx.quickEditUI.open({ title })`；
- 第 12 条：`mw.config.get('wgPageName')` 换成 `ctx.currentPage.wikiTitle`。

```ts twoslash
import type { InPageEdit } from '@inpageedit/core'

export default {
  name: 'edit-any-page',
  inject: ['toolbox', 'quickEditUI'],
  apply(ctx: InPageEdit) {
    const PencilBolt = () => {
      const i = document.createElement('i')
      i.classList.add('x-icon')
      i.innerHTML = `<svg>…</svg>` // 与原文相同，此处省略
      return i
    }
    ctx.toolbox.addButton({
      id: 'edit-any-page',
      icon: PencilBolt(),
      tooltip: 'Edit any page',
      onClick: () => {
        const form = document.createElement('form')
        const input = document.createElement('input')
        input.type = 'text'
        input.placeholder = 'Enter page name'
        input.value = ctx.currentPage.wikiTitle?.getPrefixedText() ?? ''
        input.style.width = '100%'
        form.appendChild(input)
        const submit = () => {
          const pageName = input.value.trim()
          if (!pageName) return false
          void ctx.quickEditUI.open({ title: pageName })
          return true
        }
        const modal = ctx.modal.confirm(
          {
            title: 'Edit any page',
            content: form,
            center: true,
            className: 'in-page-edit',
          },
          (result) => {
            if (result) submit()
          }
        )
        // Press Enter to confirm
        form.addEventListener('submit', (e) => {
          e.preventDefault()
          if (submit()) modal.close()
        })
        // Auto focus and select all once the modal is mounted
        requestAnimationFrame(() => {
          input.focus()
          input.select()
        })
      },
    })
  },
}
```

`modal.confirm` 的回调返回值在 0.19 和 1.0 中都会被忽略，所以改写后不再返回布尔值；想在点击“确定”后保持弹窗打开，调用回调第三个参数（点击事件）的 `preventDefault()`。

### 用 `@inpageedit/vite-plugin` 开发并发布到 npm {#vite-plugin}

插件可以放在自己的仓库里开发，以 npm 包发布，再列进你自己的插件市场（[registry v2](#registry-v2-fields) 可以直接列出 npm 包）：用户添加你的市场后，在插件市场中安装。会写代码的用户也可以按包名安装或直接载入，见[在代码中安装或载入插件](#code-only-install)。官方索引只收录官方插件，不收录第三方 npm 包。

#### 1. 初始化项目

```bash
mkdir ipe-plugin-edit-any-page && cd ipe-plugin-edit-any-page
npm init -y
npm i -D vite @inpageedit/vite-plugin@canary @inpageedit/core
```

`@inpageedit/core` 只用来提供类型。入口文件放在 `src/index.ts`（或 `.tsx`、`.js`），`export default` 一个插件。

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import { ipePlugin } from '@inpageedit/vite-plugin'

export default defineConfig({
  plugins: [ipePlugin()],
})
```

入口不在默认位置时写 `ipePlugin({ entry: 'src/main.ts' })`。

#### 2. 开发

```bash
npx vite
```

dev server 启动后会打印一行代码：

```js
import("http://localhost:5173/src/index.ts").then((m) => (window.__IPE_MODULES__ ||= []).push(m.default))
```

在装有 IPE 1.0 的任意 wiki 页面（包括线上 wiki，浏览器允许 https 页面加载 localhost）的控制台中粘贴它，或者临时写进 common.js。修改源码后只有这个插件被重新加载，插件代码不需要写任何 HMR 相关内容。

::: tip 和 AI 一起写插件
热更新只替换这一个插件：旧版本的事件、按钮、样式被回收，新版本装上，页面不刷新，正在编辑的内容和 IPE 的其他功能都不受影响。让 AI 助手在后台改代码时，每次保存都能直接在真实的 wiki 页面上看到结果，不用反复刷新页面、重新打开窗口。
:::

#### 3. 填写 `package.json`

```json [package.json]
{
  "name": "ipe-plugin-edit-any-page",
  "version": "1.0.0",
  "description": "Add an \"edit any page\" button to the toolbox",
  "author": "your-name",
  "license": "MIT",
  "type": "module",
  "keywords": ["ipe-plugin"],
  "repository": "github:your-name/ipe-plugin-edit-any-page",
  "files": ["dist"],
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "$ipe": {
    "entry": "dist/index.js",
    "styles": ["dist/style.css"]
  },
  "peerDependencies": {
    "@inpageedit/core": "^1.0.0-alpha.0"
  }
}
```

- **`$ipe.entry`**：构建产物中的 ESM 入口，默认导出插件。这里是 npm 包的 `$ipe` 格式；registry monorepo 中自托管插件的写法见[registry v2 字段参考](#registry-v2-fields)。
- **`$ipe.styles`**：随插件加载的样式表；插件没有 CSS 时省略这个字段。
- **展示信息**：插件市场显示 `name`、`description`、`author`、`contributors`、`repository`、`homepage`，`$ipe` 中不需要重复。
- **`peerDependencies`**：`@inpageedit/core` / `@inpageedit/engine` 与用户正在运行的 IPE 版本比较，其他包名与已安装插件的包名比较。规则见[声明兼容的版本](../plugins/thirdparty/contributing.md#声明兼容的版本)。注意 `^1.0.0` 不匹配 `1.0.0-alpha.0` 这样的预发布版本。
- **命名**：包名建议用 `ipe-plugin-*`，`keywords` 中包含 `ipe-plugin`，方便在 npm 上被找到。

#### 4. 构建与发布

```bash
npx vite build
npm publish
```

`vite build` 以库模式输出 `dist/index.js` 和一个 `dist/style.css`，并检查 `$ipe` 指向的文件确实是本次构建的产物：缺少 `$ipe.entry`、文件名对不上、或者构建出的 CSS 没有列进 `$ipe.styles` 时，构建会失败，并打印应该填写的 `$ipe` 值。

用户安装时记录版本范围 `^<安装的版本>`：同一大版本内的新版本在下次刷新页面时自动生效，跨大版本的更新需要用户在插件市场中确认。

#### 已知限制 {#known-limitations}

`vite build` 目前不会把 `@inpageedit/core` 标记为外部依赖：从它导入任何值（`import { Service } from '@inpageedit/core'`），都会把整个 core 打进产物。所以：

- 入口中对 `@inpageedit/core` 只使用 `import type`；
- 声明偏好用 `ctx.Schema`，不要导入 `Schema`；
- 能用函数或对象插件时，不继承 `Service`。

让 `@inpageedit/vite-plugin` 在构建时把这些导入改为运行时从 IPE 取值，是计划中的改进。

### 在代码中安装或载入插件 {#code-only-install}

插件市场的界面只从已添加的注册表安装插件，不提供按 npm 包名安装的入口。会写代码的用户（例如在自己的 common.js 中）可以调用下面三个方法，它们都需要 `inject: ['market']`：

| 方法 | 作用 |
| --- | --- |
| `ctx.market.inspectNpm(spec)` | 查看安装 `spec`（`name` 或 `name@range`）会得到什么，不安装也不执行插件代码。返回 `{ info, pkg, range, problems }`：解析出的版本信息、注册表格式的条目、将要跟随的版本范围（默认 `^<最新版本>`），以及 `peerDependencies` 不满足的问题列表 |
| `ctx.market.installNpm(spec)` | 从 npm 安装并写入偏好，以后每次启动都会加载，并跟随同一大版本的更新；`problems` 非空时以 `PluginPeerError` 拒绝。安装后的插件出现在插件市场的插件列表中（来源显示为 npm），可以在那里卸载，或调用 `ctx.market.uninstall('npm:', name)` |
| `ctx.market.loadPackage(url)` | 读取任意地址的 `package.json`，按其中的 `$ipe` 把插件载入当前页面，返回 `Promise<ForkScope>`。`entry` 和 `styles` 相对 `package.json` 的地址解析；`peerDependencies` 不满足时以 `PluginPeerError` 拒绝；同一个包已由插件市场安装时拒绝。它**不写入偏好**，插件市场也不列出它：每次加载页面都要由你的代码再调用一次，卸载时调用返回的 fork 的 `dispose()` |

同一个 npm 包只能装一份：已经从某个来源（注册表或 npm）装过时，从另一个来源再装会被拒绝。

```js twoslash [Special:MyPage/common.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'my-plugins',
  inject: ['market'],
  apply: function (ctx) {
    // Load a package straight from a CDN on every page view; nothing is saved
    ctx.market
      .loadPackage('https://cdn.jsdelivr.net/npm/ipe-plugin-example@1/package.json')
      .catch(function (error) {
        console.error('[my-plugins]', error)
      })
  },
})
```

插件代码以当前账号的权限运行。只载入你信任的包。

## 注册表维护者 {#registry-maintainers}

### 检查清单

- [ ] 保持 v1 注册表文件可访问：仍在 0.19 上的用户（1.0 正式发布前是大多数用户）读取它。不要修改 v1 文件的格式，v1 的 schema 禁止未知字段，加字段会让 0.19 报错。
- [ ] 按本页[插件作者](#plugin-authors)的清单，把仓库中的每个插件改写到 1.0 API，并在各自 `package.json` 中写 `peerDependencies`（`"@inpageedit/core": "^1.0.0-alpha.0"`）。
- [ ] 用生成脚本从 monorepo 产出 v2 索引，发布为 v1 文件**同一目录**下的 `registry.v2.json`；不要覆盖 v1 文件。
- [ ] 确认迁移效果：用户升级到 1.0 后，你的 v1 地址在插件市场中显示为「过期」；每次打开插件市场时，1.0 会重新检查过期地址本身和它同目录的 `registry.v2.json`，任一返回 v2 索引时，自动把市场移回正常列表，从它安装的插件也改记到新地址下。用户不需要手动添加新地址。
- [ ] （可选）把部分插件改为发布 npm 包，并在索引中用 npm 条目替换对应的自托管条目。

### 迁移步骤

1. **冻结 v1**。0.19 的插件商店读取 v1 地址；1.0 只读 v2。官方 v1 注册表同样已冻结：文件保持可访问，不再更新。
2. **改写插件**。v1 上的插件按 0.19 API 编写，在 1.0 上基本无法运行。先迁移插件，再发布 v2 索引。
3. **生成 v2 索引**。v2 是官方索引和第三方注册表共用的格式。条目有两种来源：
   - **自托管文件**：沿用 v1 的 loader，从 monorepo 中构建出的文件加载。生成时从插件目录的 `package.json` 读取 `name` 和 `peerDependencies`。
   - **npm 包**：包名加版本范围，以及生成时快照的 `$ipe`、展示信息和 `peerDependencies`。

   **你可以只维护 monorepo 中的自托管插件，不必把每个插件发成 npm 包。** 官方索引也是这样做的：它只由官方仓库构建出的自托管插件组成；某个官方插件改发 npm 后，用 npm 条目替换它的自托管条目。
4. **把 v2 放在 v1 旁边**。1.0 迁移用户设置时，官方 v1 地址换成官方 v2 索引；第三方 v1 地址移到「过期」列表，并在用户每次打开插件市场时重查：原地址或同目录的 `registry.v2.json` 返回 v2 索引时自动恢复（[用户看到的说明](../guide/migration-1.0.md#expired-registries)）。原地址直接改成 v2 也能恢复，但仍在 0.19 上的用户会读不了你的注册表，所以推荐同目录的 `registry.v2.json`。
5. **标记**。每个条目可以带 `verified`、`insecure`、`deprecated`，由注册表维护者写进索引（字段见[下表](#registry-v2-fields)）。`insecure` 的插件在插件市场中显示红色警告，安装前要求用户确认：插件代码以当前用户账号的权限运行。`verified` 的认证标记只在官方索引中显示。

### registry v2 字段参考 {#registry-v2-fields}

与 v1 的区别只有两处：`manifest_version` 是 `2`；每个包的加载方式从顶层的 `loader` 移到 `source` 中，并新增 npm 来源。其余字段沿用 v1。插件市场用 Schemastery 校验整个文件，可选字段写 `null` 和省略等价；校验失败的注册表整个不会加载。

**注册表**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `manifest_version` | `2` | 必填，固定为 `2` |
| `name` | string | 必填，注册表的显示名称 |
| `base_url` | string | `files` 来源的基础地址，相对注册表文件的地址解析，默认 `./` |
| `homepage` | string? | 注册表主页。与注册表文件不同源时插件市场会显示警告 |
| `generated_at` | string? | 生成时间 |
| `maintainers` | `{ name, email?, url? }[]`? | 维护者 |
| `repository` | `{ type, url }`? | 源码仓库 |
| `packages` | 包对象数组 | 必填 |

**包**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 必填，在本注册表内唯一。已安装的插件以“注册表地址 + id”记录，发布后不要改 |
| `name` | string | 必填，显示名称 |
| `version` | string | 必填 |
| `description`、`author`、`license`、`homepage`、`repository` | string? | 展示用 |
| `contributors` | string[]? | 贡献者的名字，取自 `package.json` 的 `contributors`。插件市场把它们列在 `author` 之后，同名只显示一次 |
| `categories` | string[]? | 分类，取自 `$ipe.categories`。插件市场按 `editor`（编辑器）、`toolbox`（工具盒）、`administration`（管理）、`theme`（主题，`skin` 同义）、`language-pack`（语言包）、`fun`（娱乐）筛选，一个插件可以出现在多个分类中；其他值照原样显示，归入「其他」 |
| `category` | string? | `categories` 的第一项，供只读单个分类的 1.0.x 使用 |
| `i18n` | `Record<string, { name?, description? }>`? | 名称和描述的翻译，按语言代码，取自 `$ipe.i18n`。插件市场按界面语言的回退链（如 `zh-tw` → `zh-hant` → `zh-hans`）选取，没有时用 `name`、`description` |
| `verified` | boolean? | 精选。只有官方索引的包会显示认证标记 |
| `insecure` | boolean? | 不安全，安装前要求用户确认 |
| `deprecated` | boolean? | 已弃用 |
| `downloads` | number? | npm 近一个月下载量 |
| `package_name` | string? | npm 包名，其他插件在 `peer_dependencies` 中用它引用本插件 |
| `peer_dependencies` | `Record<string, string>`? | 对 `@inpageedit/core`、`@inpageedit/engine` 和其他插件包的版本要求；不满足时插件市场拒绝安装和升级 |
| `source` | 见下表 | 必填 |

**`source`**

| `type` | 其他字段 | 说明 |
| --- | --- | --- |
| `"files"` | `loader: { kind, entry?, styles?, main_export? }` | 文件托管在 `base_url` 下。`kind` 为 `autoload`（默认）、`module`、`umd` 或 `styles`，含义与 v1 的 `loader` 相同 |
| `"npm"` | `package: string`、`manifest: { entry, styles? }` | 从 npm 加载：经偏好中的 npm registry 解析版本，再从 npm CDN 取文件。`manifest` 是该版本 `package.json#$ipe` 的快照，只用于展示 |

v1 包改写成 v2：把顶层的 `loader` 移进 `"source": { "type": "files", "loader": … }`，再把 `manifest_version` 改成 `2`。

## 站点管理员（common.js / gadget） {#site-admins}

### 检查清单

- [ ] 加载 IPE 的代码**不需要改**：`https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js`（以及 `lib/` 下的捆绑包）的路径保持不变。
- [ ] 在站点的 `MediaWiki:*.js` 和你的 `Special:MyPage/common.js` 中搜索 `__IPE_MODULES__`、`InPageEdit.ready`、`window.ipe`、`ipe.`，逐处按下面的对照表改写。
- [ ] 搜索 `preferences.set(`、`preferences.setMany(`、`localStorage`：0.19 中常见的“在 gadget 里写用户偏好”改成 `ctx.preferences.setDefaults(...)`（用户仍可修改）或 `ctx.preferences.lock(...)`（强制）。不要写用户已保存的偏好，也不要直接读写 IPE 的存储。见[反例](#site-admins-example)。
- [ ] 搜索 `registry.v1.json`、`i18n.index_url`：访问不到 ipe.wiki 的站点改用 `ctx.preferences.setDefaults('market', { registryMirror: '...' })`；`i18n.index_url` 已删除。
- [ ] 搜索 `quick-edit/wiki-page`、`quick-edit/show-modal`、`get$content`、`MutationObserver`：往快速编辑窗口里插内容的代码改成监听 `quick-edit-ui/opened` 并挂到 `view.slots` 上；只是想预填上传描述的，改用 `quickUpload.defaultDescription` 的站点默认值。
- [ ] 在站点 CSS 和脚本中搜索 `ipe`、`btn-tip`、`toolbox-toggler`、`is-primary`、`icon-tabler`：IPE 的类名有改动，按[样式类名对照](#css-classes)改写。
- [ ] 想要默认关闭部分功能时，用 `ctx.preferences.setDefaults('loader', { quickMove: false })`，见[内置功能开关](../plugins/official/features.md)。
- [ ] 在页面中确认控制台没有 `[InPageEdit]` 报错。

### 加载与版本

自动加载器的地址不变：不带版本号的地址（`https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js`）已经切换到 1.0。需要更多时间改写定制代码的站点，可以先把地址固定在 0.19：

```
https://cdn.jsdelivr.net/npm/@inpageedit/core@0.19/dist/index.js
```

IPE 之后的预发布版发布在 npm 的 `canary` 标签上（`@inpageedit/core@canary`），可以用来提前测试站点脚本和插件。

1.0 通过 `RLQ` 等待 MediaWiki 的 startup 模块，然后从 `mw.config` 读取当前页面、用户和地址信息，不再解析 `link[rel=EditURI]` 或 `link[rel=canonical]`。它不等待 jQuery 等其他模块：从 common.js 或小工具加载时立即启动，用油猴等方式更早注入时等到 startup 运行。不是 MediaWiki 的页面没有 `RLQ` 处理者，IPE 不会启动。

### 0.19 写法与 1.0 写法对照

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `__IPE_MODULES__.push((ipe) => { ... })`：函数收到 IPE **根实例**，直接被调用一次 | `__IPE_MODULES__.push((ctx) => { ... })`：每个模块都交给 `ipe.plugin()` 加载，收到的是**这个模块自己的**插件上下文 | 用 `ctx` 做的事情可以被追踪和撤销；对象和类形式的模块也会被加载（0.19 会静默忽略它们） |
| IPE 加载后对 `window.__IPE_MODULES__` 重新赋值会覆盖队列 | 赋值和 `push` 都会安装模块，加载前后均可 | |
| `mw.hook('InPageEdit.ready').add((ipe) => ...)`：在模块执行**之前**触发 | 仍然可用，在 `__IPE_MODULES__` 中的模块安装**之后**触发，参数仍是根实例 | 新代码请用 `__IPE_MODULES__`。在回调里用 `ipe.plugin(...)` 包住你的代码，副作用才能被回收 |
| `ipe.preferences.set('quickEdit.editSummary', '...')`：写进用户自己的设置，用户改不回来 | `ctx.preferences.setDefaults('quickEdit', { summary: '...' })` | 站点默认值：用户仍可在面板中修改，没改过的用户跟随站点 |
| 无 | `ctx.preferences.lock('quickEdit', { summary: '...' })` | 锁定：面板中这一项被禁用并注明来源（有名字的插件显示插件名，`window.ipe` 或未命名的 `__IPE_MODULES__` 显示为脚本）。通常只写在用户自己的 common.js 中 |
| 无法关闭部分功能 | `ctx.preferences.setDefaults('loader', { quickMove: false })`；强制关闭用 `ctx.preferences.lock('loader', { … })` | 工具盒和设置面板不能关闭；需要完全自定义时用 [SDK 模式](./sdk.md) |
| `ipe.on('quick-edit/wiki-page', ({ modal }) => modal.get$content()...)` | `ctx.on('quick-edit-ui/opened', (view) => ctx.mount(view.slots.notices, el))` | 需要 `inject: ['quickEditUI']`。slots 是唯一承诺稳定的界面契约，见[事件系统：slots](./plugins-101/2.event.md#扩展界面-slots) |
| 修改界面文字：无正式方式 | `ctx.i18n.define('$zh-hans', { 'quickEditUI.quickEdit': '...' })` | `$<语言>` 覆盖层优先级最高，见[国际化：覆盖词条](./plugins-101/6.i18n.md#覆盖词条) |
| `ipe.quickEdit({ title })` | `ctx.quickEditUI.open({ title })` | 需要 `inject: ['quickEditUI']`。其他功能见[插件作者对照表](#api-mapping) |

偏好的四层优先级（schema 默认值 < 站点默认值 < 用户值 < 锁定值）见[插件配置：配置的优先级](./plugins-101/5.configuration.md#配置的优先级)。

### 完整示例

一个站点 gadget：加载 IPE，设置站点默认值，并在快速编辑窗口中显示编辑提示。

::: code-group

```js [0.19: MediaWiki:Gadget-IPE-NEXT.js]
mw.hook('InPageEdit.ready').add((ipe) => {
  ipe.preferences.set('quickEdit.editMinor', true)
  ipe.preferences.set('quickEdit.editSummary', '快速编辑')

  ipe.plugin({
    name: 'edit-notice',
    inject: [],
    apply(ctx) {
      ctx.on('quick-edit/wiki-page', ({ modal, wikiPage }) => {
        modal
          .get$content()
          .before($('<p>').text(`你正在编辑 ${wikiPage.title}`).css({ color: 'red' }))
      })
    },
  })
})

document.body.append(
  Object.assign(document.createElement('script'), {
    src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
    type: 'module',
  })
)
```

```js [1.0: MediaWiki:Gadget-IPE-NEXT.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(
  {
    name: 'site-defaults',
    apply: function (ctx) {
      ctx.preferences.setDefaults('quickEdit', {
        minor: true,
        summary: '{section.autocomment} 快速编辑',
      })
    },
  },
  {
    name: 'edit-notice',
    inject: ['quickEditUI'],
    apply: function (ctx) {
      ctx.on('quick-edit-ui/opened', function (view) {
        var notice = document.createElement('p')
        notice.style.color = 'red'
        notice.textContent = '你正在编辑 ' + view.session.page.title
        ctx.mount(view.slots.notices, notice)
      })
    },
  }
)

document.body.append(
  Object.assign(document.createElement('script'), {
    src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
    type: 'module',
  })
)
```

:::

用户自己的 common.js 锁定一项设置：

```js twoslash [Special:MyPage/common.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'my-summary',
  apply: function (ctx) {
    ctx.preferences.lock('quickEdit', { summary: '{section.autocomment} 小修' })
  },
})
```

仍在使用 `mw.hook` 的 gadget，把代码包进 `ipe.plugin()`：

```js twoslash
mw.hook('InPageEdit.ready').add(function (ipe) {
  ipe.plugin({
    name: 'my-gadget',
    inject: ['toolbox'],
    apply: function (ctx) {
      ctx.toolbox.addButton({
        id: 'my-gadget',
        icon: '⭐',
        onClick: function () {
          alert('hi')
        },
      })
    },
  })
})
```

### 反例：改写一个 0.19 小工具 {#site-admins-example}

下面是某 Miraheze 站点的 0.19 小工具（节选，省略了与 IPE 无关的部分）。它在 0.19 上能用，但几乎每一部分都是 1.0 不再支持的写法：

```js [0.19: MediaWiki:Gadget-InPageEditNext.js（节选）]
$('<script src="https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js" type="module"></script>').appendTo('body')

mw.hook('InPageEdit.ready').add(() => {
  // ① 只执行一次：把站点的选择写进当前用户自己的设置
  if (!localStorage.getItem('ipe_patched')) {
    ipe.plugin({
      inject: ['preferences'],
      apply: async (ctx) => {
        const registries = await ctx.preferences.get('pluginStore.registries')
        await ctx.preferences.setMany({
          theme: 'site',
          'i18n.index_url': 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/i18n/index.json',
          'pluginStore.registries': [
            ...registries,
            'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v1.json',
          ],
        })
        localStorage.setItem('ipe_patched', '1')
      },
    })
  }

  // ② 监视整个页面，等上传窗口出现后往描述框里填默认内容
  new MutationObserver(() => {
    const $description = $('.ipe-quickUpload textarea#mu_text')
    if ($description.length && !$description.val().trim()) {
      $description.val('== {{int:filedesc}} ==\n……')
      $description.trigger('input')
    }
  }).observe(document.body, { childList: true, subtree: true })

  // ③ 给正文中的快速编辑链接加上皮肤的按钮样式
  ipe.on('in-article-links/anchor-parsed', () => {
    Promise.resolve().then(() => {
      $('.mw-editsection .ipe__in-article-link').addClass('cdx-button ……')
    })
  })
})
```

逐段看它在 1.0 上的问题：

- **加载地址**：这一行不用改。不带版本号的地址在 1.0 正式发布时会自动指向 1.0，所以其余代码要在那之前改好。
- **① 写用户设置**：
  - 1.0 的 `preferences.get` 和 `setMany` 都要先传命名空间（`get('market', 'registries')`、`setMany('market', {...})`；0.19 的 `pluginStore` 在 1.0 中叫 `market`）。旧的单参数 `get` 读不到值，随后展开 `registries` 时抛错；错误被 `catch` 吞掉，标记不会写入，于是每次加载页面都重试一次。
  - 即使调用成功，写进用户设置也是错的：站点的选择变成了用户自己的选择，用户看不出它来自站点，也无法“恢复默认”；站点以后改主意，已经被写过的用户不会跟随。`localStorage` 标记还只按浏览器记录，换浏览器或换账号的结果各不相同。站点要的是**站点默认值**：`ctx.preferences.setDefaults()`。
  - `i18n.index_url` 在 1.0 中已删除，界面文字随 IPE 打包。
  - 追加 jsDelivr 上的官方 v1 注册表，是为了在访问不到 ipe.wiki 的站点上使用官方插件。1.0 不读取 v1；应当设置官方索引的镜像 `market.registryMirror`。镜像只改变下载索引的地址，用户已安装的插件和自己添加的注册表都不受影响。
  - 0.19 时已经写进用户设置的值，会在迁移时成为这些用户自己的设置；其中 jsDelivr 上的官方 v1 地址会被换成官方 v2 索引。
- **② MutationObserver**：它在每个页面上监视整个 `body` 的所有变化，开销不小；而且 1.0 的上传窗口没有 `.ipe-quickUpload` 类，也没有 `#mu_text` 这个 id，这段代码会静默失效。1.0 提供了设置项 `quickUpload.defaultDescription`（上传描述的默认内容），站点用 `setDefaults` 设置即可，用户仍可在设置面板中修改。
- **③ 给链接加样式**：
  - 类名 `ipe__in-article-link` 在 1.0 中改为 `ipe-in-article-link`，见[样式类名对照](#css-classes)。
  - `ipe.on(...)` 挂在根实例上，副作用无法被回收；要监听事件，请在 `__IPE_MODULES__` 的模块里用 `ctx.on(...)`。
  - `in-article-links/anchor-parsed` 只在一个链接**第一次**被解析时触发。用户修改相关设置后，IPE 会重建快速编辑链接，但不会再次触发这个事件，新建的链接就拿不到这些类。只想改外观时，更可靠的做法是在站点 CSS 中为 `.mw-editsection .ipe-in-article-link` 设置 `--ipe-page-link-*` 变量，见[页内链：样式](/plugins/official/in-article-links#style)。

改写为 1.0：

```js twoslash [1.0: MediaWiki:Gadget-InPageEditNext.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'site-defaults',
  apply: function (ctx) {
    // Site defaults: users can still change them in the settings panel
    ctx.preferences.setDefaults('theme', { theme: 'site' })
    // This wiki cannot reach ipe.wiki: fetch the official index from jsDelivr
    ctx.preferences.setDefaults('market', {
      registryMirror:
        'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json',
    })
    ctx.preferences.setDefaults('quickUpload', {
      defaultDescription: '== {{int:filedesc}} ==\n……',
    })
  },
})

document.body.append(
  Object.assign(document.createElement('script'), {
    src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
    type: 'module',
  })
)
```

```css [MediaWiki:Gadget-InPageEditNext.css]
/* Style the quick-edit links next to section edit links */
.mw-editsection .ipe-in-article-link {
  --ipe-page-link-margin: 0;
}
```

`__IPE_MODULES__` 可以在加载 IPE 之前或之后写入，所以模块和加载代码的先后顺序无所谓。
