# InPageEdit NEXT 1.0：拆分 engine 与浏览器层

## 目标

当前的 `@inpageedit/core` 把领域逻辑、MediaWiki 页面环境和 UI 绑在一个 Cordis 上下文里，无法在浏览器以外运行。CLI、未来的多 wiki 管理 GUI（Electron 或原生）和 MCP 服务需要一个环境无关的编排层；浏览器用户则需要现有的安装方式继续有效，同时补上社区长期抱怨的缺口：汉化不全、无法用代码配置偏好、没有正规的 UI 扩展手段（社区普遍在用 MutationObserver）、i18n 会执行翻译文本里的代码。

## 范围

- 包含：
  - 新包 `@inpageedit/engine`；`@inpageedit/core` 改造为浏览器层兼发行版；
  - 偏好、i18n、模板、存储、事件、UI 扩展、preset、代码配置的重新设计；
  - UI 迁移到 Solid 2；
  - 按插件 HMR；
  - 0.19 偏好数据迁移；
  - 发布流程（dist-tag 推导、engine 发布 workflow）；
  - 0.19.x 的 plugin-store `peerDependencies` 检查；
  - 文档、插件开发 skill、llms.txt 重写；
  - 跟随本次需求迭代 `@wiki-saikou/ops`。
- 不含：
  - `@inpageedit/cli` 迁移到 engine（它只作为非浏览器用法的参考）；
  - CLI、GUI、MCP 从 registry 安装插件；
  - 跨设备同步偏好；
  - 官方 editnotice 插件；
  - 站点自定义表单字段类型（`registerFieldType`）。

## 决策

### 分层与包

1. 目标分层有三层。`@wiki-saikou/ops` 提供纯函数的领域操作：title、continue 查询、批量取页、带冲突重试的编辑、段落标题提取。`@inpageedit/engine` 负责任务编排：Cordis 上下文、各功能的流程服务、preferences、i18n、存储抽象、模板引擎。`@inpageedit/core` 是浏览器层：Solid UI、toolbox、modal、各功能的 UI 插件、主题、autoload、preset。
   Why：每个 bot 都要重写一遍的领域逻辑应该下沉到比 ipen 更低的层；ipen 的价值在于有状态的会话、插件生态和用户偏好。
2. engine 禁止出现 `window`、`document`、`mw`、IndexedDB 和 JSX，只允许依赖 `fetch`、`URL`、`AbortController` 等 Web 标准 API。engine 的 `package.json` 里不包含任何 DOM 或 UI 依赖。
   Why：靠依赖关系强制隔离，不靠自觉。
3. 包名 `@inpageedit/core` 以及路径 `dist/index.js`（ESM autoload）、`lib/`（UMD）保持不变，构建时把 engine 打进产物。core 只导出 `.`、`./style.css` 和 `./browser`（浏览器层的插件与 provider，供 Electron 等环境自行组装）；原有的 `./core`、`./InPageEdit`、`./components`、`./models`、`./plugins`、`./services` 子路径全部删除，需要库形态的用户改用 engine。
   Why：文档推荐的安装方式就是未锁版本的 `cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js`，这个地址是对外契约。
   Rejected：同一个包用子路径区分 engine 与浏览器层——Node 用户会被迫安装 Vue、jsx-dom、scss 产物。
4. 一个 engine 实例对应一个主 wiki。跨 wiki 的编排由外层应用（GUI、MCP）负责。辅助端点（目前只有 foreign file repo）的 API client 由宿主注入的 `ApiClientProvider` 创建：浏览器层同源用 `MwApi`、跨域用 `ForeignApi`；Node 侧的默认 provider 共用主 client 的 cookie jar（覆盖同父域的 CentralAuth 场景），需要独立凭据时由宿主提供自己的 provider。
   Why：浏览器只会有一个 wiki；core 只需要表达"给我一个能访问 endpoint X 的 client"，认证方式是宿主的事。
   Rejected：一个根实例下挂多个 wiki 子作用域——每个服务都要区分全局和按 wiki，复杂度过高。
5. 1.0 是 breaking 版本，不为第三方保留兼容层。官方 registry 中的插件同步迁移，并提供 0.19 → 1.0 迁移指南。

### 插件与副作用

6. 插件统一使用 Cordis 原生写法（函数、对象、类），删除 `BasePlugin`。不使用任何装饰器：依赖用类的 `static inject` 或对象插件的 `inject` 字段声明。
   Why：Cordis 是唯一的事实来源；装饰器在 TS 7 + Vite 8 下可能出现怪异行为。
7. 所有会产生副作用的 service 方法（加载 CSS、往 toolbox 加按钮、注册偏好、定义 i18n、挂载 DOM 等）都通过**调用方的** `this.ctx.effect()` 登记回收逻辑，插件不需要自己写 `on('dispose')`。浏览器层提供 `ctx.mount(parent, el | () => JSX)`，等价于 append（或 Solid render）加上自动回收。
   Why：已在 Cordis 3.18.1 上验证过：service 方法内部的 `this.ctx` 是调用方的 ctx，调用方 dispose 时，登记的 effect 会被执行。这也是按插件 HMR 的前提。
8. 每个功能拆成逻辑插件和 UI 插件。逻辑插件在 engine 中提供服务 `xxx`（例如 `quickEdit`：load、submit 等可编排的方法）；UI 插件在 core 中通过 inject 依赖逻辑服务，并提供 `xxxUI`。依赖方向只能是 UI → 逻辑。preview、diff 这类功能在逻辑层是各自独立的服务。
   Rejected：`ctx.quickEdit.ui.showModal()` 这种把 UI 挂在逻辑服务下面的写法——依赖方向会变成双向，UI 卸载时还要回头清理逻辑服务上的属性。

### 事件与 UI 扩展

9. 事件语义以 Cordis 为准，不另外发明。通知用 `emit` 或 `parallel`；拦截用 `serial` 或 `bail`：监听器原地修改 payload，返回非 undefined 的值表示中止，这个值就是中止原因。一个事件能否拦截，由它在 `Events` 接口中的返回值类型表达。排序只能通过 `prepend`。
10. 每个功能流程有一个标准化的 session 对象，从 `before-load` 到 `before-submit` 再到 `submitted`，同一个 session 贯穿流程中的所有事件。用来改 UI 的事件（例如 `quick-edit-ui/opened`）额外提供 `slots`（3 到 5 个带 `data-ipe-slot` 属性的稳定空容器，Solid 永远不会重建它们的内容）和 `root`（根元素，不保证内部结构稳定）。不提供 `addNotice`、`addAction` 这类语义化方法；官方的 preview、diff 按钮同样是往 slots 里挂 DOM。
    Why：我们猜不到用户想要什么，语义化方法会让 core 越来越臃肿；只有 slots 是我们承诺不破坏的契约。
11. editnotice 不内置。站点可以在 gadget 里监听 UI 事件，自行异步渲染后挂载。
    Why：editnotice 需要猜测可能存在哪些系统消息并逐个 parse，很慢，这也是 NEXT 当初去掉它的原因。

### 配置与表单

12. 配置构型使用 Schemastery，由 engine 重新导出 `Schema`，插件不要各自打包一份。插件在 apply 中调用 `ctx.preferences.define(namespace, { schema, form })` 声明配置，返回带类型的句柄（`get`、`set`、`watch`、`field`）。按插件划分命名空间，声明挂在调用方身上。删除 `@RegisterPreferences`。
    Why：`ctx.Schema` 在运行时把整个库交给插件，库无法 tree-shake，整库体积就是代价。Schemastery 压缩后 13 KB（gzip 4.4 KB，依赖的 cosmokit 已随 Cordis 打包），覆盖偏好和插件商店索引需要的全部构型，与 Cordis 同属一个生态。
    Rejected：zod 4——同样的用法压缩后 145 KB（gzip 38 KB），占首屏主包近四成；精简导出列表后仍有 103 KB。
13. 表单是纯数据：每个 field 只描述展示方式（`key`、`type`、`label`、`help`、`when`、`optionLabels`），选项、取值范围、默认值都从 schema 读取。内置字段类型有 text、textarea、number、boolean、select、multiselect、list、keyshortcut、secret。没有声明 form 的配置项属于隐藏配置。表单表达不了的内容，由浏览器层的 `ctx.preferencesUI.customPanel(ns, (container, prefs) => dispose)` 渲染在标准表单下方。模板类字段提供实时预览，并由表单根据该字段声明的变量清单（`variables`）标出未知变量，有未知变量时不能保存。
    Why：纯数据表单可以被 CLI、MCP、GUI 各自渲染，没有构建工具的作者写起来也最简单。参考了 only-chat 的 `PluginConfigField` 加 `settingsPanel` 的设计。
    Rejected：根据 schema 自动生成表单——这正是 schemastery-form 难用的原因。
    表单的位置由 `form.category` 决定，category 可以不写。插件商店装的插件，它的全部设置都能从商店列表里该插件的齿轮按钮打开；写了 category 的表单（以及它用 `defineCategory` 新增的选项卡）同时出现在对应选项卡里，旁边用拼图图标标出来自哪个插件；没写 category 的只出现在齿轮里。其他来源（官方插件、`__IPE_MODULES__`、自己注册的 autoload 脚本）没写 category 时归入「通用」。来源按注册时调用方的作用域链判定：链上有插件商店为某个插件创建的 fork，就属于该插件。
    Why：用户记得的是自己装了哪个插件，不是它把设置塞进了哪个选项卡；第三方插件也不该悄悄混进官方设置。autoload 脚本自己注册、不在商店的作用域里，无法判定来源。
14. 偏好有四层，优先级从低到高：schema 默认值 < `setDefaults`（站点）< 用户在面板里保存的值 < `lock`（用户代码）。被 `lock` 的字段在面板中按字段禁用，并标注锁定来源的模块。保存时，与"有效默认值"深比较相等的值不持久化，这样配置会跟随新版本或站点修改后的默认值。
    Why：如果代码配置只作为默认值，用户在面板里改过一次之后，再修改 common.js 就永远不会生效。v2 一检测到代码配置就锁住整个表单，体验很差。
15. 不新增全局变量，代码配置唯一的入口是 `window.__IPE_MODULES__`。每个 module 都交给 `ipe.plugin()` 加载（支持函数、对象、类三种形式），因此可以追踪、可以卸载。入口通过 `Object.defineProperty` 改成 setter，同时兼容 push 和直接赋值，并尽早安装。engine 的核心服务（`api`、`preferences`、`i18n`、`storage`、`preset`、`logger`）标记为 builtin，不需要 inject；功能服务必须通过 inject 声明。
    Why：修复现有实现的问题：module 不经过 `ipe.plugin` 加载、对象和类形式被静默忽略、module 运行时核心插件可能还没注册（竞态）、启动后对全局变量赋值会覆盖掉 push 对象。`window.InPageEdit` 属于 IPE v2，不能使用。
16. `mw.hook('InPageEdit.ready')` 保留以兼容现有用法，改为在 module 安装完成后触发，只存在于浏览器层的 autoload 中。
17. preset 是纯数据清单，包含插件列表和默认配置覆盖，官方提供 `standard`、`minimal` 等。选择优先级：module 中调用的 `ctx.preset.use()` > 用户面板 > 站点 `setDefaults` > 内置默认值 `standard`。preset 在运行时切换时依靠 Cordis 的可逆性热切换。plugin-store 安装的插件叠加在 preset 之上。

### 页面上下文

18. 浏览器层的 autoload 在 `RLQ` 回调中启动，读取 `mw.config.get()` 的浅拷贝作为 `pageContext`，其中缺少 `wgServer` 就中止启动并报错。除了 `mw.config`、第 16 条的 hook 和 `wikipage.content` hook 之外，不接触 `mw`，也不 `using` 任何模块：预览渲染完成后触发 `wikipage.content`，让站点 gadget 初始化折叠框、标签页等；页内链接监听它，以便处理 MediaWiki 自行替换的内容。两者都经由 RLQ 等待 `mw`，没有 `mw` 时什么都不做。当前页面、当前用户身份和地址（`wgServer`、`wgScriptPath`、`wgArticlePath`）以 `pageContext` 为准；命名空间、fileRepos、权限等以 API 加缓存为准。API 端点由 `pageContext` 推算。engine 只接收纯数据形式的 bootstrap，不知道数据来自哪里。
    Why：`link[rel=canonical]` 在中央用户页等场景下会指向别的 wiki，导致误判当前页面。`window.RLCONF` 只有页面级变量（`wgPageName`、`wgUserName`……）；`wgServer`、`wgScriptPath`、`wgArticlePath`、`wgUserLanguage`、`wgContentLanguage` 由 startup 模块写入 `mw.config`，只能从那里读。startup 写完 `mw.config` 就同步执行 RLQ 回调，不等 jQuery 等其他模块：从 common.js 或小工具加载时 startup 早已运行，回调立即执行；油猴等更早注入时等到 startup 运行。非 MediaWiki 页面没有 RLQ 处理者，IPE 不启动。
    Rejected：多级兜底（`window.RLCONF`、等待 DOMContentLoaded、`link[rel=EditURI]`、URL 解析）——来源拼凑且更脆弱。
    Why（`wikipage.content`）：它是 MediaWiki 页面内容增强的公共约定，不接入就会让预览里的折叠框失效、Ajax 替换的内容缺少页内链接，这是 0.19 已有的体验。
19. 启动时用 `pageContext` 中的 `wgUserId`、`wgUserName` 校验缓存的 userinfo，不一致就让所有与用户相关的缓存失效。userinfo 采用 stale-while-revalidate，发现身份变化时发出 `wiki/user-changed` 事件。engine 的 `wiki` 服务自己查询 siteinfo/userinfo 并持久化缓存；删除 `mwConfig` 访问器。
    Why：修复同一浏览器中切换账号后用户判定错误的 bug。

### 存储

20. 统一使用异步接口 `ctx.storage.createDatabase(name, { ttl?, version? })`，存储实现由宿主注入 driver：浏览器层用 IndexedDB（不可用时退回 localStorage），CLI、MCP 用文件，测试用 memory。库名自动加上 wiki 标识进行隔离，`storageNamespace` 作为最外层前缀。删除同步的 `simpleKV`。
21. 浏览器层的 driver 使用仓库内的 `idb-plus`（IndexedDB 不可用时退回 localStorage）。
    Why: idb-plus 已在线上验证，按需建 store、断线重连、分批游标都已具备，体积小；换 localspace 只增加一个外部依赖，没有实际收益。

### i18n 与模板

22. 词条和插件放在一起：每个插件的 `locales/en.json` 是唯一的英文源，构建时静态打包；其他语言按需拆成独立 chunk。不再联网拉取 i18n index，plugin-registry 中的 i18n 目录退役。翻译平台暂不决定，只保证英文源 JSON 在仓库里、格式固定。
    Why：当前的英文源放在另一个仓库、靠手工维护，代码里有 185 处以上 `$\`...\`` 调用，两边没有同步工具，这就是汉化不全的根因。
23. 使用显式 key，只用点号分隔：`ctx.i18n.define('quickEdit', { en, 'zh-hans': () => import(...) })`；`ctx.$('.title')` 是相对引用，解析到调用方的命名空间；`ctx.$('std.cancel')` 是绝对引用，第一段就是命名空间。既不以点开头、又无法解析的写法，以及调用方缺少命名空间的相对引用，都直接抛错。`std` 是 engine 保留的命名空间，只收录脱离上下文也不会有歧义的通用词。
24. 采用 Koishi 的 `$<locale>` 覆盖层：查找时沿 fallback 链，每个语言先查 `$<locale>`，再查 `<locale>`。非覆盖层中重复定义同一个 key 时打印警告。词条定义挂在调用方身上。
25. i18n 消息和用户可配置的模板共用一个模板引擎，任何情况下都不执行代码。语法：`{x}`、`{a.b}` 点路径取值，`{#x}…{/x}` 条件输出，`{^x}…{/x}` 反向条件，`\{` 是唯一的转义方式（`{{stub}}` 需要写成 `\{\{stub}}`）。未定义的变量渲染为空；渲染结果去掉首尾空白。复数通过 `_one`、`_other` 等 key 后缀交给 `Intl.PluralRules` 处理。全局参数 `user.name`、`site.name` 自动注入。
    Why：旧实现在 `interpolate.ts` 中用 `new Function` 加 `eval` 执行 `{{ expr }}`，翻译来源于外部译者，等于允许任意代码执行，也无法在严格 CSP 环境（Electron、浏览器扩展 MV3）中运行。
    Rejected：MediaWiki 的 `$1` 加 `{{PLURAL}}`（NEXT 跑在 Node 里，没有 `mw.message`，需要自己写解析器或引入 banana-i18n）；ICU MessageFormat（语法啰嗦，运行库大）；`${}`（JS 模板字符串会先于引擎插值）；`{((}` 之类的魔术值。

### quick-edit 摘要

26. 模板变量就是 session：`page.{title,isNew}`、`section.{heading,number,autocomment}`、`revision.{id,isOld,permalink}`，再加上全局参数。布尔字段的命名让特殊情况对应真值（用 `isOld`，不用 `isLatest`），这样不存在的字段在条件判断中自然为假。段落标题提取（`rvsection` 取得段落源码后，用正则读第一行）和 autocomment 的生成写成 engine 内的纯函数。
27. 摘要拆成两个配置项：`summary` 默认为 `{section.autocomment} [IPE-NEXT] Quick edit`，`summaryOldRevision` 默认为 `{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})`。不兼容 v2 的 `$section` 写法。
    Why：默认值里不出现条件语法，用户看着不头疼。

### UI

28. 对外的 UI 扩展 API 与框架无关，只接收和返回 DOM 元素或挂载回调。内部 UI 统一使用 Solid 2 和官方的 `@solidjs/vite-plugin`，Vue 和 jsx-dom 全部迁移掉，不保留共存期。`@inpageedit/modal` 保留，不重写。
    Why：Solid 的 JSX 结果就是真实 DOM，和现有 jsx-dom 的心智模型一致（现有代码有 94 处把 JSX 结果当作 DOM 使用）；`createRoot` 加 dispose 可以直接挂到 `ctx.effect` 上；外部插件插入的 DOM 不会被 diff 覆盖。
    Rejected：Preact/React（JSX 结果是 VNode，diff 会覆盖外部插入的节点）；Lit（`customElements.define` 是全局的、不可撤销，和可逆性及 HMR 冲突；Shadow DOM 会挡住站点的 CSS 定制）；Vue（迁移量大）。

### 开发与发布

29. dev server 仍然在 core 中运行 `pnpm dev`（端口 1005），loader 机制不变，engine 通过 workspace alias 直接引用源码。一个项目内的 Vite 插件会给每个插件入口注入 HMR 边界：模块更新时 dispose 旧的 fork，再用原来的配置重新 `ipe.plugin()`。插件代码里不需要写任何 HMR 相关的内容。
30. 版本号是标准 semver，预发布版写作 `a.b.c-{alpha,beta,rc}.n`。所有预发布版发布到 `canary` dist-tag（即 next 通道），正式版发布到 latest；1.0 从 `1.0.0-alpha.0` 开始，官方插件全部迁移完、第三方给出反馈后才发布正式版。发布 workflow 由 tag 触发时，按版本号是否带预发布标识选择 dist-tag，并把预发布版的 GitHub Release 标记为 prerelease。engine 有自己的发布 workflow，tag 前缀为 `engine/`。
    Why：CDN 地址没有锁版本，现在的 workflow 由 tag 触发时会写死 latest，直接发布 1.0 会让所有用户立即升级，第三方插件同时坏掉。
31. 本轮重构 engine 不依赖 `@wiki-saikou/ops`：WikiTitle、WikiPage 模型（含乐观锁）以及段落标题、autocomment 等领域逻辑先以纯函数或模型形式留在 engine 内，接口与 ops 的方向保持一致。engine 稳定后再把它们抽到 ops，ops 发 `next` 版本，定版时先发 ops 再发 ipen。
    Why：ops 的设计还没有经过实战检验，要从 ipen 的需求中不断迭代；而且 link 安装在 worktree 与主仓库中路径不同、CI 需要额外 checkout，徒增本地闭环的成本。
32. plugin-registry 复用插件 `package.json` 中的 `peerDependencies` 声明对 `@inpageedit/core`、`@inpageedit/engine` 以及其他插件包的版本约束。plugin-store 在安装时和加载时检查，不满足的插件不加载并显示原因，不自动寻找兼容版本，也不自动安装被依赖的插件。这个检查先在 0.19.x 中以 minor 版本发布。
    Why：registry 中每个插件只保留一个版本，只能做到"检查后拒绝"；必须让 0.19 的用户在 1.0 转正之前就能拦下不兼容的插件。
33. plugin-store 整体属于浏览器层。Node 侧使用插件的方式是 `npm i` 后 import，再调用 `ipe.plugin()`；插件入口在顶层不能 import 浏览器专属的东西。

### 杂项

34. 首次启动 1.0 时，浏览器层把旧库 `preferences:${userId}` 一次性迁移到新的按命名空间存储：按 key 的第一段拆分命名空间，少数改名的字段通过映射表处理，每个值都经过新的 schema 校验，迁移完成后删除旧库。删除现有的 `_migrateFromLegacyMasterDB`。迁移代码保留到 1.x 的最后一个版本。
35. `@inpageedit/logger` 必须支持按上下文配置日志级别（例如只为 quickEdit 开启 debug），现有实现满足不了就重写。`schemastery-form` 留在仓库中，在 npm 上标记为 deprecated。移除 `schemastery`、`vue`、`pug`、`jsx-dom`、`unplugin-auto-import`。
36. 单测只覆盖逻辑层：模板引擎（以默认摘要模板作为锚点用例）、i18n 解析与覆盖层、偏好分层与锁定以及"等于默认值不持久化"、0.19 数据迁移、`peerDependencies` 检查、页面上下文推导与身份校验。CI 中的 Node smoke test 用 mock 的 API client 走一遍 quick-edit 的完整流程，不连接真实 wiki。
37. 文档、skill 和 llms.txt 等公共 API 在 canary 阶段稳定下来以后再写；canary 阶段先提供迁移指南。开发文档要删除"插件手动 `on('dispose')` 回收资源"的错误教学。插件开发 skill 放在仓库的 `skills/` 目录，覆盖正式插件和 `__IPE_MODULES__` 快速扩展两条路径以及常见的反模式。llms.txt 由 VitePress 在构建时生成。仓库中的 `CLAUDE.md` 同步重写。

## 实施顺序

1. 分支 `fix/release-dist-tag`：修改发布 workflow，推导 dist-tag 和 prerelease 标记。必须在第一次打预发布 tag 之前合并。
2. 分支 `feat/plugin-peer-deps`：给 0.19.x 的 plugin-store 增加 `peerDependencies` 检查并发布 minor 版本；同步修改 plugin-registry 的构建脚本。
3. 主线 `refactor/engine-split`：
   - engine 骨架：Context、builtin 服务、存储 driver、preferences、i18n、模板引擎；
   - 打通 Node smoke test；
   - 以 quick-edit 及其 preview、diff 为样板拆分逻辑和 UI，然后迁移其余功能；
   - core 浏览器层：autoload、页面上下文、preset、`__IPE_MODULES__`、toolbox、设置面板；
   - HMR；
   - 0.19 偏好数据迁移；
   - 发布 canary；
   - 文档和 skill。

## 验收

- 在纯 Node 环境（不带 jsdom）中 import engine，smoke test 能走完 quick-edit 的加载、`before-submit` 拦截、提交和冲突处理；engine 的依赖树中没有 DOM 或 UI 相关的包。
- 用户通过原有的 `@inpageedit/core/dist/index.js` 地址加载 canary 版本，toolbox 和各功能都能正常使用；`mw.config` 缺少 `wgServer` 时，控制台报错并中止启动。
- 在中央用户页等 canonical 指向其他 wiki 的页面上，当前页面识别正确；在同一浏览器中切换账号后，用户身份识别正确。
- 在 common.js 中 `__IPE_MODULES__.push(ctx => ctx.preferences.lock('quickEdit', { summary: 'x' }))` 之后，设置面板里只有这一个字段被禁用并显示来源，其余字段照常可编辑；在 IPE 启动前和启动后 push 都能生效；对象形式的 module 加上 `inject: ['quickEditUI']` 能正常运行。
- 编辑段落的最新版本时，默认摘要为 `/* 标题 */ [IPE-NEXT] Quick edit`；编辑历史版本时，默认摘要带有 `(From [[Special:Permalink/…|#…]])`；新建页面时，摘要里不会出现空的 permalink。
- 翻译文本中写 `{{ alert(1) }}` 不会执行任何代码；中文界面没有未翻译的硬编码英文。
- 在 dev 环境下修改 quick-preview 的源码，只有 quick-preview 被重载，已经打开的 quick-edit 弹窗不受影响。
- 插件卸载后，它加载的 CSS、注册的按钮、偏好表单、i18n 词条和挂载的 DOM 全部消失，插件本身没有写任何 dispose 代码。
- 打 tag `core/1.0.0-alpha.1` 后，npm 上的 latest 仍然是 0.19.x，canary 指向新版本。
- 0.19 用户升级后，之前的设置保留。
- 发布 1.0 正式版前，由一个不带本次开发上下文的独立 agent 通读 engine、core 和 vite-plugin，检查代码能否精简、逻辑是否直白，提出的问题处理完再发版。

## 待定问题

- 1.0 支持的最低 MediaWiki 版本（取决于 `RLQ` 函数回调的引入版本）：确认后写进文档。
- Solid 2 相对 1.x 的变更细节：动手前先读官方迁移文档。
- 插件商店底部是否列出内置插件（各带齿轮）：与插件详情页一起考虑。
