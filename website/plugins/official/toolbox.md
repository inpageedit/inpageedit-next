---
title: 工具盒 Toolbox
---

# 工具盒 Toolbox

**工具盒**是悬浮在页面右下角的按钮组，是大多数功能的入口。

## 使用方式

- **悬停展开**：鼠标移到工具盒上时展开，移开后收起。
- **固定展开**：点击 `+` 按钮把工具盒固定为展开状态，再点一次取消。这个状态会记到设置 `toolbox.alwaysShow` 中。
- **按钮**：分为竖排和横排两组。竖排：[快速编辑](./quick-edit.md)、[快速移动](./quick-move.md)、[快速重定向](./quick-redirect.md)；横排：[快速上传](./quick-upload.md)、[设置面板](./preferences.md)。第三方插件也可以往工具盒中加按钮。按钮的提示文字会随界面语言切换。

快速编辑按钮在不能编辑的页面（如特殊页面）上是禁用的。

## 设置

在设置面板「通用」分页的「工具盒」中（命名空间 `toolbox`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `alwaysShow` | `false` | 默认展开工具盒 |

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('toolbox', { alwaysShow: true })
})
```

这一项被代码锁定时，点击 `+` 仍可在当前页面临时切换，但不会保存。

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：工具盒 Toolbox](/development/api-references/features/toolbox)。
