# ctx.theme

IPE 界面的明暗主题。core 层，仅在浏览器中可用。

主题由偏好 `theme.theme` 决定：`auto`（默认，跟随系统）、`light`、`dark`、`site`（跟随站点皮肤）。结果写在 `<body>` 的 `data-ipe-theme` 属性上（`light` / `dark`），样式用它区分明暗。

| 成员 | 说明 |
| --- | --- |
| `currentTheme: 'light' \| 'dark'` | 当前主题 |
| `applyTheme(): void` | 重新计算并应用主题 |
| `registerSiteThemeAdapter(adapter: SiteThemeAdapter): () => void` | 注册一个站点皮肤适配器，用于 `site` 模式。后注册的优先；随调用方卸载而移除 |

内置适配器支持 MoeSkin、Fandom（桌面版与移动版）、Vector 2022 和 Citizen。没有匹配的适配器时，`site` 模式跟随系统。

```ts
interface SiteThemeAdapter {
  /** 显示名称，例如 "Vector 2022" */
  name: string
  /** 能否处理当前页面 */
  match(): boolean
  getCurrentTheme(): 'light' | 'dark'
  /** 站点主题变化时调用 onChange */
  startObserving(onChange: () => void): void
  stopObserving(): void
}
```

```ts twoslash
const isDark = () => document.documentElement.classList.contains('my-skin-dark')
let observer: MutationObserver | undefined

ctx.theme.registerSiteThemeAdapter({
  name: 'My Skin',
  match: () => document.body.classList.contains('skin-myskin'),
  getCurrentTheme: () => (isDark() ? 'dark' : 'light'),
  startObserving(onChange) {
    observer ??= new MutationObserver(onChange)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  },
  stopObserving() {
    observer?.disconnect()
  },
})
```

只靠 `<html>` / `<body>` 的 class 区分明暗的皮肤，也可以用 `createClassBasedAdapter({ name, skinClasses, darkClasses, systemClasses?, target? })` 生成适配器。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `theme/changed` | `{ theme }` | 主题改变，`theme` 为 `'light'` 或 `'dark'` |
