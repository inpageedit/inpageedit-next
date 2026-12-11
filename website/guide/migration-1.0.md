---
title: 1.0 迁移指南（用户）
---

# 升级到 InPageEdit 1.0（用户）

这一页写给使用 IPE 的普通用户：升级到 1.0 后会看到什么、需要做什么。写代码定制 IPE 的站点管理员、插件作者和注册表维护者，请阅读[开发者迁移指南](../development/migration-1.0.md)。想先了解 1.0 的整体变化，见[1.0 有什么新变化](./v1.md)。

## 变化概览

1.0 是一次不向后兼容的重写。对普通用户来说：

- **设置会自动迁移**：第一次启动 1.0 时，0.19 的设置会搬到新的存储中，见[设置会自动迁移](#设置会自动迁移)。
- **编辑摘要变成模板**：默认摘要会带上段落标题，见[编辑摘要](#summary)。
- **新的设置面板和插件市场**：见[界面变化](#界面变化)。
- **0.19 的第三方注册表暂时不可用**：它们在插件市场中显示为「过期」，见[「过期」的注册表](#expired-registries)。

## 检查清单

- [ ] （可选，升级前）在 0.19 的设置面板「同步」分页中把设置备份到用户页 `User:<用户名>/ipe-prefs.json`，或导出为 JSON 文件。1.0 迁移完成后会清空旧数据，退回 0.19 时设置会变回默认值；备份可以在两个版本中导入。
- [ ] 升级后打开设置面板，检查「快速编辑」的编辑摘要：如果你在 0.19 中自定义过摘要，请按下文[编辑摘要](#summary)一节调整。
- [ ] 如果你在 0.19 中添加过第三方注册表，打开插件市场看看它们的状态，见[「过期」的注册表](#expired-registries)。

## 设置会自动迁移

首次启动 1.0 时，IPE 会把当前账号在 0.19 中保存的设置一次性搬到新的存储中，然后清空旧数据。迁移按 wiki 分别进行（浏览器存储本来就按站点隔离），每个值都会经过 1.0 的校验，不合法的值被跳过；如果你已经在 1.0 中改过某一项，以 1.0 中的值为准。

| 0.19 设置项 | 1.0 设置项 | 说明 |
| --- | --- | --- |
| `quickEdit.editSummary` | `quickEdit.summary` 和 `quickEdit.summaryOldRevision` | 语法有变化，见[编辑摘要](#summary) |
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
| `pluginStore.registries` | `market.registries` / `market.legacyRegistries` | 官方 v1 地址（ipe.wiki 和 jsDelivr 上的）换成官方 v2 索引；第三方 v1 地址移到「过期」列表，见[「过期」的注册表](#expired-registries) |
| `pluginStore.plugins` | `marketPlugins.<注册表地址>#<插件 id>`，每个插件一项 | 从官方注册表安装的插件随地址一起换到官方 v2 索引；从第三方注册表安装的插件保留在设置中，等注册表恢复 |

以下 0.19 设置项被丢弃：

| 0.19 设置项 | 原因 |
| --- | --- |
| `pluginStore.cdnForNpm` | 1.0 从 npm 加载插件的方式重新设计，旧值不再适用 |
| `i18n.index_url` | 1.0 的界面文字随 IPE 打包，不再联网下载 |

1.0 新增了以下设置：`quickEdit.summaryOldRevision`（编辑历史版本时的摘要）、`loader.*`（内置功能与市场插件的开关）和 `quickUpload.defaultDescription`（上传文件时描述框的默认内容）。

### 导入备份

0.19 的备份文件（用户页 `ipe-prefs.json` 或导出的 JSON）可以在 1.0 设置面板的「同步」分页中导入，导入时会按上表自动换成新的设置项。

导入**不会新增插件来源**：文件中的插件市场列表、官方索引镜像、npm registry 与 CDN 镜像都会被跳过；插件列表只导入来自你已经添加的市场的插件，其他插件被跳过。被跳过的项会列在导入结果中。这是因为导入的文件可能来自别人分享的链接，而插件代码以你的账号权限运行。需要的市场请在插件市场中手动添加。

## 编辑摘要 {#summary}

1.0 的默认摘要是：

- 编辑最新版本：`{section.autocomment} [IPE-NEXT] Quick edit`，编辑段落时会自动带上 `/* 段落标题 */`；
- 编辑历史版本：`{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})`。

摘要是模板：`{变量}` 会被替换，模板永远不会执行代码。如果你的 0.19 自定义摘要是一段纯文本，迁移后它会同时用于这两种情况，并且不会带段落标题，可以在开头加上 `{section.autocomment} `；摘要里本来就有的字面 `{` 在迁移时已经自动写成了 `\{`。可用的变量见[国际化：模板语法](../development/plugins-101/6.i18n.md#模板语法)。

## 「过期」的注册表 {#expired-registries}

0.19 的注册表使用 v1 格式，其中的插件是按 0.19 的接口写的，在 1.0 上基本无法运行。所以 1.0 不加载 v1 注册表：

- **官方注册表**：ipe.wiki 和 jsDelivr 上的官方 v1 地址会在迁移时自动换成官方 v2 索引，你不需要做任何事。
- **第三方注册表**：在插件市场「插件源（高级）」的注册表列表中显示为过期条目，并提示「该注册表只支持 InPageEdit 0.19，需要维护者升级到 1.0」，旁边的「这是什么意思？」链接指向本节。从这些注册表安装的插件保留在你的设置中，但暂时不会加载。

注册表维护者把注册表升级到 1.0（在原地址提供 v2 索引，或在同一目录下发布 `registry.v2.json`）之后，你下次打开插件市场时，IPE 会自动发现它，把它移回正常的注册表列表，之前从它安装的插件也会随之恢复。你不需要重新添加注册表或重装插件。

在此之前，你可以：

- 什么都不做，等注册表恢复；
- 在「插件源（高级）」中移除这个注册表；
- 联系注册表的维护者，请他们按[开发者迁移指南：注册表维护者](../development/migration-1.0.md#registry-maintainers)一节升级。

## 界面变化

- **设置面板**：被站点或你自己的 common.js 锁定的设置项会被禁用，并注明锁定来源：插件锁定的显示插件名，个人或站点 JS 锁定的显示「已被脚本锁定」；同一分组中的其他项照常可改。与默认值相同的值不会被保存，以后站点或新版本修改默认值时你会自动跟随。
- **功能开关**：设置面板的「功能」分页中，可以逐个关闭用不到的内置功能和已安装的插件，关闭的功能完全不加载。见[内置功能开关](../plugins/official/features.md)。
- **界面语言**：默认跟随 wiki 的用户界面语言，也可以跟随站点内容语言或指定语言代码。
- **插件市场**（0.19 的插件商店）：首屏只有插件列表，每个插件显示名称、版本、作者，以及与当前 IPE 版本和已装插件是否兼容；不兼容的插件不能安装，被市场标记为不安全的插件安装前要你确认。插件来源（第三方注册表、官方索引镜像、npm registry 与 CDN 镜像）收在默认折叠的「插件源（高级）」中；那里会提醒你：插件代码以你的账号权限运行，只添加你信任的来源。界面上不能按 npm 包名直接安装插件。
- **快速编辑**：不内置编辑提示（editnotice）。站点可以用小工具自行添加。
- **快速上传**：描述框可以有默认内容（设置项 `quickUpload.defaultDescription`），站点可以为所有人设置默认值。
