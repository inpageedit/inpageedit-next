---
title: 插件市场 Plugin Market
---

# 插件市场 Plugin Market

**插件市场**用来浏览、安装和卸载第三方插件。安装的插件在每次加载 IPE 时自动加载。开关插件和内置功能在设置面板的「功能」分页中，见[功能开关](./features.md)。

## 打开方式

插件市场是[设置面板](./preferences.md)中的「插件市场」分页。

## 使用方式

### 插件列表

- 可以搜索，并按「全部」「已安装」「未安装」筛选；刷新按钮重新获取所有注册表。
- 每个插件显示名称、版本、作者、所属注册表，以及每月下载量（npm 插件）。标签「已认证」表示由官方或注册表维护者认证，「不安全」表示被维护者标记，「已弃用」表示不再维护。
- 与当前 IPE 版本或已安装插件不兼容的插件会注明原因（例如「需要 @inpageedit/core ^1.0.0（当前：…）」），不能安装。被标记为不安全的插件，安装前要你确认。
- 已安装的插件可以「移除」；暂时停用请到「功能」分页关闭它的开关（保留安装但不加载）。从 npm 加载的插件会跟随兼容的新版本自动更新；有不兼容的大版本时会提示，可以手动升级。
- 插件状态：已启用、加载中、已禁用、未加载（依赖的插件或版本不满足）、已损坏（注册表或插件已不存在，建议卸载）、加载失败。

### 插件源（高级）

页面底部默认折叠的「插件源（高级）」中可以管理插件从哪里来。插件代码以你的账号权限运行，可以代你编辑，只添加你信任的来源。

- **注册表**：默认只有官方索引 `https://registry.ipe.wiki/registry.v2.json`。可以通过 URL 添加第三方注册表，或移除注册表（可以选择同时卸载从它安装的插件）。注册表的主页与注册表不在同一站点时会提示，它可能不属于该注册表的维护者。
- **官方索引镜像**：从哪里获取官方索引，供访问不到 ipe.wiki 的站点使用。
- **npm registry**、**文件 CDN**：npm 插件的版本查询地址和文件加载地址，可以换成镜像。

注册表会缓存一天；获取失败时使用缓存的副本。

### 「过期」的注册表

1.0 只读取 v2 格式的注册表。从 0.19 迁移过来的第三方 v1 注册表显示为过期条目，从它们安装的插件保留在设置中但不加载。维护者把注册表升级到 v2（在原地址提供 v2 索引，或在同一目录下发布 `registry.v2.json`）后，下次打开插件市场时 IPE 会自动发现它，把它和从它安装的插件一起恢复。详见[1.0 迁移指南（用户）](/guide/migration-1.0#expired-registries)。

## 设置

命名空间 `market`。这些项不在表单中显示，由插件市场的界面管理。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `registries` | `['https://registry.ipe.wiki/registry.v2.json']` | 注册表列表 |
| `registryMirror` | `https://registry.ipe.wiki/registry.v2.json` | 获取官方索引（及其自托管的插件文件）的地址 |
| `legacyRegistries` | `[]` | 从 0.19 迁移来的 v1 注册表，1.0 不读取 |
| `plugins` | `[]` | 已安装的插件：`{ registry, id, range? }`，`range` 是 npm 插件跟随的版本范围。是否启用不在这里，而是开关 `loader['market:<registry>#<id>']` |
| `npmRegistry` | `https://registry.npmjs.org` | npm 版本查询地址，可以换成 `https://registry.npmmirror.com` 等镜像 |
| `npmCdn` | `https://cdn.jsdelivr.net/npm/{name}@{version}/{path}` | npm 插件文件的加载地址，`{name}`、`{version}`、`{path}` 会被替换 |

访问不到 ipe.wiki 的站点可以为所有人设置镜像：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('market', {
    registryMirror: 'https://example.org/ipe-registry/registry.v2.json',
    npmCdn: 'https://cdn.example.org/npm/{name}@{version}/{path}',
  })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：插件市场 Plugin Market](/development/api-references/features/market)。
