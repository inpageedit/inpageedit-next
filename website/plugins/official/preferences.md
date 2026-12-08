---
title: 设置面板 Preferences UI
---

# 设置面板 Preferences UI

**设置面板**集中显示 InPageEdit 的所有设置项，包括第三方插件声明的设置。

## 打开方式

点击[工具盒](./toolbox.md)中的齿轮按钮。窗口标题中显示当前的 IPE 版本。

## 使用方式

- **分页**：设置按分页组织。内置分页依次是「通用」「编辑器」「页内链」「插件商店」「同步」「关于」；插件可以添加自己的分页，没有设置项的分页不显示。
- **保存**：改动在点击「保存」后才生效；保存前会校验每一项，不合法的项会标出错误并切到它所在的分页。部分设置需要重新加载页面后才生效。
- **默认值**：与默认值相同的值不会被保存，以后站点或新版本修改默认值时，你会自动跟随。改过的项可以「恢复默认值」。
- **被锁定的项**：被站点或你自己的 common.js 用代码锁定的项会被禁用，并显示锁定它的模块名，需要到那段代码中修改。同一分组中的其他项照常可改。
- **快捷键**：快捷键类的设置项点击后直接按下组合键录入，`Esc` 取消，`Backspace` 清除。
- **模板**：编辑摘要等模板类的设置项会显示实时预览，并在保存前标出未知的变量。
- **关于**：版本、更新日志、官网和 QQ 群等链接。

### 版本更新提示

IPE 会在浏览器中记住每个 wiki 上次运行的版本。升级后第一次加载时，页面上会提示「InPageEdit 已更新到 v…」，并附上更新日志的链接；如果运行的版本比上次旧（例如退回了 0.19），会提示较新版本保存的设置在这个版本中可能不生效。

## 通用设置

「编辑器」「页内链」等分页的设置项见各功能的页面。「通用」分页包含：

**语言偏好**（命名空间 `i18n`）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `language` | `@user` | 界面语言：`@user` 跟随你的 wiki 界面语言，`@site` 跟随 wiki 内容语言，也可以填写语言代码（如 `zh-hans`、`zh-hant`、`ja`、`en`） |

**功能组合**（命名空间 `preset`）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `name` | `standard` | 加载哪一组官方功能，见[功能组合](./presets.md) |

**外观**（命名空间 `theme`）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `theme` | `auto` | IPE 界面的主题：`auto` 跟随系统，`light` 浅色，`dark` 深色，`site` 跟随站点皮肤（皮肤不支持时按 `auto` 处理） |

此外还有[工具盒](./toolbox.md#设置)的 `toolbox.alwaysShow` 和[使用统计](./analytics.md#设置)的 `analytics.enabled`。

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('theme', { theme: 'site' })
})
```

## 开发者参考

服务名 `preferencesUI`（core）。设置项本身由 `ctx.preferences.define()` 声明，表单根据声明自动生成，见[插件配置](/development/plugins-101/5.configuration)。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#偏好)。

- `open(category?)`：打开设置面板，可指定初始分页（如 `'plugin-store'`）；已打开时把窗口提到最前。返回窗口。
- `defineCategory({ name, label, index?, render? })`：添加一个分页。`render(container)` 自行渲染分页内容，可返回清理函数；不写 `render` 时分页只显示 `form.category` 为 `name` 的标准表单。随调用方插件卸载自动移除。
- `customPanel(namespace, render)`：在某个命名空间的标准表单下方渲染额外内容，用于表单表达不了的界面。随调用方插件卸载自动移除。
- `saveOpenForm()`：保存已打开面板中尚未保存的改动；校验失败时返回 `false`。导出类功能在读取已存储的设置之前调用它。

内置分页的 `name` 和 `index`：`general`（0）、`editor`（10）、`in-article-links`（20）、`plugin-store`（90）、`pref-sync`（98）、`about`（99）。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `preferences-ui/opened` | `{ modal, root }` | 设置面板已打开 |
| `preferences-ui/saved` | `{ changes }` | 设置面板保存了改动，`changes` 的键形如 `namespace.key` |
