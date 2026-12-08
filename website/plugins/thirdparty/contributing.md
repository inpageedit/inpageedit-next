---
title: 贡献插件
---

# 贡献你的插件

写了一个超酷的 InPageEdit 插件？别藏着掖着，来官方注册表上架吧！让全世界的 wiki 编辑者都能享受你的创作。

## 官方插件注册表仓库

:point_right: [**inpageedit/plugin-registry**](https://github.com/inpageedit/plugin-registry)

这是 InPageEdit 官方维护的插件注册表仓库。所有在[插件商店](/plugins/official/plugin-store)中默认可见的第三方插件，都来自这里。

::: tip 不想进 monorepo？
插件也可以放在你自己的仓库里开发，以 npm 包发布：包名用 `ipe-plugin-*`、`keywords` 包含 `ipe-plugin`，官方索引会定时收录。见[用 `@inpageedit/vite-plugin` 开发并发布到 npm](/development/migration-1.0#vite-plugin)。
:::

## 上架流程

整个过程比你想象的要简单——我们甚至准备了脚手架帮你生成模板：

### 1. Clone 仓库

```bash
git clone https://github.com/inpageedit/plugin-registry.git
cd plugin-registry
pnpm install
```

### 2. 创建新插件

```bash
pnpm run new
```

跟着提示输入插件名称、描述等信息，脚手架会在 `packages/` 下生成一个完整的插件模板，包含：

- `src/index.ts` — 插件入口
- `vite.config.ts` — 构建配置
- `package.json` — 元数据和 `$ipe` 配置

### 3. 编写插件代码

在 `packages/你的插件名/src/` 下尽情发挥。如果你对插件开发还不太熟悉，可以参考[插件开发指南](/development/plugins-101/1.first-plugin)。插件入口的顶层不要 import 浏览器专属的东西，这样它也能在 Node.js 中使用。

### 4. 本地调试

```bash
pnpm dev
```

开发服务器会在 `http://localhost:1029/` 启动。你可以在插件商店的「插件源（高级）」中添加 `http://localhost:1029/registry.v2.json`，实时预览你的插件效果。修改代码后刷新即可生效，无需重启。InPageEdit 1.0 只读取 v2 格式的注册表，格式说明见[自建插件注册表](./self-hosted.md)和 [registry v2 字段参考](/development/migration-1.0#registry-v2-fields)。

### 5. 提交 PR

确认一切正常后，向仓库提交 Pull Request。维护团队审核通过后，你的插件就会出现在官方注册表中。

::: tip 小贴士

- 项目内置了 VS Code 的 JSON Schema 支持，编辑 `package.json` 时 `$ipe` 字段会有智能提示
- `$ipe.dev_loader` 可以单独指定开发环境的入口文件，避免路径猜测问题
- 详细的配置说明和字段文档请参考[仓库 README](https://github.com/inpageedit/plugin-registry#readme)
  :::

## 插件配置参考

每个插件的 `package.json` 中需要包含 `$ipe` 字段：

```json
{
  "name": "inpageedit-plugin-awesome",
  "version": "1.0.0",
  "description": "An awesome plugin",
  "author": "your-name",
  "license": "MIT",
  "peerDependencies": {
    "@inpageedit/core": "^1.0.0-alpha.0"
  },
  "$ipe": {
    "name": "My Awesome Plugin",
    "description": "Does awesome things",
    "categories": ["editor"],
    "loader": {
      "kind": "module",
      "entry": "dist/index.mjs",
      "styles": ["dist/style.css"],
      "main_export": "default"
    }
  }
}
```

加载方式 (`loader.kind`) 支持以下几种：

| Kind       | Description                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------ |
| `module`   | ES module; its default export (or `main_export`) is the plugin: a function, an object or a class |
| `umd`      | UMD bundle, auto-registers on load                                                               |
| `autoload` | Script that runs immediately on load                                                             |
| `styles`   | CSS-only package, no JavaScript                                                                  |

完整的 Schema 定义: [ipe-package.schema.v1.json](https://registry.ipe.wiki/ipe-package.schema.v1.json)

## 声明兼容的版本

插件依赖的 IPE 版本和其他插件，写在 `package.json` 的 `peerDependencies` 中：

```json
{
  "name": "inpageedit-plugin-awesome",
  "peerDependencies": {
    "@inpageedit/core": "^1.0.0-alpha.0",
    "inpageedit-plugin-foo": "^2.1.0"
  }
}
```

- `@inpageedit/core`、`@inpageedit/engine`：对 IPE 本体的版本要求。core 内含同版本的 engine，所以两者都会与用户正在运行的 IPE 版本比较。只使用 engine 提供的能力（逻辑服务、偏好、i18n 等）时写 `@inpageedit/engine`，用到浏览器层（工具盒、弹窗、`ctx.mount` 等）时写 `@inpageedit/core`。
- 其他插件：按它们 `package.json` 里的 `name` 引用。不在任何已知注册表中的包名会被忽略。
- 版本范围的语义与 npm 相同。注意 `^1.0.0` **不匹配** `1.0.0-alpha.0` 这样的预发布版本；如果你的插件要在 IPE 的预发布版本上运行，请写成 `^1.0.0-alpha.0`。

注册表构建时会把 `package.json` 的 `name` 写入 `package_name` 字段，把 `peerDependencies` 原样写入 `peer_dependencies` 字段。插件商店在安装和每次加载时检查这些约束：不满足的插件不会被加载，并在商店中显示原因。插件商店不会自动寻找兼容的旧版本，也不会自动安装被依赖的插件。

### 兼容性约定 {#compatibility}

- **IPE 在同一个大版本内保持兼容**：`@inpageedit/engine` 和 `@inpageedit/core` 的公开 API（服务、偏好、事件、slots）遵守 semver，1.x 的后续版本不会破坏为 1.0 写的插件。所以写 `^1.0.0` 就能覆盖整个 1.x；只有用到了较新版本才加入的能力时，才需要提高下限（例如 `^1.3.0`）。
- **预发布期间例外**：`1.0.0-alpha.*`、`-beta.*` 之间的 API 仍可能调整。在预发布版上发布的插件，请跟随 IPE 的预发布版本更新并重新测试。
- **IPE 的大版本升级会让插件停用**：2.0 发布后，声明 `^1.x` 的插件会显示为不兼容，直到作者发布适配版本。这是有意的：不兼容的插件被载入会直接报错，还可能影响其他功能。
- **每个插件只有一个当前版本**：插件商店总是读取注册表中列出的版本（npm 插件为跟随范围内的最新版），不兼容时停用，不会回退到旧版本。自托管（`files` 来源）的插件在注册表中只保留一个版本，更新后旧版本即不再提供；需要让用户停留在旧版本的插件，请以 npm 包发布。
