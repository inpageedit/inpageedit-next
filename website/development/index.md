# 开发者指南

本指南将帮助您了解如何为 InPageEdit NEXT 开发插件和扩展功能。

## Coding with your agents

IPE 1.0 的插件接口与 0.19 完全不同，而网上的示例和 AI 模型自带的知识大多还停留在 0.19。让 AI 编程助手（Claude Code、Codex、Cursor……）动手之前，先把下面的资料交给它：

- **写 wiki 脚本（common.js、小工具）**：在对话里贴上这句话：

  > 先阅读 https://www.ipe.wiki/llms.txt 和其中列出的 skills，再按 InPageEdit 1.0 的接口写代码。

- **用 npm 开发插件**：`@inpageedit/core` 自带两个 skills，位于 `node_modules/@inpageedit/core/skills/`，分别是入门指南 `inpageedit` 和速查表 `inpageedit-cheatsheet`。在项目的 `AGENTS.md`（或 `CLAUDE.md`）里写一行，告诉助手在写 IPE 代码前阅读它们。
- **参与 IPE 本体开发**：克隆仓库后，`skills/` 目录已经链接好这两个 skills，仓库根目录的 `AGENTS.md` 说明了架构和约定。

本站每个页面都有 Markdown 版本：把网址路径换成 `/raw/<路径>.md` 即可，例如本页是 [/raw/development/index.md](/raw/development/index.md)。[llms.txt](/llms.txt) 列出了所有页面和 skills。

::: tip

**本指南假设您已经熟悉 JavaScript、DOM API、Node.js 等前端开发基础知识，并且对于 MediaWiki 的 HTTP API 有一定的了解。**

你 _不一定_ 需要 TypeScript 的经验，但是我们偶尔会使用 TypeScript 来展示接口和类型定义，因此稍微学习一下 TypeScript 会对你有所帮助。

作为示例，你可以把鼠标放在下面的代码上，查看类型推导：

```ts twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  console.log(ctx, 'hello, world')
  //          ^?
})
```

:::

## 重新认识 InPageEdit

InPageEdit NEXT 最熟为人知的功能是“快速编辑”。

但你也许想不到的是，IPE 本身是一个基于 [Cordis](https://cordis.io/) 的插件框架：它的核心只提供依赖注入、事件总线、偏好设置、国际化、存储等基础能力，所有功能都是插件。

IPE 分为两层：

- **`@inpageedit/engine`**：与运行环境无关的编排层。它负责 `InPageEdit` 上下文、wiki 数据模型、`api`、`storage`、`preferences`、`i18n`、`features`（内置功能开关），以及每个功能的逻辑服务（`quickEdit`、`quickDiff`、`quickPreview`……）。engine 不接触 `window`、`document` 或 `mw`，因此也能在 Node.js 中运行。
- **`@inpageedit/core`**：浏览器层兼发行版。它提供工具盒、模态框、主题、设置面板、插件市场，以及每个功能的 UI 服务（`quickEditUI`、`quickDiffUI`……），并把 engine 打包在一起。用户在 common.js 里加载的就是它。

即便是核心功能“快速编辑”，也被拆成了两个插件：engine 中的 `quickEdit` 只负责加载页面、生成摘要、提交编辑；core 中的 `quickEditUI` 依赖它，负责显示编辑框。预览、差异对比则是另外的插件，它们通过事件和插槽把按钮挂进编辑框。

```mermaid
graph
    subgraph Engine["@inpageedit/engine"]
        Api["api"]
        Storage["storage"]
        Prefs["preferences"]
        I18n["i18n"]
        Wiki["wiki / wikiPage / wikiTitle"]
        QuickEdit["quickEdit"]
        QuickPreview["quickPreview"]
        QuickDiff["quickDiff"]
    end

    subgraph Core["@inpageedit/core"]
        Toolbox["toolbox"]
        Modal["modal"]
        PrefsUI["preferencesUI"]
        QuickEditUI["quickEditUI"]
        QuickPreviewUI["quickPreviewUI"]
        QuickDiffUI["quickDiffUI"]
    end

    QuickEdit --> Wiki
    QuickEdit --> Prefs
    QuickPreview --> Api
    QuickDiff --> Api
    Wiki --> Api
    Prefs --> Storage

    QuickEditUI --> QuickEdit
    QuickEditUI --> Modal
    QuickPreviewUI --> QuickPreview
    QuickDiffUI --> QuickDiff
    QuickPreviewUI -.->|slots| QuickEditUI
    QuickDiffUI -.->|slots| QuickEditUI
    PrefsUI --> Prefs
    Toolbox -.-> QuickEditUI
```

依赖方向只能是 UI → 逻辑：UI 插件注入逻辑服务，逻辑服务从不知道 UI 的存在。

看上去有点复杂？没关系，接下来的章节会逐步为你揭开 InPageEdit NEXT 的神秘面纱。

- [插件 101](plugins-101/1.first-plugin.md) 一章将带你从零开始，开发你的第一个插件。
- [参与核心开发](contribute-to-core/1.start.md) 一章将带你了解 InPageEdit NEXT 的代码结构，参与核心功能的开发或错误修复。
- [API 参考](api-references/index.md) 一章将为你介绍获取实例的方式和所有核心服务。
- [SDK 模式](sdk.md) 介绍如何自己组装 IPE，完全决定加载哪些功能。

## 🔗 相关资源

- [TypeScript 官方文档](https://www.typescriptlang.org/)
- [Cordis](https://cordis.io/)
- [Schemastery](https://github.com/shigma/schemastery)
- [MediaWiki API 文档](https://www.mediawiki.org/wiki/API:Main_page)
- [GitHub 仓库](https://github.com/inpageedit/inpageedit-next)
- [问题反馈](https://github.com/inpageedit/inpageedit-next/issues)
