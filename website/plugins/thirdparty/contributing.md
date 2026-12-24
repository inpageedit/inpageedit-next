---
title: 上架官方注册表
---

# 上架官方注册表

[官方注册表](./index.md)里的插件出现在每个 IPE 用户的插件市场中。上架的方式是把插件提交到 [inpageedit/plugin-registry](https://github.com/inpageedit/plugin-registry) 仓库：每个插件是仓库 `packages/` 下的一个目录，合并后由仓库自动构建、发布到 `registry.ipe.wiki`。

::: tip 不想放进这个仓库？
插件也可以放在你自己的仓库里，以 npm 包发布，再列进你自己的注册表。官方注册表只收录这个仓库构建的插件，不收录外部的 npm 包。见[用 `@inpageedit/vite-plugin` 开发并发布到 npm](/development/migration-1.0#vite-plugin) 和[自建注册表](./self-hosted.md)。
:::

## 流程

1. **创建插件。** clone 仓库，`pnpm install` 后运行 `pnpm run new`，按提示填写信息，脚手架在 `packages/` 下生成 `ipe-plugin-<name>` 模板。

   ```bash
   git clone https://github.com/inpageedit/plugin-registry.git
   cd plugin-registry
   pnpm install
   pnpm run new
   ```

   目录名就是插件在注册表中的永久 id，用户的安装记录也按它保存。发布后不要改目录名，否则已安装的用户会悄悄失去这个插件；显示名和包名可以随时改。

2. **编写插件。** 入口 `export default` 一个插件（函数、对象或类），写法见[插件开发手把手](/development/plugins-101/1.first-plugin)。从 `@inpageedit/core` 只用 `import type`：值导入会把整个 core 打进插件。界面文字放在插件的 `src/locales/*.json` 中，至少提供 `en` 和 `zh-hans`。

3. **本地调试。** 运行 `pnpm dev`，在插件市场的「插件源（高级）」中添加 `http://localhost:1029/registry.v2.json`，就能在任意装有 IPE 1.0 的 wiki 上安装、测试本地的插件。改完代码刷新页面即可。

4. **填写 `package.json`。** `$ipe` 字段描述插件怎样加载，`peerDependencies` 声明兼容的 IPE 版本（见[下文](#声明兼容的版本)）。字段说明见[仓库 README](https://github.com/inpageedit/plugin-registry#插件配置)，在 VS Code 中编辑时有 JSON Schema 提示。
   - `$ipe.categories`：分类，可以写多个，插件会出现在每个分类的筛选中。插件市场认识 `editor`、`toolbox`、`administration`、`theme`（纯外观的主题插件用它，`skin` 同义）、`language-pack`（语言包）、`fun`。
   - `$ipe.i18n`：名称和描述的翻译，按语言代码，例如 `{ "zh-hans": { "name": "快速巡查", "description": "……" } }`。没有对应语言时显示 `package.json` 的 `name` 和 `description`。

5. **提交 PR。** `pnpm run build` 通过后向仓库提交 Pull Request。

## 审核看什么

审核只看一条：**没有恶意。** 不偷数据，不做用户没有要求的编辑，不破坏 wiki 或用户的设置。

代码写得怎样不是门槛：纯 JavaScript、没有类型、写法不够地道都没关系，整活插件也会视情况收录。审核时我们可能会给出改进建议，但不要求照改。

[The Art of IPE](/development/art-of-ipe) 是 IPE 对自己的要求，写插件时可以参考，不是上架的条件。

## 声明兼容的版本

插件依赖的 IPE 版本和其他插件，写在 `package.json` 的 `peerDependencies` 中：

```json
{
  "name": "ipe-plugin-awesome",
  "peerDependencies": {
    "@inpageedit/core": "^1.0.0-alpha.0",
    "ipe-plugin-foo": "^2.1.0"
  }
}
```

- `@inpageedit/core`、`@inpageedit/engine`：对 IPE 本体的版本要求。core 内含同版本的 engine，所以两者都会与用户正在运行的 IPE 版本比较。只使用 engine 提供的能力（逻辑服务、偏好、i18n 等）时写 `@inpageedit/engine`，用到浏览器层（工具盒、弹窗、`ctx.mount` 等）时写 `@inpageedit/core`。
- 其他插件：按它们 `package.json` 里的 `name` 引用。不在任何已知注册表中的包名会被忽略。
- 版本范围的语义与 npm 相同。注意 `^1.0.0` **不匹配** `1.0.0-alpha.0` 这样的预发布版本；如果你的插件要在 IPE 的预发布版本上运行，请写成 `^1.0.0-alpha.0`。

注册表构建时会把 `package.json` 的 `name` 写入 `package_name` 字段，把 `peerDependencies` 原样写入 `peer_dependencies` 字段。插件市场在安装和每次加载时检查这些约束：不满足的插件不会被加载，并在插件市场中显示原因。插件市场不会自动寻找兼容的旧版本，也不会自动安装被依赖的插件。

### 兼容性约定 {#compatibility}

- **IPE 在同一个大版本内保持兼容**：`@inpageedit/engine` 和 `@inpageedit/core` 的公开 API（服务、偏好、事件、slots）遵守 semver，1.x 的后续版本不会破坏为 1.0 写的插件。所以写 `^1.0.0` 就能覆盖整个 1.x；只有用到了较新版本才加入的能力时，才需要提高下限（例如 `^1.3.0`）。
- **预发布版例外**：IPE 预发布版（`-alpha.*`、`-beta.*`、`-rc.*`）新加入的 API 在正式发布前仍可能调整。依赖这些 API 的插件，请跟随 IPE 的预发布版本更新并重新测试。
- **IPE 的大版本升级会让插件停用**：2.0 发布后，声明 `^1.x` 的插件会显示为不兼容，直到作者发布适配版本。这是有意的：不兼容的插件被载入会直接报错，还可能影响其他功能。
- **每个插件只有一个当前版本**：插件市场总是读取注册表中列出的版本（npm 插件为跟随范围内的最新版），不兼容时停用，不会回退到旧版本。自托管（`files` 来源）的插件在注册表中只保留一个版本，更新后旧版本即不再提供；需要让用户停留在旧版本的插件，请以 npm 包发布。
