# 文档站积木风主题

## Goal

文档站（ipe.wiki）仍是 VitePress 默认的靛紫渐变皮肤，与 1.0 的「可爱积木风」UI、站内试用的 IPE 演示、registry.ipe.wiki 风格割裂。第三方插件页的注册表列表还在读 0.19 的 `registry.v1.json`，展示的不是 1.0 能装的插件。

## Scope

- In：VitePress 主题的配色、圆角、字体、背景，以及按钮、首页 hero 与功能卡、提示块、代码块、徽章、导航栏搜索按钮、侧栏与大纲选中项、上下页导航、版本横幅、「Try IPE Now」提示的积木化；`PluginRegistryList` 改读 v2。
- Out：页面布局与信息结构、文档内容、新依赖、IPE 自身 UI（modal、工具盒）。

## Decisions

1. 文档站的配色、圆角、字体读 IPE 的令牌：`--vp-c-*` 等写成 `var(--ipe-*, <modal 默认值>)`，声明在 `body` 上；`.dark body` 给出深色默认值。文档站只读 `--ipe-*`，从不声明它们。
   Why：站内的 IPE 演示一旦装了覆盖 `--ipe-*` 的皮肤，文档站会跟着一起变；IPE 加载前由 fallback 兜底，而 fallback 和 modal 的默认值相同，所以加载前后没有闪变。皮肤和 IPE 的深色模式都写在 `body` 上（`[data-ipe-theme]`），只有声明在 `body` 或更深一层的变量才读得到它们。
2. 深色模式由 VitePress 主导：演示通过 `registerSiteThemeAdapter` 注册一个 VitePress 适配器（`html.dark`），并用 `preferences.setDefaults('theme', { theme: 'site' })` 让 IPE 默认跟随站点。用户在 IPE 里手动选浅色或深色时，文档站的配色会跟着 IPE 走，代码高亮和灰阶仍跟随 VitePress。
3. 积木语言：stamp 厚边（实心底部投影，本色 65% 混黑或 border 色做边）只给能点的元素（按钮、搜索框、上下页导航），按下时下沉 stamp 深度；代码块、提示块、信息卡片、下拉菜单、导航当前项等不可点或非按钮的表面保持平的。圆角统一用圆润档（按钮 999px，卡片 / 块 12px 级）。
   Why：厚边暗示「可以按」，静态表面带厚边会误导点击。
4. 标题与按钮用 `--ipe-font-display`（圆体字栈，只有拉丁字形是圆体），正文用 `--ipe-font-body`，代码用 `--ipe-font-code`。
   Why：圆体 CJK 字体缺字，同一标题混排两种中文字体会显得破碎；正文改用 IPE 的系统字栈，皮肤换字体时正文才会跟着换，IPE 加载前后也不会因字体切换而跳动。
5. 首页整页铺积木底板圆点纹（同 registry.ipe.wiki）；文档页（含侧栏）统一用纯色背景，侧栏与正文同色。hero 名称去掉渐变，改实心品牌色；hero 图不加任何背景（logo 自带 stamp 投影）。
   Why：圆点纹在长文阅读区会干扰视线；侧栏另一种底色会在宽屏上把页面切成左右两半。
6. 样式只用 CSS 变量覆盖加选择器覆盖，放在主题的独立样式文件里，不 fork VitePress 组件。
7. `PluginRegistryList` 读 `https://registry.ipe.wiki/registry.v2.json`，卡片显示名称、版本、描述、作者、分类、已审核标记，用积木卡片样式；页首给出 registry.ipe.wiki 的链接。
   Rejected：iframe 内嵌 registry.ipe.wiki——跨域无法自适应高度、主题不跟随文档站切换、与正文重复页头页脚。

8. 代码块标题与语言图标由站内的轻量 markdown-it 插件提供（独立带标题代码块加标题栏，标题与代码组标签带 `data-lang`），图标按代码块语言取，不看标题文字；图标用 Tabler（MIT），MediaWiki 用站内 logo。移除 `vitepress-plugin-group-icons`。
   Why：该插件按标题关键字猜图标，「MediaWiki:Gadget-IPE-NEXT.js」被配上了 Next.js 的 logo；站内只用到 js、ts、json、css、wiki 几种语言，不需要完整的图标库。

## Acceptance

- 首页、普通文档页、第三方插件页在浅色和深色下都呈积木风，380px 宽无横向滚动。
- 按钮、功能卡、上下页导航按下有下沉反馈；键盘焦点可见。
- 在演示里装上 IPE 1977（april-fool-2021）或 WikiPlus（april-fool-2024）皮肤，或在 IPE 首选项里切换浅色 / 深色，文档站配色、圆角、字体随之改变；卸载后复原；默认情况下 VitePress 的深浅切换会带着 IPE 一起切。
- 第三方插件页列出 v2 注册表的插件（当前 10 个）。
- `pnpm website:build` 通过。
