<div align="center">

[<img src="https://www.ipe.wiki/images/logo/ipe-next-uwu.png" width="280" alt="InPageEdit Logo">](https://www.ipe.wiki)

# InPageEdit NEXT

🚀 MediaWiki 的模块化、可扩展超级增强插件

**InPageEdit NEXT** 是由机智的小鱼君开发的一款 MediaWiki 多功能插件。主要功能旨在使许多 MediaWiki 的功能在不打开新标签页的情况下完成(包括但不限于编辑)，极大加快维护 wiki 的速度。模块化设计、类型定义清晰完整，插件可自由热插拔。

→ <https://www.ipe.wiki> ←

[![](https://data.jsdelivr.com/v1/package/npm/@inpageedit/core/badge)](https://www.jsdelivr.com/package/npm/@inpageedit/core)

</div>

## 快速上手 / Quick Start

在*个人 JS 页*添加以下代码：

<!-- prettier-ignore -->
```javascript
// InPageEdit NEXT
document.body.append(
  Object.assign(document.createElement('script'), {
    src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
    type: 'module',
  })
)
```

## 特色功能 / Features

**编辑者视角 / For wiki editors**

- 快速编辑 / Quick Edit
- 快速移动 / Quick Move
- 快速重定向 / Quick Redirect
- 快速差异 / Quick Diff
- 快速预览 / Quick Preview

**开发者视角 / For developers**

- 可热插拔的模块化设计
- 完全使用 TypeScript 编写
- 超简单的扩展能力：用 [`@inpageedit/vite-plugin`](https://www.ipe.wiki/development/migration-1.0#vite-plugin) 开发并发布到 npm

## Supported languages

- **English (en)**
- 简体中文 (zh-hans)
- 繁體中文 (zh-hant)
- 日本語 (ja)

Translations live next to each plugin in `locales/*.json`; `en.json` is the source. Pull requests for new languages are welcome.

---

🚀 Modular, Extensible Supercharged Plugin for MediaWiki.

> [MIT License](https://opensource.org/licenses/MIT)
>
> InPageEdit-NEXT Copyright © 2025-present dragon-fish

See more: [GitHub](https://github.com/inpageedit/inpageedit-next) | [Change Logs](https://www.ipe.wiki/changelogs/) | [File Issues](https://github.com/inpageedit/inpageedit-next/issues) | [Plugin Registry](https://github.com/inpageedit/plugin-registry)
