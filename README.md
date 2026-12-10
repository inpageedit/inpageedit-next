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

## Supported languages

- **English (en)**
- 简体中文 (zh-hans)
- 繁體中文 (zh-hant)
- 日本語 (ja)

Translations live next to each plugin in `locales/*.json`; `en.json` is the source. Pull requests for new languages are welcome.

## For developers

This is a monorepo:

| package                 | description                                                                           | directory                                              |
| ----------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| @inpageedit/core        | 🚀 Browser layer and distribution: UI plugins, toolbox, plugin store, autoloader      | [packages/core](packages/core)                         |
| @inpageedit/engine      | Environment-agnostic orchestration engine: wiki models, API, preferences, i18n, logic | [packages/engine](packages/engine)                     |
| @inpageedit/vite-plugin | Develop and build InPageEdit plugins with Vite: per-plugin HMR and store-ready output | [packages/vite-plugin](packages/vite-plugin)           |
| @inpageedit/cli         | 🤖 Let your AI agent read and edit MediaWiki safely                                   | [packages/cli](packages/cli)                           |
| @inpageedit/logger      | Flexible, Extensible Console Logger with Colored Labels and Hierarchical Loggers      | [packages/logger](packages/logger)                     |
| @inpageedit/modal       | Yet another lightweight, framework-free modal and toast notification utility          | [packages/modal](packages/modal)                       |
| idb-plus                | 🗄️ Minimal Promise based IndexedDB Wrapper with Map-like API                          | [packages/idb-plus](packages/idb-plus)                 |
| schemastery-form        | 🧩 WebComponent for Schemastery Form Generation (deprecated, no longer used by core)  | [packages/schemastery-form](packages/schemastery-form) |
| website                 | InPageEdit Portal Site (ipe.wiki)                                                     | [website](website)                                     |

---

🚀 Modular, Extensible Supercharged Plugin for MediaWiki.

> [MIT License](https://opensource.org/licenses/MIT)
>
> InPageEdit-NEXT Copyright © 2025-present dragon-fish

See more: [GitHub](https://github.com/inpageedit/inpageedit-next) | [Change Logs](https://www.ipe.wiki/changelogs/) | [File Issues](https://github.com/inpageedit/inpageedit-next/issues) | [Plugin Registry](https://github.com/inpageedit/plugin-registry)
