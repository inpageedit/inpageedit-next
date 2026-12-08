# IPE 1.0 界面统一与样式隔离

## 目标

IPE 现有界面是能用的默认样式：两套并行的 CSS 变量（`--ipe-modal-*`、`--color-*`），主色不一致，类名一部分没有命名空间，没有任何防御层，wiki 皮肤和站点 CSS 会改写 IPE 的按钮和输入框。暗色模式下有看不清的提示框，下拉框是原生样式。1.0 给 IPE 一套统一、专业、带一点 IPE 特色的视觉语言，并让它不受宿主站点样式影响，同时为自定义主题和插件复用打好基础。

## 范围

- 包含：设计变量（颜色、字体、圆角、阴影、间距）合成一套；按钮、输入框、下拉框、勾选框、开关、分段选择、标签、提示框、toast、弹窗外壳、卡片的统一样式；core 所有界面换用这套样式；CSS 命名空间与隔离；主题基于 CSS 变量；`src/ui/` 整理为基础组件；编辑字体偏好作用于所有显示 wikitext 的界面；扩展点地图文档。
- 不包含：各功能弹窗的布局重排；toolbox 的外形和配色；主题插件的注册接口；通过 ctx 向插件暴露组件（归共享运行时 spec）；跟随 Codex 皮肤变量的主题。

## 决定

1. 设计原则：默认与原生 MediaWiki 一致；优先提供扩展点（事件、slot）而不是把行为写死在控件里；`ipe-*` 样式类名和 CSS 变量是公开契约。
   Why: 用户拿 IPE 和原生编辑器比（#36 的章节摘要、#62 的 diff 编辑字体），原生有而 IPE 没有就被视为缺陷；插件作者想改一点行为却找不到介入点（#36），想让插件和 IPE 外观一致（#18）。

2. 视觉：IPE 自己的风格，精修。主色取 logo 蓝：亮色按钮底 `#155ee8`、链接 `#0050d8`、浅底 `#e8f1ff`；暗色主色 `#6ea2ff`、按钮字 `#0b1530`、浅底 `#1d2d52`。中性色为冷灰（亮：背景 `#ffffff`、次级面 `#f3f4f7`、边框 `#dde1e7`、正文 `#1d2129`、次要文字 `#5b6472`；暗：`#1d2027`、`#252932`、`#363b47`、`#e7e9ee`、`#a2a9b6`）。正文用系统字体，标题和按钮的拉丁字母用圆体字（`ui-rounded, 'SF Pro Rounded'`），中文用系统字体（圆体中文字库缺字，同一标题里混用两种字形很难看）。主按钮为胶囊形，带 3px 实心偏移投影；弹窗和卡片带同款浅色投影；toolbox 的彩色圆点作点缀。toolbox 保持原样。设计稿：https://claude.ai/artifact/MSxWPz4qh7NfNmGVxvsZU9
   Why: 编辑工具要专业；圆体、实心投影、胶囊按钮、彩色圆点取自 logo 和 CLI 登录页，保留工具开发者的一点特色。纯 logo 蓝 `#1a6dff` 配白字对比度不到 4.5:1，按钮底和链接因此压深。

3. 设计变量：一套 `--ipe-*` 变量（如 `--ipe-color-primary`、`--ipe-color-surface`、`--ipe-color-border`、`--ipe-color-text`、`--ipe-color-muted`、`--ipe-color-success|warning|danger` 及其浅底、`--ipe-radius`、`--ipe-shadow`、`--ipe-shadow-stamp`、`--ipe-font-body|display|code`），取代 `--ipe-modal-*` 和 `--color-*`。modal 包只读这套变量。变量名写进文档，作为稳定 API。
   Why: 两套变量和不一致的主色是界面不统一的根源；变量是主题和站点覆盖的唯一入口。

4. 主题：基于 CSS 变量，亮色、暗色内置，由根容器上的 `data-ipe-theme` 切换。站点或用户改几个颜色时覆盖变量即可；整套主题由插件以 CSS 发布，写在 `[data-ipe-theme="<name>"]` 下。
   Why: 站点管理员能用 Common.css 直接覆盖；没有运行时开销。
   Rejected: CSS-in-JS — 生成的类名和注入方式让站点难以覆盖，增加运行时开销和体积，它解决的组件级隔离由命名空间和根容器重置解决。

5. 命名空间与命名：IPE 输出的所有类名以 `ipe-` 开头，用 kebab-case 和 BEM（`ipe-quick-edit__textarea`、`ipe-notice--warning`），状态类也带前缀（如 `ipe-is-active`）。插件商店的 `ipeps-*` 和已有的 `#ipe-*` id 保留。样式写 SCSS，不用 CSS Modules（生成的类名站点无法覆盖）；组件（TSX）用 PascalCase 命名。
   Why: `divider`、`field`、`item-*` 这类通用名会和皮肤、站点 CSS 撞上。`ipeps-*` 自 0.19 起供用户写自定义样式。
   modal 的 `sizeClass` 取值（如 `mediumToLarge`）是选项值，原样出现在 `ipe-modal-size--<sizeClass>` 中。

6. 隔离：IPE 的所有界面（弹窗、toast、toolbox、页内注入的按钮）挂在带 `ipe-ui` 类的根元素下。根元素上重置会继承的属性（字体、字号、行高、颜色、字间距、文字方向等），再由设计变量赋值；`.ipe-ui :where(button, input, select, textarea, a)` 重置外观，组件类在其上设样式。不使用 `@layer`。
   Why: 曾经发生过皮肤样式改写 IPE 按钮、界面很难看的事；`:where()` 不增加优先级，组件类可以干净覆盖它，而站点的元素选择器盖不过“根类 + 组件类”。站点样式不在任何 layer 里，会压过所有 layer 内的样式，`@layer` 会让 IPE 更容易被覆盖。
   Rejected: WebComponent / Shadow DOM — 隔离最彻底，但主题变量、站点有意覆盖、Solid 挂载都变得难用，以前尝试过并放弃。

7. 编辑字体偏好设置 `--ipe-font-code`，所有显示 wikitext 的界面（编辑框、diff、源码预览）都用它；diff 表格同时带原生的 `diff-editfont-<font>` 类。
   Why: 与原生一致（#62）。

8. 基础组件：`src/ui/` 整理为一套组件（按钮、图标、标签、提示框、表单项、分段选择、开关），core 各功能只用这套组件和 `ipe-*` 类，不再各写一份按钮或提示框样式。
   Why: 统一外观的前提是同一份实现；这套组件以后由共享运行时暴露给插件。
   Rejected: 单独发布 `@inpageedit/ui` 包 — 每个插件会各打包一份，体积翻倍、样式可能出现两个版本，解决不了共享。

9. 文档：开发文档补一页按“我想做……”组织的扩展点地图（如“给摘要加模板”“在编辑框上方加工具栏”“改 diff 的样式”），每条给出事件或 slot 和一个可运行的例子；列出公开的 CSS 变量和类名。
   Why: 1.0 已有 `quick-edit/before-load|loaded|before-submit`、快速编辑的 slot、`open()`/`createLink()` 的 `summary` 等扩展点，缺的是插件作者能找到它们。
   Rejected: 声明式 `data-ipe-*` 页面入口 — 使用 IPE 的读者是少数，这个元素对其他读者没有意义，还要模板作者为他们准备降级显示。

## 验收

- dev 页面在亮色和暗色下，快速编辑、diff、移动、重定向、预览、上传、设置面板、插件商店、toast 与设计稿的视觉语言一致；暗色下所有提示框文字清晰。
- 在 dev 页面注入一份“恶意皮肤”样式（全局 `button`、`input`、`select`、`a`、`body` 的字体颜色背景圆角，以及 `#content button`、`.mw-body a` 这类规则），IPE 界面截图与未注入时一致。
- core 的样式中没有 `--color-*` 和 `--ipe-modal-*` 变量，输出的类名都以 `ipe-` 开头（`ipeps-*` 除外）。
- 在 Common.css 里覆盖 `--ipe-color-primary`，IPE 所有主按钮、链接、选中态随之改变。
- 编辑字体设为等宽后，编辑框和 diff 都用等宽字体，diff 表格带 `diff-editfont-monospace`。
- 开发文档有扩展点地图页和 CSS 变量与类名列表。
