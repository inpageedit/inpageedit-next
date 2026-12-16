---
title: 设置持久化
---

# 设置持久化

InPageEdit 的设置保存在当前浏览器里。换了电脑、换了浏览器，或者清理了浏览器数据，设置就会回到默认值。下面三种办法可以把设置留住，按需选用。

## 备份到用户页

打开设置面板的「同步」分页，点「通过用户页面备份您的首选项」下的**备份**，设置会保存到你的一个用户子页面。在新设备上打开同一分页，点**恢复**即可。

想在不同 wiki 之间搬设置，用同一分页的**保存为文件**，再到另一个 wiki 上**从文件导入**。

## 写进个人 JS，固定下来

在「同步」分页点**生成锁定代码**，把弹出的代码粘贴到你的 `Special:MyPage/common.js`。之后在任何设备上打开这个 wiki，这些设置都会是同一个值。

生成的代码大致是这样，也可以照着手写：

```js [Special:MyPage/common.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(
  function PluginLockMyPreferences(ctx) {
    // 快速编辑：默认摘要、默认勾选小编辑
    ctx.preferences.lock('quickEdit', {
      summary: '[IPE-NEXT] 修正笔误',
      minor: true,
    })
    // 快速编辑窗口：关闭浮动窗口，点击遮罩不关闭
    ctx.preferences.lock('quickEditUI', {
      floatingWindow: false,
      outSideClose: false,
    })
    // 内置功能：不需要的功能直接关掉
    ctx.preferences.lock('loader', {
      quickMove: false,
      analytics: false,
    })
  }
)
```

- 这段代码放在加载 InPageEdit 的代码前面或后面都可以。
- 被锁定的设置在设置面板里显示为禁用，并注明来自脚本。想改的话，改 `common.js` 里的值；删掉整段代码即可解锁。
- 每个设置的名称，可以在设置面板里先改好，再点**生成锁定代码**查看。在插件市场里改过的功能开关和安装的插件也会一并生成：锁定的插件在任何设备上都会自动装上，市场中不能卸载。

## 站点默认值（管理员）

站点管理员可以在小工具里为所有用户设定默认值。和锁定不同，用户仍然可以在设置面板里改成自己喜欢的值：

```js [MediaWiki:Gadget-InPageEdit.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function SiteDefaults(ctx) {
  ctx.preferences.setDefaults('quickEdit', { summary: '[IPE-NEXT] 快速编辑' })
  ctx.preferences.setDefaults('loader', { analytics: false })
})
```

站点还可以给所有人预装插件市场里的插件，见[插件市场](/plugins/official/market#设置)。

## 从同一份远程 JSON 读取设置

可选：在 IPE-N 加载前，在个人 JS（Wikimedia 可用 Meta 的 `global.js`）中指定一个公开的 MediaWiki JSON 页，或直接提供一个 JSON URL。二者任选其一：

```js
window.__IPE_REMOTE_PREFERENCES__ = {
  apiUrl: 'https://meta.wikimedia.org/w/api.php',
  title: 'User:Example/ipe-prefs.json',
}
```

如果站点没有 Action API，或修订接口不允许匿名读，可改用指向公开 raw 页面或静态文件的 HTTPS URL：

```js
window.__IPE_REMOTE_PREFERENCES__ = { url: 'https://example.org/ipe-prefs.json' }
```

两个方式都要求来源公开，跨域时还须允许浏览器 CORS。MediaWiki 页的内容模型必须为 JSON；直接 URL 则不要求特定 MIME 类型，但正文必须是「命名空间.键」格式的 JSON，可直接复用 IPE 设置面板导出的文件；不识别的键会被忽略。若目标既禁止匿名 API 读取又禁止 raw 请求，需要把 JSON 发布在允许匿名跨域读取的地址。IPE 匿名跨站读取，不传凭据、不回写。只有受支持的内置编辑和界面设置会被锁定；插件启停、代码来源和秘密字段均不读取。其余设置和原有本地保存不变。缓存有效期为 15 分钟，按站点、来源和用户隔离；读取失败时沿用最后一份可用缓存，没有缓存时照常使用本地设置。失败后一分钟内不重复请求。移除这段设置并重新加载即可停用。
