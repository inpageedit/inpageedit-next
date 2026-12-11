---
title: 官方注册表的插件
---

# 官方注册表的插件

[官方注册表](https://registry.ipe.wiki/)是插件市场默认的插件来源。它由 [inpageedit/plugin-registry](https://github.com/inpageedit/plugin-registry) 仓库构建，收录的插件都经过维护团队审核，有官方编写的，也有社区贡献的。

## 安装

打开设置面板的「插件市场」分页，搜索插件名，点击安装。安装的插件在每次加载 IPE 时自动加载，详见[插件市场](../official/market.md)。

## 插件列表

<PluginRegistryList />

## 其他来源

站点或社区可以维护自己的注册表。在插件市场底部的「插件源（高级）」中填入它的地址，就能安装其中的插件。

::: warning 只添加你信任的来源
插件代码以你的账号权限运行：它能以你的身份编辑页面，也能读取你在这个 wiki 上能看到的一切。第三方注册表的插件没有经过官方审核。
:::

想把自己的插件放进来，见[上架官方注册表](./contributing.md)；想维护自己的注册表，见[自建注册表](./self-hosted.md)。
