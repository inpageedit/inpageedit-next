---
title: 设置面板 Preferences UI
---

# 设置面板 Preferences UI

用法与设置见[用户文档](/plugins/official/preferences)。

服务名 `preferencesUI`（core）。设置项本身由 `ctx.preferences.define()` 声明，表单根据声明自动生成，见[插件配置](/development/plugins-101/5.configuration)。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#偏好)。

- `open(category?)`：打开设置面板，可指定初始分页（如 `'market'`）；已打开时把窗口提到最前。返回窗口。
- `openPlugin(name, namespaces)`：在单独的窗口中打开这几个命名空间的设置，不分页。插件市场的齿轮按钮用它打开插件自己的设置。返回窗口。
- `defineCategory({ name, label, index?, render? })`：添加一个分页；由插件市场安装的插件添加时，分页名旁显示拼图图标。`render(container)` 自行渲染分页内容，可返回清理函数；不写 `render` 时分页只显示 `form.category` 为 `name` 的标准表单。随调用方插件卸载自动移除。
- `customPanel(namespace, render)`：在某个命名空间的标准表单下方渲染额外内容，用于表单表达不了的界面。`render(container, form)` 中的 `form.get(key)` 返回字段在表单里的当前值（含未保存的修改，Solid 中响应式）。随调用方插件卸载自动移除。
- `saveOpenForm()`：保存已打开面板中还在输入、尚未保存的文本；校验失败时返回 `false`。导出类功能在读取已存储的设置之前调用它。

内置分页的 `name` 和 `index`：`general`（0）、`editor`（10）、`in-article-links`（20）、`features`（80）、`market`（90）、`analytics`（95）、`pref-sync`（98）、`about`（99）。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `preferences-ui/opened` | `{ modal, root }` | 设置面板已打开 |
| `preferences-ui/saved` | `{ changes }` | 设置面板保存了改动（每次保存一项或几项），`changes` 的键形如 `namespace.key` |
