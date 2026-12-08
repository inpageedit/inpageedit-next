# IPE 插件开发 skill

## Goal

第三方作者用 AI 助手在自己的仓库里开发 IPE 1.0 插件时，agent 没有可靠的指引：plugins-101 是写给人看的教程，按 0.19 或通用 Cordis 经验写出的插件会踩 IPE 特有的坑。提供一个 agent 可以直接加载的 skill。

## Scope

- In：一个面向第三方插件作者的 skill，只涉及公开 API；分发方式。
- Out：Cordis 源码讲解；core 贡献者的仓库内约定（留在 CLAUDE.md）；插件的发布流程细节（链接到现有教程）。

## Decisions

1. 读者是第三方插件作者的 AI 助手，内容只涉及公开 API。
   Why：core 贡献者已有 CLAUDE.md 和 spec；第三方作者没有任何 agent 指引。
2. 一个主 skill（暂名 `writing-ipe-plugins`），正文放每次都用得上的内容，细节以链接按需展开：
   - **设计理念**（一屏以内）：插件就是 Cordis 插件（函数、对象、类）；`ctx` 是作用域，经由它产生的副作用（按钮、样式、事件、偏好、词条、挂载的 DOM）随插件卸载回收；构造时用到的服务写进 `inject`；逻辑与界面分开，依赖只从界面指向逻辑；跨插件的界面扩展走事件和 slots。
   - **最简示例**：函数、对象、类三种写法各一个，十行左右，覆盖工具盒按钮、偏好、i18n。
   - **常见反例**，写成「正确做法 + 原因」：手写 `on('dispose')` 清理 IPE 会回收的东西；用 MutationObserver 盯官方窗口，而不是用 slots；从 `@inpageedit/core` 导入值（整个 core 被打进插件，入口只用 `import type`）；自带一份 schemastery，而不是用 `ctx.Schema`；构造时用了服务却没写进 `inject`；直接改 `window` / `document` 而不包进 `ctx.effect`；偏好字段不写 `.default(…)`。
   - **按需展开**：事件与 slots 清单、偏好表单字段、i18n 模板语法、`@inpageedit/vite-plugin` 的开发与发布，链接到文档站现有页面，不复制内容。
   Why：skill 的正文每次加载都占上下文；清单类内容已有单一来源（API 参考），复制会过时。
3. 写法遵循环境无关、工具无关：只写方法论和 IPE 的约定，不写某台机器、某个编辑器的步骤。
4. 只教 engine-split spec 决定 6 承诺的 Cordis 子集；`ctx.scope` 等内部接口不出现在 skill 中。
   Why：1.x 固定在 Cordis 3，公开契约越窄，将来迁移 Cordis 4 越可能在 1.x 内完成。
5. 分发：skill 放在仓库 `skills/` 下；文档站发布它（llms.txt 收录或提供下载链接）；主 README 和插件开发教程各加一句安装方式（`npx skills add …`）。
   Why：第三方作者不需要克隆本仓库或安装任何包就能拿到。

## Acceptance

- 用一个没有上下文的 agent，只加载这个 skill，按「给工具盒加一个按钮，带一个开关偏好和中英文词条」的需求写插件：产物不触犯任何一条反例，并能用 `@inpageedit/vite-plugin` 构建通过。
- 主 README、插件开发教程里有安装说明，文档站能访问到 skill。

## Open questions

- `npx skills add` 能否只安装 `writing-ipe-plugins`，而不带上仓库内部的 `releasing-core`；不能的话，内部 skill 换个目录，或者公开 skill 单独放。
- skill 的最终名字。
