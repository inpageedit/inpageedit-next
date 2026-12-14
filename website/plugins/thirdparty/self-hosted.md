---
title: 自建注册表
---

# 自建注册表

站点或社区可以维护自己的插件注册表，收录官方注册表之外的插件：本站专用的工具、还没上架的插件、你自己发布的 npm 包。用户在插件市场里添加注册表的地址后，就能安装其中的插件。

## 注册表文件

注册表是一个 JSON 文件，习惯命名为 `registry.v2.json`，放在任何能通过 HTTPS 访问的地方。InPageEdit 1.0 只读取 v2 格式。

下面的注册表列了两个插件，分别来自两种来源：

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

- **`files`（自托管）**：插件文件和注册表放在一起，`loader.entry`、`loader.styles` 相对 `base_url` 解析，`base_url` 本身相对注册表文件的地址解析。
- **`npm`**：从 npm 加载。`manifest` 是该版本 `package.json#$ipe` 的快照，只用于展示。用户安装时记下版本范围 `^<version>`，之后自动跟随同一大版本内的新版本。

`id` 是插件在注册表中的永久标识，用户的安装记录按「注册表地址 + id」保存，发布后不要改。`package_name` 和 `peer_dependencies` 用于兼容性检查，见[声明兼容的版本](./contributing.md#声明兼容的版本)。条目还可以带 `verified`、`insecure`（安装前要求用户确认）、`deprecated` 等标记，以及分类 `categories` 和名称、描述的翻译 `i18n`。全部字段见 [registry v2 字段参考](/development/migration-1.0#registry-v2-fields)。

不想手写？fork [inpageedit/plugin-registry](https://github.com/inpageedit/plugin-registry)，它会从 `packages/` 下的插件构建出注册表和插件文件，fork 时要注意的地方见仓库 README。

## 让用户使用

用户在插件市场底部的「插件源（高级）」中添加注册表的地址。可以同时使用多个注册表，注册表会缓存一天。

注册表的 `homepage` 与注册表文件不同源时，插件市场会提示用户：这个主页可能不属于注册表的维护者。

## 安全

::: danger 插件没有沙箱
插件是直接在 wiki 页面中执行的 JavaScript。它能以当前用户的身份调用 MediaWiki API（编辑、删除、封禁，取决于用户的权限），读写页面和浏览器存储，向任何服务器发送数据。
:::

所以作为注册表的维护者：

- 收录插件前审查它的源码，更新时也一样。
- 用 HTTPS 提供注册表和插件文件，防止中间人篡改。
- npm 来源的插件会自动跟随同一大版本的新版本，新版本不经过你的审查；需要逐版审查的插件，改用自托管文件。
- 发现有问题的插件时，用 `insecure` 标记它，或从注册表中移除。
