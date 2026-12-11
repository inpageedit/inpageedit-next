<script setup lang="ts">
import { withBase } from 'vitepress'
import Gallery from '@/.vitepress/components/Gallery.vue'
import ColorPreview from '@/.vitepress/components/ColorPreview.vue'

const nextLogos = [
  {
    src: withBase('/images/logo/ipe-next-uwu.svg'),
    alt: 'InPageEdit NEXT UwU (SVG)',
  },
  {
    src: withBase('/images/logo/ipe-next-uwu.png'),
    alt: 'InPageEdit NEXT UwU (PNG)',
  },
  {
    src: withBase('/images/logo/ipe-next-uwu.webp'),
    alt: 'InPageEdit NEXT UwU (WebP)',
  },
  {
    src: withBase('/images/logo/ipe-uwu.svg'),
    alt: 'InPageEdit UwU (SVG)',
  },
  {
    src: withBase('/images/logo/ipe-uwu.png'),
    alt: 'InPageEdit UwU (PNG)',
  },
  {
    src: withBase('/images/logo/ipe-uwu.webp'),
    alt: 'InPageEdit UwU (WebP)',
  },
]

const legacyLogos = [
  {
    src: withBase('/images/legacy-logo/InPageEdit.png'),
    alt: 'InPageEdit',
  },
  {
    src: withBase('/images/legacy-logo/IPE.png'),
    alt: 'IPE',
  },
  {
    src: withBase('/images/legacy-logo/InPageEdit-v2.png'),
    alt: 'InPageEdit-v2',
  },
  {
    src: withBase('/images/legacy-logo/IPE-v2.png'),
    alt: 'IPE-v2',
  },
]
</script>

# 关于 Logo

## InPageEdit UwU

<Gallery :items="nextLogos" />

`ipe-next-uwu` 是 InPageEdit NEXT 的正式 logo，`ipe-uwu` 是不带 NEXT 徽章的版本。两者都提供 SVG、PNG 与 WebP 三种格式，PNG 与 WebP 由 SVG 渲染（1280 px 宽）。

Original by [dragon-fish](https://github.com/dragon-fish)

SVG 版由 小鸟@萌娘百科 临摹（Adobe Illustrator）

Via Adobe Photoshop 2025

### 设计&字体

- Font: [ユールカ Std (FOT - Eureka)](https://lets.fontworks.co.jp/fonts/218)

### 版权信息

> [!IMPORTANT]
>
> - **The font required additional licensing. Please go to the [LETS Website](https://lets.fontworks.co.jp/) for more information.**

- MediaWiki logo
  - https://commons.wikimedia.org/wiki/File:MediaWiki-2020-icon.svg
  - Wikimedia Foundation, Inc.
  - CC BY-SA 4.0
- Wikitext_Blue.svg
  - https://commons.wikimedia.org/wiki/File:WikiText_blue.svg
  - [Jmarchn](https://commons.wikimedia.org/wiki/User:Jmarchn)
  - CC BY-SA 3.0
- The creator of these logos is @dragon-fish. Copyright is not fully relinquished.
- You CAN'T use this logo for commercial purposes.
- The @inpageedit organization and its members have the right to use this logo for any purpose. (Except for the font.)

## 关于旧版 Logo (v1 & v2)

<Gallery :items="legacyLogos" />

[Dianliang233](https://github.com/dianliang233/) 使用 [Sketch](https://www.sketch.com/) 制作

### 设计&字体

- 色卡：[Atlassian Design](https://atlassian.design/)
  - In: Pacific Bridge B400 (<ColorPreview color="#0052CC" />)
  - Page: Sodium Explosion B300 (<ColorPreview color="#0065FF" />)
  - Edit: Coogee B200 (<ColorPreview color="#2684FF" />)
- Edit 中的字母 i：
  <svg fill="currentColor" style="width: 40px;" class="MuiSvgIcon-root jss67" focusable="false" viewBox="0 0 24 24" aria-hidden="true" tabindex="-1" title="Edit" data-ga-event-category="material-icons" data-ga-event-action="click" data-ga-event-label="Edit"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"></path></svg>

  来自 [Material Design Icon](https://material.io/resources/icons/)

- 字体：Google "Product" Sans
