# 第三方插件开发与 npm 分发

## 目标

第三方作者只能在官方 plugin-registry 仓库里开发插件：无法单独开发、调试一个插件，也没有不依赖 registry 的分发方式。1.0 让作者在自己的仓库里开发单个插件（带 HMR，可直接在真实 wiki 上调试），以 npm 包发布，用户在插件商店里从 npm 直接安装。已有的 registry（包括中文维基社区维护的第三方市场）继续可用。同时为 1.0 提供一份迁移指南。

## 范围

- 包含：`@inpageedit/vite-plugin`；正式版内置 HMR 运行时；registry v2 格式；插件商店读取 v2 索引、按包名从 npm 安装、版本跟随、依赖检查；1.0 迁移指南。
- 不包含：插件共享 Solid 运行时（不提供，见决定 21）；`@inpageedit/vite-plugin` 把对 core 的值导入改写为运行时取值（另立 spec）；UI 重新设计（另立 spec）；plugin-registry 仓库的重构，包括定时生成官方索引的任务和精选名单（在 vite-plugin 完成后单独进行，格式由本 spec 定义）。

## 决定

1. 新建 `@inpageedit/vite-plugin`（`packages/vite-plugin`），负责单个插件的开发和构建。core 自己的 dev 也改用它。
   Why：core 不必依赖 Vite；后续的共享运行时预设也放进这个包，第三方只装一个 devDependency。
2. dev：给 `entries`（默认 `src/index.{ts,tsx,js}`）注入 HMR 边界，入口需 `export default` 一个 Cordis 插件；dev server 启动时打印一行可粘贴到 common.js 或控制台的加载代码：`import('<dev server>/<entry>').then((m) => __IPE_MODULES__.push(m.default))`。
   Why：浏览器把 localhost 视为安全来源，https 的 wiki 也能加载；不新增加载机制。
3. build：以库模式输出 ESM 入口和一个 CSS 文件，并检查 `package.json#$ipe` 指向的文件确实是构建产物，不一致时构建失败。
4. 正式版始终安装 HMR 运行时 `__IPE_HMR__`。
   Why：作者在真实 wiki 上用正式版 IPE 调试；运行时只有几百字节，它能做的事页面脚本本来就能通过 `ipe.plugin` 做到。
5. npm 插件以 `package.json#$ipe` 声明，格式：`{ "entry": "dist/index.js", "styles": ["dist/style.css"] }`。`entry` 是 ESM，默认导出 Cordis 插件；展示信息取 package.json 的 `name`、`description`、`author`、`repository`、`homepage`；依赖取 `peerDependencies`，规则与 registry 插件相同（`@inpageedit/core` / `@inpageedit/engine` 对照宿主版本，其他名字对照已安装插件的包名）。
6. 发现走索引：plugin-registry 仓库的定时任务扫描 npm，生成 registry v2 索引，商店读取官方索引，搜索在索引内进行；客户端不实时搜索 npm。
   Why：搜索只在服务端做一次，精选和安全名单有处可放，不受 npm 限流影响。Koishi 的插件市场也是这样做的。
7. 索引任务的收录规则：用 npm 搜索 API 按关键词 `ipe-plugin` 搜索，并匹配包名 `ipe-plugin-*`、`@inpageedit/plugin-*`；读取候选包的 package.json，只收录带 `$ipe` 字段、且有版本与 1.x 兼容（看 `peerDependencies`）的包，已 deprecated 的版本跳过。任务每小时运行一次，包没有变化时不重新生成。
   Why：npm 搜索不能按自定义字段过滤；只看包名会误判，例如 `ipe-plugin-zhwiki` 是一个市场而不是插件。
8. 精选与安全名单：`@inpageedit/plugin-*` 自动标记为官方精选；`verified.txt` 人工加入社区精选；`insecure.txt` 标记不安全的包（保留在索引中，商店显示红色警告）；`ignored.txt` 直接剔除；`categories/*.txt` 人工归类。名单都通过 PR 维护。
9. 从界面安装前只展示元信息（名称、版本、描述、作者、仓库、依赖及兼容性检查结果）和安全警告，不执行任何代码；用户确认后才安装。`inspectNpm` 供代码调用方在安装前查看同样的信息。同一个 npm 包只能装一份：已经从某个来源（索引或直接按包名）装过时，拒绝从另一个来源再装。
10. 版本跟随同一大版本：安装时记录范围 `^<安装版本>`（npm 的插入号语义，0.x 时锁定次版本），每次启动解析到范围内最新的版本，通过依赖检查后加载；有跨大版本的更新时在商店里提示，由用户确认升级。解析结果缓存，带有效期。
11. 版本解析使用 npm registry 的 packument（abbreviated metadata），文件经 CDN 读取。两者都可配置：`pluginStore.npmRegistry` 默认 `https://registry.npmjs.org`，`pluginStore.npmCdn` 默认 jsDelivr，可改成 npmmirror 等镜像。
   Why：两个端点都已确认支持跨域；中国大陆用户需要镜像。
12. registry v2：官方索引和第三方市场共用的格式。条目分两种来源：npm 包（包名、生成索引时的最新版本，以及该版本的 `$ipe`、展示信息和 `peerDependencies` 快照；从索引安装时同样记录 `^<版本>` 并按决定 10 跟随），或自托管文件（沿用 v1 的 loader，`package_name` 和 `peer_dependencies` 从插件目录的 package.json 生成）。每个条目还带 `verified`、`insecure`、`deprecated`、`category`，以及 npm 来源的月下载量。顶层带 `manifest_version: 2` 和生成时间。v2 使用新的地址。顶层 `homepage` 必须和索引文件同 origin：不同 origin 时商店显示警告，也不把插件的市场标签链接到它。
   Why: 市场可以声明任意主页，fork 了官方市场却忘记改 `homepage` 时会冒充 ipe.wiki。官方索引的主页因此也放在索引自己的域名下。
    Why：第三方市场（如中文维基社区的市场）可以用同一个生成脚本产出索引；v1 的 schema 禁止未知字段，直接扩展 v1 会让老版本 IPE 报错。
13. 1.0 商店只读 v2，不加载 v1 市场的插件（它们是为 0.19 的 API 写的，在 1.0 上会出错）。迁移设置时，官方 v1 地址换成官方身份（决定 18）；第三方 v1 地址移到"过期市场"列表，商店标明"该市场只支持 0.19，需要维护者升级到 1.0"并链接到用户迁移指南中解释过期市场的一节（该节再指向开发者指南的市场维护者一节），从它们装的插件保留在已安装列表中。每次打开商店时重查过期地址：原地址或同目录的 `registry.v2.json` 返回 v2 时，自动把它移回正常市场列表，已装插件改记到新地址下。官方 v1 registry 冻结：文件保持可访问，不再更新。
   Why：v1 插件按 0.19 API 编写，在 1.0 上基本无法运行。强迫用户手动重新添加市场、重装插件，多数人不知道怎么做；自动恢复让升级只需要维护者行动。官方 v1 文件保留给仍在 0.19 上的用户。1.0 先发 canary，0.19 用户不受影响，正式版前通知已知的第三方市场。
14. 市场仓库可以只维护 monorepo 里的自托管插件，不必把每个插件发成 npm 包。官方索引由官方仓库构建出的自托管条目与定时扫描 npm 收录的包合并生成；某个插件改发 npm 后，用 npm 条目替换它的自托管条目。
    Why：维护者没有精力维护大量 npm 包；第三方市场同样可以只维护自己的 monorepo。
15. 迁移指南分两份，1.0 的更新日志链接到两者，都收进构建生成的 llms.txt。用户指南放 `guide/migration-1.0.md`：变化概览、设置自动迁移、"过期市场"提示的含义和处理、新界面。开发者指南放 `development/migration-1.0.md`，按读者分节：插件作者、市场维护者（v1 → v2 与插件移植）、站点管理员（common.js、小工具）。开发者指南以 AI 能逐条执行为主要目标：每节先给检查清单，再给新旧 API 对照表，最后给完整的改写示例；人类照着清单也能完成。
   Why：普通用户只需要知道升级后会看到什么、要不要做什么；写代码的人需要完整的对照表，混在一起两边都难读。

16. 商店界面首屏只有插件列表。插件源设置（第三方市场的添加和移除、官方索引镜像、npm registry 与 CDN 镜像）收在默认折叠的"高级"区域，并提示插件代码以当前账号的权限运行，只添加信任的来源。添加的第三方市场和官方索引一样可以浏览和安装。界面没有按包名安装 npm 包的入口，`installNpm`、`inspectNpm` 只供代码调用。
   Why：插件代码以当前账号的权限运行。把来源设置放进折叠并加提示，普通用户不会误入；按包名直装最难判断可信度，只留给会写代码的用户。

17. `ctx.pluginStore.loadPackage(url)` 读取任意地址的 package.json，带有效的 `$ipe` 时把它作为插件载入，返回 `Promise<ForkScope>`。`entry` 和 `styles` 相对 package.json 的地址解析；载入前照常检查 `peerDependencies`，不满足时以 `PluginPeerError` 拒绝；同一个包已由商店安装时拒绝。不写入偏好，商店也不列出它，生命周期由调用方通过返回的 fork 管理。
   Why：用户在个人 JS 里手写这行代码，证明自己有能力判断并为此负责；每次加载页面都由自己的代码载入，不需要商店替它记状态。只收 URL，一条规则覆盖 npm（写 CDN 地址）和自托管。

18. 官方索引的身份是固定的 `https://registry.ipe.wiki/registry.v2.json`，实际请求地址取偏好 `pluginStore.registryMirror`（默认同上）。官方索引里自托管插件的文件也从镜像地址解析。不允许访问 ipe.wiki 的站点（如 Miraheze）用 `ctx.preferences.setDefaults('pluginStore', { registryMirror: 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json' })` 切换。迁移 0.19 偏好时，ipe.wiki 和 jsDelivr 上的官方 v1 地址都换成官方身份并去重，装在它们下面的插件也记到官方身份下。
   Why：已安装插件以"市场地址 + id"记录，换地址会让已装插件变成另一来源；镜像只换取文件的地方，已装插件和用户自己保存的市场列表都不受影响。思路同 npm CDN 镜像。

19. 偏好导入（pref-sync）不新增插件来源：忽略 `pluginStore.registries`、`registryMirror`、`npmRegistry`、`npmCdn`；`pluginStore.plugins` 只导入来自本机已添加市场的条目，本机其他来源（npm 直装等）的条目保留。被忽略的条目列在导入结果的跳过项中。
   Why：导入的 JSON 可能来自别人分享的地址，不能借此悄悄加入来源或换掉 CDN。

20. 站点定制 IPE 的正式途径是 `__IPE_MODULES__` 里的模块：用 `ctx.preferences.setDefaults` 改默认值，用事件和 `slots` 改界面。不写用户已保存的偏好，不直接读写 IPE 的存储，不用 MutationObserver 等待 IPE 的 DOM。迁移指南的站点管理员一节以一个真实的 0.19 站点小工具为反例给出改写。常见需求缺少对应能力时补偏好或事件，首批：`quickUpload.defaultDescription`（上传描述的默认文本）。
   Why：写用户偏好会把站点的选择变成用户的选择，用户无从得知也改不回默认；读写存储和 DOM 依赖内部结构，随版本失效。

21. 插件通过 `ctx.z` 取得 IPE 自带的 zod，用它声明偏好，不自己打包 zod。暂不向插件提供 UI 运行时（`ctx.h`、共享 Solid）：插件用 DOM API 或自带框架，挂载用 `ctx.mount`。
    Why：运行时加载的插件各自打包 zod 会多出约 85 KB，从 core 导入 `z` 会把整个 core 打进插件；`ctx.z` 几行代码就解决。共享 Solid 会把公开 API 和 Solid 的版本绑定，承诺成本高。

## 验收

- 在一个独立目录新建插件项目（只依赖 `@inpageedit/vite-plugin` 和 `@inpageedit/core` 的类型），`vite` 启动后打印加载代码；粘贴到 1005 端口的 IPE 页面后插件生效；修改插件源码后只有这个插件被重载。
- 该项目 `vite build` 产出的包发布到本地模拟的 npm 源后：写进一份本地 v2 索引即能在商店中被搜索到；不在索引中时能用 `ctx.pluginStore.installNpm` 按包名安装，或用 `loadPackage` 按 package.json 地址载入并通过返回的 fork 卸载；安装确认前没有执行插件代码；`$ipe` 缺失或依赖不兼容时拒绝安装并说明原因。
- 发布同一大版本的新版本后，刷新页面即加载新版本；发布新的大版本时，商店提示升级而不自动加载。
- v2 索引里的 npm 条目和自托管条目都能安装和加载；`insecure` 条目显示警告。
- 0.19 用户偏好中的官方 v1 地址在迁移后变为官方 v2 地址；第三方 v1 地址不再被请求，商店显示提示。
- 按迁移指南把一个 0.19 插件交给 AI 改写，产物能在 1.0 上加载运行。
