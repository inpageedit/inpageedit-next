---
title: The Art of IPE
---

# The Art of IPE

这是 InPageEdit 的设计理念与代码品味：写核心代码、写插件、审查 PR 时都以它为准。每条规则后面的 PR 编号是它的出处，点开能看到当时的取舍。

[#129]: https://github.com/inpageedit/inpageedit-next/issues/129
[#143]: https://github.com/inpageedit/inpageedit-next/issues/143
[#145]: https://github.com/inpageedit/inpageedit-next/issues/145
[#146]: https://github.com/inpageedit/inpageedit-next/issues/146
[#147]: https://github.com/inpageedit/inpageedit-next/issues/147
[#148]: https://github.com/inpageedit/inpageedit-next/issues/148
[#149]: https://github.com/inpageedit/inpageedit-next/issues/149
[#150]: https://github.com/inpageedit/inpageedit-next/issues/150
[#152]: https://github.com/inpageedit/inpageedit-next/issues/152
[#154]: https://github.com/inpageedit/inpageedit-next/issues/154
[#160]: https://github.com/inpageedit/inpageedit-next/issues/160
[#161]: https://github.com/inpageedit/inpageedit-next/issues/161
[#162]: https://github.com/inpageedit/inpageedit-next/issues/162
[#164]: https://github.com/inpageedit/inpageedit-next/issues/164
[#165]: https://github.com/inpageedit/inpageedit-next/issues/165
[#167]: https://github.com/inpageedit/inpageedit-next/issues/167
[#168]: https://github.com/inpageedit/inpageedit-next/issues/168

## 公平使用 API

IPE 跑在别人的 wiki 上，每个请求都是我们加给对方服务器的负担。

- **只请求要展示的数据。** 取页面只要基本信息和修订，不顺手带上模板、图片、页面图片「以备不时之需」（[#165]）。
- **次要数据懒加载。** 选项卡或面板打开时才请求，不在窗口打开时就请求。
- **长列表用游标分页，页大小对齐服务器一次能完成的量。** 涉及缩略图时一页 50 个文件，MediaWiki 一次最多缩放 50 张（[#164]）。用户要翻看的列表不用 `limit=max` 一次拉完。
- **正确处理 `continue`。** generator 批次读到 `batchcomplete` 为止，只跟进需要的 prop 续查，把 generator 的游标交给下一页；看当前版本时不顺着 `iistart` 翻上传历史（[#164]）。
- **次要功能不用重型接口。** 不为一个辅助功能整页 `action=parse`（[#147]）。
- **一次能办完的不发两次；已有的数据不再查；不轮询。**
- **只为监听器准备的数据，不能改变官方请求。** 为钩子多传的参数（例如旧版本的修订号）不应让官方实现多发请求或换一种查法（[#167]）。
- **文档示例同样适用。** 示例里教人用重型接口时，要写明代价（[#167]）。

## 与 MediaWiki 一致

- **默认采用 MediaWiki 在同样场景下的行为。** 编辑旧版本时，使用情况显示的是当前版本的（[#147]）；快速移动默认移动讨论页和子页面（[#129]）。要偏离，先说服维护者。
- **优先用 MediaWiki 自己的机制和消息**，不另起一套平行实现。

## 依赖方向

```mermaid
flowchart BT
    Third["第三方插件<br/>商店插件（官方的也算）"] --> Builtin["内置插件<br/>core 的官方功能"]
    Builtin --> UI["UI<br/>core 的界面与服务"]
    UI --> Engine["编排引擎<br/>@inpageedit/engine"]
    Engine --> Ops["领域操作<br/>engine utils，日后迁往 @wiki-saikou/ops"]
    Ops --> Client["API 客户端<br/>wiki-saikou"]
    Client --> Fetch["请求库<br/>fexios"]
```

箭头指向被依赖的一方。

每一层只使用下层，对上层一无所知。任何指向上层的引用、调用或认知都是问题：领域操作读 IPE 的偏好、engine 碰 DOM、core UI 认识某个具体功能、内置插件认识某个商店插件。

官方商店插件也是第三方插件：只用任何第三方插件都能用的公开扩展点，不碰 core 的内部实现。

## core 的范围

- **core 只放普通编辑者能做的事**：编辑、预览、差异、移动、重定向、上传、使用情况。需要提权的操作（删除、保护、封禁、合并历史、批量回退）放进官方插件商店，快速删除就是这样。core 里新增这类操作，或者把它内嵌进某个 core 功能，都要挪到商店（[#143]）。
- **core 不点名任何商店插件**，连可选的 `ctx.inject` 都不用。需要时暴露扩展点（带 `slots` 的事件、钩子），由插件自己挂上来：快速删除往 core 的对话框里加按钮，而不是 core 提供「装了就能删除」（[#143] 的 `quick-redirect-ui/conflict`）。

## 扩展点

- **拦截钩子用 `ctx.serial` 触发。** payload 携带参数；涉及数据和动作的，还携带执行函数（`load`、`submit`）。监听器替换它就是接管，包一层就是在官方结果上加工，不动它就走官方实现。修改 payload 改变行为；返回 `true` 或字符串表示中止。没有「返回一个新对象来替换」的语义（[#167]、[#168]）。
- **扩展别的插件是扩展方自己的事。** 插件 A 要往插件 B 里加选项卡或按钮，由 A 去 inject B，或监听 B 的事件，再往 B 的插槽里填。B 只提供插槽，不知道也不关心谁来填，代码里不出现扩展方的名字。quick-usage 就是这样扩展快速编辑的。
- **官方选项卡、工具盒按钮等有序项的排序值间隔 10**，方便插件插到中间；保持这个间隔（[#150]）。
- **重复注册（例如同名选项卡）按设计抛错**，不改成静默覆盖。

## 公开 API

- **每个新的公开方法、选项、事件都是永久的。** 只有 core 自己的界面用得到的，留在内部（[#150]、[#152]）。
- **发布冻结期内只做加法。** 删除选项、收窄类型、改变事件 payload 的形状都是破坏性变更（[#143]）。
- **改公开 API 的 PR，同时更新** `packages/core/skills/` 和文档站的 API 参考；对已有插件可见的行为变化，在迁移对照表里加一行。

## 分层与归属

- **engine 是环境无关的逻辑。** 通用的 MediaWiki 领域逻辑（续查、页面列表、批量获取）写成 engine `utils/` 里的纯函数，形状对齐 `@wiki-saikou/ops`，由功能服务调用（[#164] 的 `queryBatch`，[#165] 的 `pageTemplates`、`pageImages`）。
- **core 管自己的布局。** 适配替换掉 textarea 的编辑器（CodeMirror、WikiEditor）写在 core 的 CSS 里，不让每个编辑器插件去复制 core 的内部类名（[#161]、[#162]）。
- **只关乎界面的事留在 core**，engine 不为它加选项（[#152]）。

## 体量与品味

- **用最小的改动消除根因。** 先判断问题出在哪：[#145] 的根因是「图集一次请求所有文件」，不是「批次重复要去重」。再拿 PR 的体量和它真正需要的改动比：[#152] 的核心修复约 5 行，PR 却有 +194 行。
- **不为单个文件名、单个站点、单个浏览器写特例**，除非平台逼不得已；优先通用机制（[#160]）。
- **不防御 API 不会返回的输入**（[#148]）。
- **改了界面的 PR 要附截图**，改动前后各一张。也可以发在群里，或由审查者在那个分支上截图；总之维护者亲眼看过才能合并。
- **一个 PR 只做一件事。** 无关改动、有独立发版节奏的其他包（CLI、modal）拆出去（[#146]）。
- **不加没人要的选项、兜底和兼容层。**
- **注释写现在成立的约束和「不要改成什么」**，不写历史、不写日期。

## 测试

- **单元测试不发真实网络请求**，所有请求都要 mock（[#150]）。
- **测试守护的是 bug 或契约**：坏掉的代码会让它失败。不断言常量、翻译文案、完整的查询字符串或默认参数列表（[#146]、[#150]）。
- **回归测试在修复前必须失败、修复后通过**，要实际跑一遍确认。
- 界面测试只在必要时写，逻辑层写测试。测试名用英文。
- **包里跑不到的测试文件**（没有脚本、不在 CI、不在 tsconfig 里）等于没有（[#146]）。

## 容易出错的地方

- **Solid 2**：组件创建期间不同步写 signal（图集曾因此渲染为空，[#164]）；不在 ref 回调里 `onCleanup`；ref 是函数。
- **布局改动**：三种快速编辑布局都要看（限高的浮动窗口、手动调过大小的窗口、手机全屏），以及编辑器被 CodeMirror、WikiEditor 包裹时的情况。新规则的**选择器优先级**会不会盖过手机布局的规则，要编译出 CSS 核对（[#162]）。
  - MediaWiki 的 CodeMirror 6：`.ext-codemirror-wrapper` 里包着 textarea 和 `.cm-editor`。
  - 商店的 CodeMirror 插件：`.cm-editor` 直接放在 textarea 旁边。
  - WikiEditor：textarea 或编辑器在 `.wikiEditor-ui > .wikiEditor-ui-view > .wikiEditor-ui-left > .wikiEditor-ui-bottom > .wikiEditor-ui-text` 里，上方是工具栏。
- **覆盖、删除等破坏性操作**：确认要绑定到用户确认的那个目标，目标变了就重新确认（[#149]）。
- **i18n**：`en.json` 是源文件。`en`、`zh-hans`、`zh-hant` 是一等公民，新增或修改字符串时三者同步更新；其他语言和地区变体（`ja`、`zh-hk`、`zh-tw`…）欢迎贡献，照收，但不保证跟上新增的字符串，缺的回退到上一级语言。翻译文本里不放代码。

## 文档示例

- **页面明确让读者贴进 `common.js` 或 gadget 的代码片段，写成 ES5**：`var`、`function`、`x = x || []`，不用箭头函数、`const`、解构、`?.`、`??`、`||=`；同一个片段只用一种写法。旧版 ResourceLoader 会拒绝更新的语法。
- **其余示例保持现代写法**：开发者文档、TypeScript、经过打包的插件代码、示意性的片段（[#154]）。
