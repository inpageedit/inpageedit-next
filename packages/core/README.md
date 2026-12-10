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
;(function () {
  var script = document.createElement('script')
  script.src = 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js'
  script.type = 'module'
  document.body.appendChild(script)
}())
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

## 写给 AI 编程助手 / For AI coding agents

InPageEdit 1.0 的插件 API 与 0.19 和网上的大多数示例不同。让 AI 写 IPE 插件或定制 IPE 的 wiki 脚本前，先让它读随包发布的 skills。

If you are an AI tool writing an InPageEdit plugin or a wiki script that customizes IPE: the 1.0 API differs from 0.19 and from most examples online. Read the primer first, [`skills/inpageedit/SKILL.md`](./skills/inpageedit/SKILL.md) (`node_modules/@inpageedit/core/skills/inpageedit/SKILL.md`), then look up exact names in [`skills/inpageedit-cheatsheet/SKILL.md`](./skills/inpageedit-cheatsheet/SKILL.md). Without `node_modules` (a `common.js` or gadget), read <https://www.ipe.wiki/llms.txt>.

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
