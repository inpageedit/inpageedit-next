---
title: 内置插件
---

# 内置插件

内置插件是 InPageEdit NEXT 自带的功能。加载哪些内置插件由[功能组合（preset）](./presets.md)决定：默认的 `standard` 包含下面全部功能，`minimal` 只保留快速编辑（含预览和差异）、工具盒、设置面板和同步。

## 编辑

- [快速编辑 Quick Edit](./quick-edit.md) — 不离开当前页面编辑整页、段落或历史版本
- [快速预览 Quick Preview](./quick-preview.md) — 预览 wikitext 和媒体文件
- [快速差异 Quick Diff](./quick-diff.md) — 对比修订版本，或对比编辑框中的改动
- [使用情况 Quick Usage](./quick-usage.md) — 查看页面使用的模板和文件

## 页面维护

- [快速移动 Quick Move](./quick-move.md) — 移动（重命名）页面
- [快速重定向 Quick Redirect](./quick-redirect.md) — 创建重定向
- [快速上传 Quick Upload](./quick-upload.md) — 批量上传文件

## 界面与入口

- [工具盒 Toolbox](./toolbox.md) — 页面角落的浮动按钮组
- [页内链 In-Article Links](./in-article-links.md) — 在正文的编辑链接和差异链接旁加上快速按钮

## 设置与扩展

- [设置面板 Preferences UI](./preferences.md) — 所有设置项，以及语言、主题等通用设置
- [功能组合 Presets](./presets.md) — 选择加载哪一组官方功能
- [同步 Pref Sync](./pref-sync.md) — 备份、恢复、导入和导出设置
- [插件商店 Plugin Store](./plugin-store.md) — 安装第三方插件
- [使用统计 Analytics](./analytics.md) — 自愿分享的使用数据

## 给站点管理员

每个设置项都可以由站点设置默认值：在站点的 `MediaWiki:*.js` 或小工具中，通过 `__IPE_MODULES__` 调用 `ctx.preferences.setDefaults('<命名空间>', { ... })`。用户没有改过的设置项会跟随站点默认值，用户仍可以在设置面板中修改。

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickEdit', { minor: true })
})
```

各页面的「设置」一节列出了命名空间、键名和默认值。需要强制某个值时用 `ctx.preferences.lock()`，见[插件配置：用代码配置](/development/plugins-101/5.configuration#用代码配置)。

## 给开发者

每个功能分为两层：engine 中的逻辑服务（如 `quickEdit`，只读写数据，不显示界面）和 core 中的界面服务（如 `quickEditUI`，负责窗口和按钮）。各页面的「开发者参考」一节列出了服务名、主要方法、事件和 slots；与 0.19 的对照见[1.0 迁移指南：新旧 API 对照表](/development/migration-1.0#api-mapping)。
