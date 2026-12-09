---
title: 插件市场 Plugin Market
---

# 插件市场 Plugin Market

用法与设置见[用户文档](/plugins/official/market)。

服务名 `market`（core），是插件市场的运行时。插件 `Market` 本身很小：它注册「功能」「插件市场」两个设置分页，只在装有插件、当天有节日彩蛋、打开了这两个分页，或有插件以 `inject: ['market']` 必需注入它时，才下载并安装运行时。只想在它已加载时顺便使用，用可选注入或 `ctx.get('market')`，这样不会触发下载。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)；registry v2 的格式见[注册表维护者](/development/migration-1.0#registry-v2-fields)；在代码中安装或临时载入插件见[在代码中安装或载入插件](/development/migration-1.0#code-only-install)。

- `install(registry, id)`、`uninstall(registry, id)`、`setEnabled(registry, id, enabled)`：安装、卸载、启用或禁用。peerDependencies 不满足时 `install` 抛出 `PluginPeerError`，不会安装。
- 加载交给 [`ctx.loader`](/development/api-references/services/loader)：每个可以加载的已安装插件是一个 loader 条目，id 为 `loaderIdOf(registry, id)`（即 `market:<registry>#<id>`），启用状态就是它的开关 `loader.<id>`。
- `installNpm(spec)`：按 npm 包名（可带版本范围，如 `name@^1.0.0`）直接安装。`inspectNpm(spec)` 只查询将要安装的版本和兼容问题，不运行插件代码。
- `upgrade(registry, id)`：把 npm 插件升级到范围之外的新大版本。
- `loadPackage(url)`：按 `package.json` 地址只在当前页面载入插件，不保存、不在市场中列出；返回的 fork 调用 `dispose()` 即卸载。
- `getRegistry(url, { refresh? })`、`refreshRegistries()`、`addRegistry(url)`、`removeRegistry(url, { uninstall? })`：管理注册表。读到非 v2 的注册表时抛出 `RegistryVersionError`。
- `installed`、`isInstalled(registry, id)`、`getState(registry, id)`：已安装的插件及其运行状态。当天的节日彩蛋插件也在 `installed` 中，带 `seasonal: true`，`dismissSeasonal()` 关掉它直到明年。
- `lockOf(registry, id)`：用代码固定该插件安装状态的锁，没有则为 `undefined`。已安装插件的存储见[用户文档](/plugins/official/market#设置)。
- `officialRegistry`：官方索引的地址。直接从 npm 安装的插件，`registry` 记为 `'npm:'`，`id` 是包名。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `market/registry-fetched` | `{ url, registry }` | 获取到注册表 |
| `market/plugin-installed` | `{ url, registry, pkg }` | 用户安装了插件（启动时加载已安装的插件不触发）；npm 插件没有 `registry` |
| `market/plugin-uninstalled` | `{ url, id, registry }` | 用户卸载了插件 |

## 类型

`MarketRegistry`、`MarketPackage`：registry v2 的索引与其中的包；`MarketRegistrySchema` 是校验它们的 Schemastery 定义，`MARKET_REGISTRY_MANIFEST_VERSION` 是支持的 `manifest_version`。
