---
title: 同步 Pref Sync
---

# 同步 Pref Sync

用法与设置见[用户文档](/plugins/official/pref-sync)。

服务名 `prefSync`（core），依赖 `preferencesUI`。

- `exportJSON()`：已存储的设置，格式化为 JSON 字符串。设置面板中尚未保存的改动不包括在内。
- `exportToUserPage()`：保存到用户页，返回页面标题。用户页是公开的，`secret` 类型的字段不会写进去（`exportJSON()` 仍包含它们，供用户自己迁移）。
- `importFromUserPage()`、`importFromUrl(url)`、`importJSON(text)`：导入，返回 `{ imported, skipped }`，两者都是 `namespace.key` 形式的列表。
- `getUserPageTitle()`：备份用的用户页标题，未登录时为 `null`。

底层的导出和导入是 `ctx.preferences.exportStored()` 和 `ctx.preferences.importStored(record)`，不经过插件来源的过滤。

没有专属事件。
