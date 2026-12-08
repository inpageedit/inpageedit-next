# 迁移到 InPageEdit 1.0

## 总览

1.0 是一次不向后兼容的重构：

- **分层**：原来的 `@inpageedit/core` 拆成两层。环境无关的 **`@inpageedit/engine`** 负责上下文、偏好、i18n、存储和各功能的逻辑服务（`quickEdit`、`quickDiff`……）；**`@inpageedit/core`** 是浏览器层兼发行版，负责工具盒、弹窗、设置面板、插件商店和各功能的界面服务（`quickEditUI`、`quickDiffUI`……），并把 engine 打包在内。详见[开发者指南](./index.md#重新认识-inpageedit)。
- **插件写法**：删除 `BasePlugin` 和所有装饰器，只用 Cordis 原生的函数、对象、类三种写法。副作用由 IPE 自动回收，不再手写 `on('dispose')`。
- **偏好**：Schemastery 换成 zod 4；偏好按命名空间声明，有站点默认值（`setDefaults`）和代码锁定（`lock`）两层。
- **i18n**：显式 key，词条随插件打包；模板语法永远不执行代码。
- **代码配置**：唯一入口是 `window.__IPE_MODULES__`，每个模块都按插件加载。
- **UI**：内部从 Vue / jsx-dom 迁移到 Solid；对外的扩展点是事件加 slots。
- **插件分发**：插件可以在自己的仓库里用 `@inpageedit/vite-plugin` 开发，发布到 npm；插件商店改读 registry v2。

按你的身份跳到对应章节：

| 你是 | 要做的事 | 章节 |
| --- | --- | --- |
| 普通用户 | 基本不用做什么，设置会自动迁移 | [普通用户](#users) |
| 站点管理员（common.js、gadget） | 加载地址不变；改写 `__IPE_MODULES__` 和 `mw.hook` 里的代码 | [站点管理员](#site-admins) |
| 插件作者 | 按清单改写插件，可选发布到 npm | [插件作者](#plugin-authors) |
| 插件市场维护者 | 把 v1 注册表迁移到 v2 | [插件市场维护者](#registry-maintainers) |

::: tip 写给 AI agent
每节开头的检查清单可以逐条执行。清单里的搜索模式是字面字符串，用 `grep -rn` 或同类工具在插件源码中查找；每命中一处，按随后的对照表改写。
:::

## 普通用户 {#users}

### 检查清单

- [ ] （可选，升级前）在 0.19 的设置面板中把偏好备份到用户页 `User:<用户名>/ipe-prefs.json` 或导出为 JSON 文件。1.0 迁移完成后会清空旧数据，退回 0.19 时设置会变回默认值；备份可以在两个版本中导入。
- [ ] 升级后打开设置面板，检查“快速编辑”的编辑摘要：如果你在 0.19 中自定义过摘要，请按下文[编辑摘要](#summary)一节调整。
- [ ] 如果你在 0.19 中添加过第三方插件市场，打开插件商店确认提示：这些市场在 1.0 中暂不可用。

### 设置会自动迁移

首次启动 1.0 时，IPE 会把当前账号在 0.19 中保存的设置一次性搬到新的存储中，然后清空旧数据。迁移按 wiki 分别进行（浏览器存储本来就按站点隔离），每个值都会经过 1.0 的校验，不合法的值被跳过；如果你已经在 1.0 中改过某一项，以 1.0 中的值为准。

| 0.19 设置项 | 1.0 设置项 | 说明 |
| --- | --- | --- |
| `quickEdit.editSummary` | `quickEdit.summary` | 语法有变化，见[编辑摘要](#summary) |
| `quickEdit.editMinor` | `quickEdit.minor` | |
| `quickEdit.watchList` | `quickEdit.watchlist` | |
| `quickEdit.outSideClose` | `quickEditUI.outSideClose` | |
| `quickEdit.keyshortcut.save` | `quickEditUI.keyshortcutSave` | |
| `quickEdit.editFont` | `quickEditUI.editFont` | |
| `quickPreview.keyshortcut` | `quickPreviewUI.keyshortcut` | |
| `quickDiff.keyshortcut` | `quickDiffUI.keyshortcut` | |
| `quickMove.reason` | `quickMove.reason` | 不变 |
| `quickRedirect.reason` | `quickRedirect.reason` | 不变 |
| `quickUpload.summary` | `quickUpload.summary` | 不变 |
| `toolboxAlwaysShow` | `toolbox.alwaysShow` | |
| `theme` | `theme.theme` | |
| `language` | `i18n.language` | |
| `inArticleLinks.enable` | `inArticleLinks.enable` | 不变 |
| `inArticleLinks.quickEdit.enable` | `inArticleLinks.quickEdit` | |
| `inArticleLinks.quickDiff.enable` | `inArticleLinks.quickDiff` | |
| `inArticleLinks.quickEdit.redlinks` | `inArticleLinks.redlinks` | |
| `analytics.enabled` | `analytics.enabled` | 不变 |
| `pluginStore.registries` | `pluginStore.registries` | 官方 v1 地址换成官方 v2 地址；其他 v1 地址保留但不再请求 |
| `pluginStore.plugins` | `pluginStore.plugins` | 从官方注册表安装的插件随地址一起换到 v2 |

以下 0.19 设置项被丢弃：

| 0.19 设置项 | 原因 |
| --- | --- |
| `pluginStore.cdnForNpm` | 1.0 从 npm 安装插件的方式重新设计，旧值不再适用 |
| `i18n.index_url` | 1.0 的界面文字随 IPE 打包，不再联网下载 |

1.0 新增了 `quickEdit.summaryOldRevision`（编辑历史版本时的摘要）和 `preset.name`（功能组合）两项设置。

0.19 的备份文件（用户页 `ipe-prefs.json` 或导出的 JSON）在 1.0 的设置面板“同步”分页中导入时，会按上表自动换成新的设置项。

### 编辑摘要 {#summary}

1.0 的默认摘要是：

- 编辑最新版本：`{section.autocomment} [IPE-NEXT] Quick edit`，编辑段落时会自动带上 `/* 段落标题 */`；
- 编辑历史版本：`{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})`。

摘要是模板：`{变量}` 会被替换，模板永远不会执行代码。如果你的 0.19 自定义摘要是一段纯文本，迁移后它不会带段落标题，可以在开头加上 `{section.autocomment} `；如果摘要里本来就有字面的 `{`，需要写成 `\{`。可用的变量见[国际化：模板语法](./plugins-101/6.i18n.md#模板语法)。

### 界面变化

- **设置面板**：被站点或你自己的 common.js 锁定的设置项会被禁用，并显示锁定它的模块名；同一分组中的其他项照常可改。与默认值相同的值不会被保存，以后站点或新版本修改默认值时你会自动跟随。
- **功能组合（preset）**：设置面板中可以在 `standard`（全部官方功能，默认）和 `minimal`（快速编辑、预览、差异与设置面板）之间切换。
- **界面语言**：默认跟随 wiki 的用户界面语言，也可以跟随站点内容语言或指定语言代码。
- **插件商店**：只读取 registry v2 格式的市场；可以输入 npm 包名直接安装官方索引以外的插件，安装前会显示元信息和安全提示。0.19 中添加的第三方 v1 市场仍保留在设置中，但 1.0 不会再请求它们，商店会提示该市场尚未支持 1.0。v1 市场上的插件按 0.19 的 API 编写，在 1.0 上基本无法运行，需要等市场维护者迁移。
- **快速编辑**：不内置编辑提示（editnotice）。站点可以用 gadget 自行添加，见[站点管理员](#site-admins)一节的示例。

## 站点管理员（common.js / gadget） {#site-admins}

### 检查清单

- [ ] 加载 IPE 的代码**不需要改**：`https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js`（以及 `lib/` 下的捆绑包）的路径保持不变。
- [ ] 在站点的 `MediaWiki:*.js` 和你的 `Special:MyPage/common.js` 中搜索 `__IPE_MODULES__`、`InPageEdit.ready`、`window.ipe`、`ipe.`，逐处按下面的对照表改写。
- [ ] 搜索 `preferences.set(`：0.19 中常见的“在 gadget 里写用户偏好”改成 `ctx.preferences.setDefaults(...)`（用户仍可修改）或 `ctx.preferences.lock(...)`（强制）。
- [ ] 搜索 `quick-edit/wiki-page`、`quick-edit/show-modal`、`get$content`、`MutationObserver`：往快速编辑窗口里插内容的代码改成监听 `quick-edit-ui/opened` 并挂到 `view.slots` 上。
- [ ] 想要精简功能时，用 `ctx.preferences.setDefaults('preset', { name: 'minimal' })`。
- [ ] 在页面中确认控制台没有 `[InPageEdit]` 报错。

### 加载与版本

自动加载器的地址不变。1.0 的预发布版发布在 npm 的 `canary` 标签上，不带版本号的地址在 1.0 正式发布前仍然是 0.19。想提前试用，把地址换成：

```
https://cdn.jsdelivr.net/npm/@inpageedit/core@canary/dist/index.js
```

1.0 从页面 `<head>` 中的 `RLCONF` 读取当前页面、用户和地址信息，不再解析 `link[rel=EditURI]` 或 `link[rel=canonical]`。页面上没有 `RLCONF` 时，IPE 会在控制台报错并停止启动。

### 0.19 写法与 1.0 写法对照

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `__IPE_MODULES__.push((ipe) => { ... })`：函数收到 IPE **根实例**，直接被调用一次 | `__IPE_MODULES__.push((ctx) => { ... })`：每个模块都交给 `ipe.plugin()` 加载，收到的是**这个模块自己的**插件上下文 | 用 `ctx` 做的事情可以被追踪和撤销；对象和类形式的模块也会被加载（0.19 会静默忽略它们） |
| IPE 加载后对 `window.__IPE_MODULES__` 重新赋值会覆盖队列 | 赋值和 `push` 都会安装模块，加载前后均可 | |
| `mw.hook('InPageEdit.ready').add((ipe) => ...)`：在模块执行**之前**触发 | 仍然可用，在 `__IPE_MODULES__` 中的模块安装**之后**触发，参数仍是根实例 | 新代码请用 `__IPE_MODULES__`。在回调里用 `ipe.plugin(...)` 包住你的代码，副作用才能被回收 |
| `ipe.preferences.set('quickEdit.editSummary', '...')`：写进用户自己的设置，用户改不回来 | `ctx.preferences.setDefaults('quickEdit', { summary: '...' })` | 站点默认值：用户仍可在面板中修改，没改过的用户跟随站点 |
| 无 | `ctx.preferences.lock('quickEdit', { summary: '...' })` | 锁定：面板中这一项被禁用并显示模块名。通常只写在用户自己的 common.js 中 |
| 无法关闭部分功能 | `ctx.preferences.setDefaults('preset', { name: 'minimal' })`；或 `ctx.preset.use('minimal')`（等价于锁定 `preset.name`） | |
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

```js twoslash [1.0: MediaWiki:Gadget-IPE-NEXT.js]
;(window.__IPE_MODULES__ ||= []).push(
  {
    name: 'site-defaults',
    apply(ctx) {
      ctx.preferences.setDefaults('quickEdit', {
        minor: true,
        summary: '{section.autocomment} 快速编辑',
      })
    },
  },
  {
    name: 'edit-notice',
    inject: ['quickEditUI'],
    apply(ctx) {
      ctx.on('quick-edit-ui/opened', (view) => {
        const notice = document.createElement('p')
        notice.style.color = 'red'
        notice.textContent = `你正在编辑 ${view.session.page.title}`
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
;(window.__IPE_MODULES__ ||= []).push({
  name: 'my-summary',
  apply(ctx) {
    ctx.preferences.lock('quickEdit', { summary: '{section.autocomment} 小修' })
  },
})
```

仍在使用 `mw.hook` 的 gadget，把代码包进 `ipe.plugin()`：

```js twoslash
mw.hook('InPageEdit.ready').add((ipe) => {
  ipe.plugin({
    name: 'my-gadget',
    inject: ['toolbox'],
    apply(ctx) {
      ctx.toolbox.addButton({ id: 'my-gadget', icon: '⭐', onClick: () => alert('hi') })
    },
  })
})
```

## 插件作者 {#plugin-authors}

### 检查清单

按顺序执行。每条的搜索模式都是字面字符串。

1. [ ] **入口**：确认插件入口 `export default` 一个插件（函数、`{ name, inject, apply }` 对象或类）。registry 仓库中 `defineIPEPlugin({...})` 包裹的对象可以直接 `export default`。
2. [ ] **BasePlugin**：搜索 `BasePlugin`。改成普通类（`constructor(ctx, config)`，依赖写在 `static inject`）或对象插件；`start()` 的内容移进 constructor / `apply`；`stop()` 里撤销 IPE API 副作用的代码删除，撤销自己副作用的代码改用 `ctx.effect()`；`this.logger` 改为 `ctx.logger('名称')`。
3. [ ] **装饰器**：搜索 `@Inject(`，改成 `static inject = [...]`（类）或 `inject: [...]`（对象）。搜索 `@RegisterPreferences(`、`PreferencesSchema`，按第 5 条改写。删除 `experimentalDecorators` 之类的编译选项。
4. [ ] **依赖名**：在 `inject` 列表和代码中，把 0.19 服务名换成 1.0 服务名：`quickEdit` → `quickEditUI`（打开窗口）或 `quickEdit`（只用逻辑），`quickPreview` → `quickPreviewUI`，`quickDiff` → `quickDiffUI`，`quickMove` → `quickMoveUI`，`quickRedirect` → `quickRedirectUI`，`quickUpload` → `quickUploadUI`，`quickUsage` → `quickUsageUI`，`store` → `pluginStore`。从 `inject` 中删除 `$`、`$$`、`prefs`（不再存在）。内置服务（`api`、`wiki`、`preferences`、`i18n`、`storage`、`modal`、`resourceLoader`、`currentPage` 等）可以不写进 `inject`。
5. [ ] **偏好**：搜索 `Schema.`、`schemastery`、`ctx.schema`、`registerCustomConfig(`、`PreferencesMap`。每个插件改为在 `apply` 中调用一次 `ctx.preferences.define('<命名空间>', { schema: z.object({...}), form })`，键名去掉命名空间前缀（`'myPlugin.foo'` → `foo`）。删除 `PreferencesMap` 的类型扩展，类型由返回的句柄推导。
6. [ ] **读写偏好**：搜索 `preferences.get(`、`preferences.set(`、`preferences.setMany(`、`prefs.`。`await ctx.preferences.get('ns.key')` 改为 `prefs.get('key')`（同步）；`set` 改为 `prefs.set('key', value)`。搜索 `'preferences/changed'`，能用 `prefs.watch('key', cb)` 的改用它。
7. [ ] **i18n**：搜索 `` $` ``、`` $$` ``、`$raw`、`$$raw`、<code v-pre>{{</code>。在插件目录建 `locales/en.json`（以及其他语言），用 `ctx.i18n.define('<命名空间>', { en, ... })` 注册；`` $`Some text` `` 改为 `ctx.$('.someKey')`；词条里的 <code v-pre>{{ $1 }}</code> / <code v-pre>{{ expr }}</code> 改为命名参数 `{name}`，并在调用处传 `ctx.$('.key', { name })`。
8. [ ] **手动回收**：搜索 `on('dispose'`、`once('dispose'`、`removeButton(`、`addDisposeHandler`、`removeStyle(`。IPE API 产生的副作用会自动回收，删掉这些清理代码；自己直接调用浏览器 API 产生的副作用改用 `ctx.effect(() => { ...; return undo })`。见[生命周期](./plugins-101/3.lifecycle.md)。
9. [ ] **根实例**：搜索 `window.ipe`、`ctx.root`、`ipe.on(`、`ipe.plugin(`（插件内部）。一律改用插件自己的 `ctx`，否则副作用不会被回收。
10. [ ] **事件**：搜索 `ctx.on('`，按[事件对照](#events-mapping)逐个改名并调整参数。1.0 的事件参数不再带 `ctx` 字段。搜索 `get$content(`、`querySelector(`、`MutationObserver`：往官方窗口中插入内容改为监听 `*-ui/opened` 并使用 `ctx.mount(view.slots.<slot>, el)`。
11. [ ] **服务方法**：搜索 `ctx.quickEdit(`、`.showModal(`、`comparePages(`、`createQuickDiffButton(`、`ctx.store`、`withInject(`、`mwConfig`、`getSciprtUrl`、`simpleKV`、`createDatabase(`，按[对照表](#api-mapping)改写。
12. [ ] **MediaWiki 全局**：搜索 `mw.config.get(`。在浏览器层插件里，`wgPageName` 等页面信息改从 `ctx.currentPage.pageContext` 读取，当前标题用 `ctx.currentPage.wikiTitle`；用户和站点信息用 `ctx.wiki`。仍需要 `mw`（例如 `mw.loader`）时可以继续使用，但插件就只能在 MediaWiki 页面中运行。
13. [ ] **导入路径**：搜索 `@inpageedit/core/`（带子路径）。`./core`、`./InPageEdit`、`./components`、`./models`、`./plugins`、`./services` 子路径已删除，类型从 `@inpageedit/core` 导入。类型扩展写 `declare module '@inpageedit/core' { interface InPageEdit {...}; interface Events {...} }`。
14. [ ] **兼容声明**：在 `package.json` 的 `peerDependencies` 中写 `"@inpageedit/core": "^1.0.0-alpha.0"`（只用 engine 能力时写 `@inpageedit/engine`）。
15. [ ] **验证**：用 `@inpageedit/vite-plugin` 启动 dev server（见[下文](#vite-plugin)），在装有 IPE 1.0 的 wiki 页面控制台中执行 `import('<dev server 打印的入口地址>').then((m) => (window.fork = ipe.plugin(m.default)))`，确认插件生效、控制台没有 `is not registered` 警告；再执行 `fork.dispose()`，确认它加的按钮、样式、DOM 全部消失。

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
| `@RegisterPreferences(Schema.object({ 'ns.key': ... }))` / `static PreferencesSchema` | `const prefs = ctx.preferences.define('ns', { schema: z.object({ key: ... }), form })` | 在 `apply` / constructor 里调用；插件卸载时定义随之移除 |
| `Schema`（schemastery）、`ctx.schema` | `z`（zod 4） | 用 IPE 导出的 `z`，见下方[已知限制](#known-limitations) |
| `Schema.string().default('x')` | `z.string().default('x')` | |
| `Schema.union([Schema.const('a'), Schema.const('b')])` | `z.enum(['a', 'b'])` | 选项文字写在 field 的 `optionLabels` |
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
| `ctx.store`（插件商店） | `ctx.pluginStore` | `install(registry, id)`、`uninstall(registry, id)` |
| `ctx.store.showModal()` | `ctx.preferencesUI.open('plugin-store')` | |
| `ctx.preferencesUI.showModal()` | `ctx.preferencesUI.open(category?)` | |

#### 页面、站点与存储

| 0.19 | 1.0 | 注意 |
| --- | --- | --- |
| `ctx.wiki.mwConfig.get('wgPageName')` | `ctx.currentPage.pageContext.wgPageName` | 来自 `RLCONF`；`mwConfig` 已删除 |
| `ctx.currentPage.wikiTitle` | `ctx.currentPage.wikiTitle` | 不变 |
| `ctx.currentPage.wikiAction` | `ctx.currentPage.action` | |
| `ctx.currentPage.canonicalUrl` | 无 | 当前页面以 `RLCONF` 为准 |
| `ctx.getSciprtUrl()`、`ctx.getMainpageUrl()` | `ctx.wiki.getScriptUrl()`、`ctx.wiki.getMainpageUrl()` | `ctx.getUrl()` 不变 |
| `ctx.storage.createDatabase(name, ttl, version, engine)` | `ctx.storage.createDatabase(name, { ttl, version, scope })` | 存储实现由宿主决定；默认按 wiki 隔离，`scope: 'global'` 跨 wiki 共享 |
| `db.get(key)` 返回 `null` | `db.get(key)` 返回 `undefined` | |
| `db.set({ a, b })` 批量写入 | 逐个 `db.set(key, value)` | |
| `db.keys()`、`db.values()`、`db.entries()`、`db.updatedAt()` | 无（有 `db.getEntry(key)`） | |
| `ctx.storage.kv`、`simpleKV`、`memoryKV` | 无 | 自己 `createDatabase()` |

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
| `current-page/resolve-title`、`current-page/resolve-action`、`current-page/resolve-main-page` | 无 | 当前页面以 `RLCONF` 为准，不可覆盖 |
| `toolbox/toggle`、`toolbox/button-clicked`、`theme/changed`、`analytics/event`、`in-article-links/*`、`plugin-store/registry-fetched`、`plugin-store/plugin-installed`、`plugin-store/plugin-uninstalled` | 同名 | 参数不再带 `ctx` |

完整的事件列表见[事件系统：事件一览](./plugins-101/2.event.md#事件一览)。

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
import { z, type InPageEdit } from '@inpageedit/core'

export default class WordCount {
  static inject = ['quickEditUI']

  constructor(ctx: InPageEdit) {
    ctx.i18n.define('wordCount', {
      en: { count: '{count} characters', enabled: 'Show word count' },
      'zh-hans': { count: '{count} 个字符', enabled: '显示字数' },
    })
    const prefs = ctx.preferences.define('wordCount', {
      schema: z.object({ enabled: z.boolean().default(true) }),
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

插件可以放在自己的仓库里开发，以 npm 包发布；用户在插件商店中按包名安装，或通过官方索引搜索到它。

#### 1. 初始化项目

```bash
mkdir ipe-plugin-edit-any-page && cd ipe-plugin-edit-any-page
npm init -y
npm i -D vite @inpageedit/vite-plugin@canary @inpageedit/core@canary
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
- **展示信息**：商店显示 `name`、`description`、`author`、`repository`、`homepage`，`$ipe` 中不需要重复。
- **`peerDependencies`**：`@inpageedit/core` / `@inpageedit/engine` 与用户正在运行的 IPE 版本比较，其他包名与已安装插件的包名比较。规则见[声明兼容的版本](../plugins/thirdparty/contributing.md#声明兼容的版本)。注意 `^1.0.0` 不匹配 `1.0.0-alpha.0` 这样的预发布版本。
- **被官方索引收录**：包名用 `ipe-plugin-*`（官方插件为 `@inpageedit/plugin-*`），`keywords` 中包含 `ipe-plugin`。索引只收录带 `$ipe` 字段、且有版本与 1.x 兼容的包。

#### 4. 构建与发布

```bash
npx vite build
npm publish
```

`vite build` 以库模式输出 `dist/index.js` 和一个 `dist/style.css`，并检查 `$ipe` 指向的文件确实是本次构建的产物：缺少 `$ipe.entry`、文件名对不上、或者构建出的 CSS 没有列进 `$ipe.styles` 时，构建会失败，并打印应该填写的 `$ipe` 值。

用户安装时记录版本范围 `^<安装的版本>`：同一大版本内的新版本在下次刷新页面时自动生效，跨大版本的更新需要用户在商店中确认。

#### 已知限制 {#known-limitations}

`vite build` 不会把 `@inpageedit/core` 标记为外部依赖。插件在运行时 `import { z, Service } from '@inpageedit/core'`，会把整个 core 打进产物。在插件共享运行时的方案发布之前：

- 入口中对 `@inpageedit/core` 只使用 `import type`；
- 能用函数或对象插件时，不继承 `Service`；
- 需要 `z` 时请留意产物体积，并关注后续版本的说明。

## 插件市场维护者 {#registry-maintainers}

### 检查清单

- [ ] 保持 v1 注册表文件可访问、不再更新：它只服务于因 CDN 缓存暂时停留在 0.19 的用户。不要修改 v1 文件的格式，v1 的 schema 禁止未知字段，加字段会让 0.19 报错。
- [ ] 按本页[插件作者](#plugin-authors)的清单，把仓库中的每个插件改写到 1.0 API，并在各自 `package.json` 中写 `peerDependencies`（`"@inpageedit/core": "^1.0.0-alpha.0"`）。
- [ ] 用生成脚本从 monorepo 产出 v2 索引，发布到一个**新地址**；不要覆盖 v1 地址。
- [ ] 通知你的用户：在 1.0 的插件商店中添加 v2 地址。1.0 不会读取他们设置中残留的 v1 地址，只会提示该市场尚未支持 1.0。
- [ ] （可选）把部分插件改为发布 npm 包，并在索引中用 npm 条目替换对应的自托管条目。

### 迁移步骤

1. **冻结 v1**。0.19 的插件商店读取 v1 地址；1.0 只读 v2。官方 v1 注册表同样已冻结：文件保持可访问，不再更新。
2. **改写插件**。v1 上的插件按 0.19 API 编写，在 1.0 上基本无法运行。先迁移插件，再发布 v2 索引。
3. **生成 v2 索引**。v2 是官方索引和第三方市场共用的格式。条目有两种来源：
   - **自托管文件**：沿用 v1 的 loader，从 monorepo 中构建出的文件加载。生成时从插件目录的 `package.json` 读取 `name` 和 `peerDependencies`。
   - **npm 包**：包名加版本范围，以及生成时快照的 `$ipe`、展示信息和 `peerDependencies`。

   **你可以只维护 monorepo 中的自托管插件，不必把每个插件发成 npm 包。** 官方索引也是这样做的：由官方仓库构建出的自托管条目，与定时扫描 npm 收录的包合并生成；某个插件改发 npm 后，用 npm 条目替换它的自托管条目。
4. **使用新地址**。v2 索引放在与 v1 不同的地址；1.0 迁移用户设置时只会把官方 v1 地址换成官方 v2 地址，第三方市场需要用户手动添加新地址。
5. **精选与安全名单**。每个条目带 `verified`、`insecure`、`deprecated`、`category` 等标记，由维护者通过名单文件管理：
   - **精选**：官方的 `@inpageedit/plugin-*` 自动标记为官方精选；社区插件由人工加入精选名单。
   - **不安全**：被标记的包保留在索引中，商店显示红色警告。插件代码以当前用户账号的权限运行，这个标记用来提醒用户。
   - **忽略**：直接从索引中剔除。
   - **分类**：人工归类。

   名单都通过 PR 维护。

### registry v2 字段参考 {#registry-v2-fields}

见下节（待补充）。
