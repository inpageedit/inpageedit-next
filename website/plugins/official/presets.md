---
title: 功能组合 Presets
---

# 功能组合 Presets

**功能组合**（preset）决定加载哪一组官方功能。在设置面板「通用」分页的「功能组合」中切换，切换后立即生效：旧组合的功能被卸载，新组合的功能被加载。

| 功能组合 | 包含 |
| --- | --- |
| `standard`（标准，默认） | 全部官方功能：[工具盒](./toolbox.md)、[设置面板](./preferences.md)、[同步](./pref-sync.md)、[快速编辑](./quick-edit.md)、[快速预览](./quick-preview.md)、[快速差异](./quick-diff.md)、[快速移动](./quick-move.md)、[快速重定向](./quick-redirect.md)、[使用情况](./quick-usage.md)、[快速上传](./quick-upload.md)、[页内链](./in-article-links.md)、[使用统计](./analytics.md) |
| `minimal`（精简） | 工具盒、设置面板、同步、快速编辑、快速预览、快速差异 |

[插件商店](./plugin-store.md)不属于任何组合：从插件商店安装的插件总是在当前组合的基础上额外加载。

## 设置

命名空间 `preset`。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `name` | `standard` | 当前功能组合的名称 |

站点想默认使用精简组合时：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('preset', { name: 'minimal' })
})
```

用户仍可以在设置面板中切换回 `standard`。要强制使用某个组合，用 `ctx.preset.use('minimal')`，它等价于锁定 `preset.name`。

## 开发者参考

本功能的服务接口与事件见 [API 参考：ctx.preset](/development/api-references/services/preset)。
