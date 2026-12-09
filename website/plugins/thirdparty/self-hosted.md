---
title: 自建注册表
---

# 自建插件注册表

除了使用官方注册表之外，你完全可以搭建自己的插件注册表，为你的 wiki 社区提供定制化的插件源。

## 注册表格式

插件注册表本质上是一个 registry v2 格式的 JSON 文件（InPageEdit 1.0 只读取 v2）。你只需要把这个 JSON 文件托管在任何可以通过 HTTP(S) 访问的地方即可，习惯上命名为 `registry.v2.json`。

一个最小的注册表示例，包含两种来源的插件：

```json
{
  "manifest_version": 2,
  "name": "My Wiki Plugins",
  "base_url": "./",
  "packages": [
    {
      "id": "my-plugin",
      "name": "My Plugin",
      "version": "1.0.0",
      "description": "A custom plugin for our wiki",
      "package_name": "my-wiki-plugin",
      "peer_dependencies": {
        "@inpageedit/core": "^1.0.0-alpha.0"
      },
      "source": {
        "type": "files",
        "loader": {
          "kind": "module",
          "entry": "my-plugin/dist/index.js",
          "styles": ["my-plugin/dist/style.css"]
        }
      }
    },
    {
      "id": "ipe-plugin-hello",
      "name": "Hello",
      "version": "1.1.0",
      "description": "Adds an H button to the toolbox",
      "package_name": "ipe-plugin-hello",
      "peer_dependencies": {
        "@inpageedit/core": "^1.0.0-alpha.0"
      },
      "source": {
        "type": "npm",
        "package": "ipe-plugin-hello",
        "manifest": {
          "entry": "dist/index.js",
          "styles": ["dist/style.css"]
        }
      }
    }
  ]
}
```

顶层字段：

| Field              | Description                                               |
| ------------------ | --------------------------------------------------------- |
| `manifest_version` | 固定为 `2`                                                |
| `name`             | 注册表的显示名称                                          |
| `base_url`         | 自托管文件的基础 URL，相对注册表文件的地址解析，默认 `./` |
| `homepage`         | 可选。必须与注册表文件同源，否则插件市场会显示警告        |
| `packages`         | 插件列表数组                                              |

每个插件条目的 `source` 决定从哪里加载：

- **`files`（自托管文件）**：插件文件和注册表放在一起。`loader.entry` 和 `loader.styles` 相对 `base_url` 解析。`loader.kind` 可选 `module`（ES module，默认导出插件，或用 `main_export` 指定导出名）、`umd`、`autoload`、`styles`（纯 CSS）。
- **`npm`（npm 包）**：`package` 是包名，`manifest` 是该版本 `package.json#$ipe` 的快照（`entry`、`styles`），只用于展示。用户安装时记录版本范围 `^<version>`，之后自动跟随同一大版本内的新版本，文件从 npm CDN 读取。

可选字段 `package_name` 和 `peer_dependencies` 用于兼容性检查：

| Field               | Description                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `package_name`      | 插件的 npm 包名（`package.json` 的 `name`），其他插件在 `peer_dependencies` 中用它引用这个插件                |
| `peer_dependencies` | 插件 `package.json` 的 `peerDependencies`：对 `@inpageedit/core`、`@inpageedit/engine` 及其他插件包的版本要求 |

插件市场在安装和加载时检查 `peer_dependencies`，不满足时不加载该插件并显示原因。详见[声明兼容的版本](./contributing.md#声明兼容的版本)。

条目还可以带 `verified`（精选）、`insecure`（不安全，安装前要求确认）、`deprecated`、`category` 等标记。从 v1 注册表迁移，以及完整的字段说明，见开发者迁移指南的 [registry v2 字段参考](/development/migration-1.0#registry-v2-fields)。

## 使用自建注册表

在插件市场底部展开「插件源（高级）」，添加你的注册表 JSON 地址即可。用户可以同时使用多个注册表。

## :warning: 安全警告

::: danger 请务必阅读
InPageEdit 的第三方插件是 **在 wiki 页面环境中直接执行的 JavaScript 脚本**，它们没有任何沙箱隔离或权限限制。

这意味着一个插件可以：

- 读写当前页面的任何内容
- 以当前登录用户的身份调用 MediaWiki API（编辑页面、删除页面、封禁用户......）
- 访问 cookie、localStorage 等浏览器存储
- 向任意外部服务器发送数据

**在向你的 InPageEdit 添加第三方注册表时，请确保你信任该注册表的维护者。** 安装来路不明的插件，就像运行来路不明的用户脚本一样——后果可能很严重。

官方注册表中的插件经过维护团队审核，但自建注册表的安全性完全取决于你自己。
:::

## 建议的安全实践

- **代码审查**：在上架插件前，仔细审查插件的源代码
- **限制访问**：如果注册表仅供特定社区使用，考虑通过网络层限制访问
- **版本锁定**：npm 来源的插件会自动跟随同一大版本内的新版本；需要锁定时改用自托管文件，审查后再更新
- **使用 HTTPS**：确保注册表通过 HTTPS 提供服务，防止中间人篡改
