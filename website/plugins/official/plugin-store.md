---
title: 插件商店 Plugin Store
---

# 插件商店 Plugin Store

**插件商店**用来浏览、安装和管理第三方插件。安装的插件在每次加载 IPE 时自动加载，并且总是在当前[功能组合](./presets.md)的基础上额外加载。

## 打开方式

插件商店是[设置面板](./preferences.md)中的「插件商店」分页。

## 使用方式

### 插件列表

- 可以搜索，并按「全部」「已安装」「未安装」筛选；刷新按钮重新获取所有插件市场。
- 每个插件显示名称、版本、作者、所属市场，以及每月下载量（npm 插件）。标签「已认证」表示由官方或市场维护者认证，「不安全」表示被维护者标记，「已弃用」表示不再维护。
- 与当前 IPE 版本或已安装插件不兼容的插件会注明原因（例如「需要 @inpageedit/core ^1.0.0（当前：…）」），不能安装。被标记为不安全的插件，安装前要你确认。
- 已安装的插件可以「禁用」（保留安装但不加载）或「移除」。从 npm 加载的插件会跟随兼容的新版本自动更新；有不兼容的大版本时会提示，可以手动升级。
- 插件状态：已启用、加载中、已禁用、未加载（依赖的插件或版本不满足）、已损坏（市场或插件已不存在，建议卸载）、加载失败。

### 插件源（高级）

页面底部默认折叠的「插件源（高级）」中可以管理插件从哪里来。插件代码以你的账号权限运行，可以代你编辑，只添加你信任的来源。

- **注册表（插件市场）**：默认只有官方索引 `https://registry.ipe.wiki/registry.v2.json`。可以通过 URL 添加第三方市场，或移除市场（可以选择同时卸载从它安装的插件）。市场的主页与市场不在同一站点时会提示，它可能不属于该市场的维护者。
- **官方索引镜像**：从哪里获取官方索引，供访问不到 ipe.wiki 的站点使用。
- **npm registry**、**文件 CDN**：npm 插件的版本查询地址和文件加载地址，可以换成镜像。

插件市场会缓存一天；获取失败时使用缓存的副本。

### 「过期」的插件市场

1.0 只读取 v2 格式的插件市场。从 0.19 迁移过来的第三方 v1 市场显示为过期条目，从它们安装的插件保留在设置中但不加载。维护者把市场升级到 v2（在原地址提供 v2 索引，或在同一目录下发布 `registry.v2.json`）后，下次打开插件商店时 IPE 会自动发现它，把它和从它安装的插件一起恢复。详见[1.0 迁移指南（用户）](/guide/migration-1.0#expired-registries)。

## 设置

命名空间 `pluginStore`。这些项不在表单中显示，由插件商店的界面管理。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `registries` | `['https://registry.ipe.wiki/registry.v2.json']` | 插件市场列表 |
| `registryMirror` | `https://registry.ipe.wiki/registry.v2.json` | 获取官方索引（及其自托管的插件文件）的地址 |
| `legacyRegistries` | `[]` | 从 0.19 迁移来的 v1 市场，1.0 不读取 |
| `plugins` | `[]` | 已安装的插件：`{ registry, id, enabled, range? }`，`range` 是 npm 插件跟随的版本范围 |
| `npmRegistry` | `https://registry.npmjs.org` | npm 版本查询地址，可以换成 `https://registry.npmmirror.com` 等镜像 |
| `npmCdn` | `https://cdn.jsdelivr.net/npm/{name}@{version}/{path}` | npm 插件文件的加载地址，`{name}`、`{version}`、`{path}` 会被替换 |

访问不到 ipe.wiki 的站点可以为所有人设置镜像：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('pluginStore', {
    registryMirror: 'https://example.org/ipe-registry/registry.v2.json',
    npmCdn: 'https://cdn.example.org/npm/{name}@{version}/{path}',
  })
})
```

## 开发者参考

服务名 `pluginStore`（core）。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)；registry v2 的格式见[插件市场维护者](/development/migration-1.0#registry-v2-fields)；在代码中安装或临时载入插件见[在代码中安装或载入插件](/development/migration-1.0#code-only-install)。

- `install(registry, id)`、`uninstall(registry, id)`、`setEnabled(registry, id, enabled)`：安装、卸载、启用或禁用。peerDependencies 不满足时 `install` 抛出 `PluginPeerError`，不会安装。
- `installNpm(spec)`：按 npm 包名（可带版本范围，如 `name@^1.0.0`）直接安装。`inspectNpm(spec)` 只查询将要安装的版本和兼容问题，不运行插件代码。
- `upgrade(registry, id)`：把 npm 插件升级到范围之外的新大版本。
- `loadPackage(url)`：按 `package.json` 地址只在当前页面载入插件，不保存、不在商店中列出；返回的 fork 调用 `dispose()` 即卸载。
- `getRegistry(url, { refresh? })`、`refreshRegistries()`、`addRegistry(url)`、`removeRegistry(url, { uninstall? })`：管理插件市场。读到非 v2 的市场时抛出 `RegistryVersionError`。
- `installed`、`isInstalled(registry, id)`、`getState(registry, id)`：已安装的插件及其运行状态。
- `officialRegistry`：官方索引的地址。直接从 npm 安装的插件，`registry` 记为 `'npm:'`，`id` 是包名。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `plugin-store/registry-fetched` | `{ url, registry }` | 获取到插件市场 |
| `plugin-store/plugin-installed` | `{ url, registry, pkg }` | 用户安装了插件（启动时加载已安装的插件不触发）；npm 插件没有 `registry` |
| `plugin-store/plugin-uninstalled` | `{ url, id, registry }` | 用户卸载了插件 |
