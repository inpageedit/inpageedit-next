---
title: 同步 Pref Sync
---

# 同步 Pref Sync

**同步**是[设置面板](./preferences.md)中的「同步」分页，用来备份、恢复、导入和导出你的 IPE 设置。导出的内容是你保存过的设置项（与默认值相同的项不会出现），格式是 `"命名空间.键": 值` 的 JSON 对象。

## 使用方式

### 通过用户页备份

登录后可用。

- **备份**：把设置保存到 `User:<用户名>/ipe-prefs.json`。设置面板中尚未保存的改动会先被保存。
- **恢复**：从这个页面读取设置并导入。

### 导入和导出

- **从文件导入**：选择一个 JSON 文件导入。
- **从 URL 导入**：输入 JSON 文件的地址导入。
- **保存为文件**：显示设置的 JSON，可以复制到剪贴板或下载为文件。设置面板中尚未保存的改动会先被保存。

导入完成后会列出导入的项和被跳过的项。被跳过的有：

- 不合法的值，以及被代码锁定的项；
- **插件来源**：插件市场列表、官方索引镜像、npm registry 和文件 CDN。导入的文件可能来自别人分享的链接，而插件代码以你的账号权限运行，所以导入永远不会新增插件来源；
- 来自你还没有添加的插件市场的插件。

0.19 导出的文件也可以导入，旧的设置项会自动换成 1.0 的名称，对照见[1.0 迁移指南（用户）](/guide/migration-1.0#设置会自动迁移)。

## 设置

没有设置项。

## 开发者参考

服务名 `prefSync`（core），依赖 `preferencesUI`。

- `exportJSON()`：已存储的设置，格式化为 JSON 字符串。设置面板中尚未保存的改动不包括在内。
- `exportToUserPage()`：保存到用户页，返回页面标题。
- `importFromUserPage()`、`importFromUrl(url)`、`importJSON(text)`：导入，返回 `{ imported, skipped }`，两者都是 `namespace.key` 形式的列表。
- `getUserPageTitle()`：备份用的用户页标题，未登录时为 `null`。

底层的导出和导入是 `ctx.preferences.exportStored()` 和 `ctx.preferences.importStored(record)`，不经过插件来源的过滤。

没有专属事件。
