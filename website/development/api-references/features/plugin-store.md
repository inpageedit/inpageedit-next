---
title: 插件商店 Plugin Store
---

# 插件商店 Plugin Store

用法与设置见[用户文档](/plugins/official/plugin-store)。

服务名 `pluginStore`（core）。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)；registry v2 的格式见[插件市场维护者](/development/migration-1.0#registry-v2-fields)；在代码中安装或临时载入插件见[在代码中安装或载入插件](/development/migration-1.0#code-only-install)。

- `install(registry, id)`、`uninstall(registry, id)`、`setEnabled(registry, id, enabled)`：安装、卸载、启用或禁用。peerDependencies 不满足时 `install` 抛出 `PluginPeerError`，不会安装。
- `installNpm(spec)`：按 npm 包名（可带版本范围，如 `name@^1.0.0`）直接安装。`inspectNpm(spec)` 只查询将要安装的版本和兼容问题，不运行插件代码。
- `upgrade(registry, id)`：把 npm 插件升级到范围之外的新大版本。
- `loadPackage(url)`：按 `package.json` 地址只在当前页面载入插件，不保存、不在商店中列出；返回的 fork 调用 `dispose()` 即卸载。
- `getRegistry(url, { refresh? })`、`refreshRegistries()`、`addRegistry(url)`、`removeRegistry(url, { uninstall? })`：管理插件市场。读到非 v2 的市场时抛出 `RegistryVersionError`。
- `installed`、`isInstalled(registry, id)`、`getState(registry, id)`：已安装的插件及其运行状态。
- `officialRegistry`：官方索引的地址。直接从 npm 安装的插件，`registry` 记为 `'npm:'`，`id` 是包名。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `plugin-store/registry-fetched` | `{ url, registry }` | 获取到插件市场 |
| `plugin-store/plugin-installed` | `{ url, registry, pkg }` | 用户安装了插件（启动时加载已安装的插件不触发）；npm 插件没有 `registry` |
| `plugin-store/plugin-uninstalled` | `{ url, id, registry }` | 用户卸载了插件 |
