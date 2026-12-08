# 第三方插件开发与 npm 分发

## 目标

第三方作者只能在官方 plugin-registry 仓库里开发插件：无法单独开发、调试一个插件，也没有不依赖 registry 的分发方式。1.0 让作者在自己的仓库里开发单个插件（带 HMR，可直接在真实 wiki 上调试），以 npm 包发布，用户在插件商店里从 npm 直接安装。已有的 registry（包括中文维基社区维护的第三方市场）继续可用。同时为 1.0 提供一份迁移指南。

## 范围

- 包含：`@inpageedit/vite-plugin`；正式版内置 HMR 运行时；registry v2 格式；插件商店读取 v2 索引、按包名从 npm 安装、版本跟随、依赖检查；1.0 迁移指南。
- 不包含：插件共享 Solid/zod 运行时（另立 spec）；UI 重新设计（另立 spec）；plugin-registry 仓库的重构，包括定时生成官方索引的任务和精选名单（在 vite-plugin 完成后单独进行，格式由本 spec 定义）。

## 决定

1. 新建 `@inpageedit/vite-plugin`（`packages/vite-plugin`），负责单个插件的开发和构建。core 自己的 dev 也改用它。
   Why：core 不必依赖 Vite；后续的共享运行时预设也放进这个包，第三方只装一个 devDependency。
2. dev：给 `entries`（默认 `src/index.{ts,tsx,js}`）注入 HMR 边界，入口需 `export default` 一个 Cordis 插件；dev server 启动时打印一行可粘贴到 common.js 或控制台的加载代码：`import('<dev server>/<entry>').then((m) => __IPE_MODULES__.push(m.default))`。
   Why：浏览器把 localhost 视为安全来源，https 的 wiki 也能加载；不新增加载机制。
3. build：以库模式输出 ESM 入口和一个 CSS 文件，并检查 `package.json#$ipe` 指向的文件确实是构建产物，不一致时构建失败。
4. 正式版始终安装 HMR 运行时 `__IPE_HMR__`。
   Why：作者在真实 wiki 上用正式版 IPE 调试；运行时只有几百字节，它能做的事页面脚本本来就能通过 `ipe.plugin` 做到。
5. npm 插件以 `package.json#$ipe` 声明，格式：`{ "entry": "dist/index.js", "styles": ["dist/style.css"] }`。`entry` 是 ESM，默认导出 Cordis 插件；展示信息取 package.json 的 `name`、`description`、`author`、`repository`、`homepage`；依赖取 `peerDependencies`，规则与 registry 插件相同（`@inpageedit/core` / `@inpageedit/engine` 对照宿主版本，其他名字对照已安装插件的包名）。
6. 发现走索引：plugin-registry 仓库的定时任务扫描 npm，生成 registry v2 索引，商店默认读取官方索引，搜索在索引内进行；客户端不实时搜索 npm。用户也可以输入包名（可带版本范围），直接从 npm 安装索引之外的插件。
   Why：搜索只在服务端做一次，精选和安全名单有处可放，不受 npm 限流影响。Koishi 的插件市场也是这样做的。
7. 索引任务的收录规则：用 npm 搜索 API 按关键词 `ipe-plugin` 搜索，并匹配包名 `ipe-plugin-*`、`@inpageedit/plugin-*`；读取候选包的 package.json，只收录带 `$ipe` 字段、且有版本与 1.x 兼容（看 `peerDependencies`）的包，已 deprecated 的版本跳过。任务每小时运行一次，包没有变化时不重新生成。
   Why：npm 搜索不能按自定义字段过滤；只看包名会误判，例如 `ipe-plugin-zhwiki` 是一个市场而不是插件。
8. 精选与安全名单：`@inpageedit/plugin-*` 自动标记为官方精选；`verified.txt` 人工加入社区精选；`insecure.txt` 标记不安全的包（保留在索引中，商店显示红色警告）；`ignored.txt` 直接剔除；`categories/*.txt` 人工归类。名单都通过 PR 维护。
9. 安装前只展示元信息（名称、版本、描述、作者、仓库、入口、依赖及兼容性检查结果）和安全警告（插件代码以当前账号的权限运行），不执行任何代码；用户确认后才安装。同一个 npm 包只能装一份：已经从某个来源（索引或直接按包名）装过时，拒绝从另一个来源再装。
10. 版本跟随同一大版本：安装时记录范围 `^<安装版本>`（npm 的插入号语义，0.x 时锁定次版本），每次启动解析到范围内最新的版本，通过依赖检查后加载；有跨大版本的更新时在商店里提示，由用户确认升级。解析结果缓存，带有效期。
11. 版本解析使用 npm registry 的 packument（abbreviated metadata），文件经 CDN 读取。两者都可配置：`pluginStore.npmRegistry` 默认 `https://registry.npmjs.org`，`pluginStore.npmCdn` 默认 jsDelivr，可改成 npmmirror 等镜像。
   Why：两个端点都已确认支持跨域；中国大陆用户需要镜像。
12. registry v2：官方索引和第三方市场共用的格式。条目分两种来源：npm 包（包名、生成索引时的最新版本，以及该版本的 `$ipe`、展示信息和 `peerDependencies` 快照；从索引安装时同样记录 `^<版本>` 并按决定 10 跟随），或自托管文件（沿用 v1 的 loader，`package_name` 和 `peer_dependencies` 从插件目录的 package.json 生成）。每个条目还带 `verified`、`insecure`、`deprecated`、`category`，以及 npm 来源的月下载量。顶层带 `manifest_version: 2` 和生成时间。v2 使用新的地址。顶层 `homepage` 必须和索引文件同 origin：不同 origin 时商店显示警告，也不把插件的市场标签链接到它。
   Why: 市场可以声明任意主页，fork 了官方市场却忘记改 `homepage` 时会冒充 ipe.wiki。官方索引的主页因此也放在索引自己的域名下。
    Why：第三方市场（如中文维基社区的市场）可以用同一个生成脚本产出索引；v1 的 schema 禁止未知字段，直接扩展 v1 会让老版本 IPE 报错。
13. 1.0 商店只读 v2。迁移设置时，官方 v1 地址换成官方 v2 地址；其他 v1 地址保留在偏好中但不再请求，商店里提示该市场尚未支持 1.0。官方 v1 registry 冻结：文件保持可访问，不再更新。
    Why：v1 上的插件按 0.19 API 编写，在 1.0 上基本无法运行；保留 v1 文件只是为了照顾因 CDN 缓存暂时停留在 0.19 的用户。
14. 市场仓库可以只维护 monorepo 里的自托管插件，不必把每个插件发成 npm 包。官方索引由官方仓库构建出的自托管条目与定时扫描 npm 收录的包合并生成；某个插件改发 npm 后，用 npm 条目替换它的自托管条目。
    Why：维护者没有精力维护大量 npm 包；第三方市场同样可以只维护自己的 monorepo。
15. 迁移指南放在网站 `development/migration-1.0.md`，1.0 的更新日志链接到它，并收进构建生成的 llms.txt。按读者分节：插件作者、registry/市场维护者、站点管理员（common.js、gadget）、普通用户。以 AI 能逐条执行为主要目标：每节先给检查清单，再给新旧 API 对照表，最后给完整的改写示例；人类照着清单也能完成。

## 验收

- 在一个独立目录新建插件项目（只依赖 `@inpageedit/vite-plugin` 和 `@inpageedit/core` 的类型），`vite` 启动后打印加载代码；粘贴到 1005 端口的 IPE 页面后插件生效；修改插件源码后只有这个插件被重载。
- 该项目 `vite build` 产出的包发布到本地模拟的 npm 源后：写进一份本地 v2 索引即能在商店中被搜索到；不在索引中时能按包名安装；安装确认前没有执行插件代码；`$ipe` 缺失或依赖不兼容时拒绝安装并说明原因。
- 发布同一大版本的新版本后，刷新页面即加载新版本；发布新的大版本时，商店提示升级而不自动加载。
- v2 索引里的 npm 条目和自托管条目都能安装和加载；`insecure` 条目显示警告。
- 0.19 用户偏好中的官方 v1 地址在迁移后变为官方 v2 地址；第三方 v1 地址不再被请求，商店显示提示。
- 按迁移指南把一个 0.19 插件交给 AI 改写，产物能在 1.0 上加载运行。
