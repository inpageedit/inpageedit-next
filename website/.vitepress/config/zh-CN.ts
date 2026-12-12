import { defineConfig } from 'vitepress'
import { generateSidebar } from 'vitepress-sidebar'
import type { DefaultTheme } from 'vitepress'

export default defineConfig({
  themeConfig: {
    notFound: {
      title: '页面走丢了',
      quote: '这块积木还没搭上，或者被挪去了别处。',
      linkText: '回到首页',
      linkLabel: '回到首页',
    },
    nav: [
      {
        text: '指南',
        activeMatch: '/guide/',
        items: [
          {
            text: '入门',
            items: [
              { text: '认识 InPageEdit', link: '/guide/' },
              { text: '安装方法', link: '/guide/installation' },
            ],
          },
          {
            text: '定制',
            items: [
              { text: '设置持久化', link: '/guide/persist-preferences' },
              { text: '自定义显示文本', link: '/guide/custom-text' },
            ],
          },
          {
            text: 'InPageEdit 1.0',
            items: [
              { text: '1.0 有什么新变化', link: '/guide/v1' },
              { text: '从 0.19 升级', link: '/guide/migration-1.0' },
            ],
          },
        ],
      },
      {
        text: '插件',
        activeMatch: '/plugins/',
        items: [
          { text: '浏览插件市场', link: 'https://registry.ipe.wiki/' },
          { text: '插件中心', link: '/plugins/' },
          {
            text: '使用插件',
            items: [
              { text: '内置插件', link: '/plugins/official/' },
              { text: '插件市场', link: '/plugins/official/market' },
              { text: '官方注册表的插件', link: '/plugins/thirdparty/' },
            ],
          },
          {
            text: '发布插件',
            items: [
              { text: '上架官方注册表', link: '/plugins/thirdparty/contributing' },
              { text: '发布到 npm', link: '/development/migration-1.0#vite-plugin' },
              { text: '自建注册表', link: '/plugins/thirdparty/self-hosted' },
            ],
          },
        ],
      },
      {
        text: '开发',
        activeMatch: '/development/',
        items: [
          {
            text: '入门',
            items: [
              { text: '开发者指南', link: '/development/' },
              { text: '插件开发手把手', link: '/development/plugins-101/1.first-plugin' },
              { text: 'The Art of IPE', link: '/development/art-of-ipe' },
            ],
          },
          {
            text: '参考',
            items: [
              { text: 'API 参考', link: '/development/api-references/' },
              { text: 'SDK 模式', link: '/development/sdk' },
              { text: '从 0.19 迁移', link: '/development/migration-1.0' },
            ],
          },
          {
            text: '参与开发',
            items: [{ text: '参与核心开发', link: '/development/contribute-to-core/1.start' }],
          },
        ],
      },
      {
        text: '更多',
        activeMatch: '^/(about|changelogs)/',
        items: [
          {
            text: '版本',
            items: [
              { text: '更新日志', link: '/changelogs/' },
              { text: '版本代号', link: '/about/version-codes' },
            ],
          },
          {
            text: '关于',
            items: [
              { text: '关于我们', link: '/about/' },
              { text: '关于 Logo', link: '/about/logo' },
            ],
          },
        ],
      },
    ],
    // https://github.com/jooy2/vitepress-sidebar
    // One sidebar per top-level nav menu, so each page only lists its own menu
    sidebar: sidebarByNav(),
    socialLinks: [
      {
        icon: 'qq',
        link: 'https://qm.qq.com/q/Kpk147N8E8',
      },
      { icon: 'npm', link: 'https://www.npmjs.com/package/@inpageedit/core' },
      { icon: 'github', link: 'https://github.com/inpageedit/inpageedit-next' },
    ],
    editLink: {
      text: '编辑此页',
      pattern: 'https://github.com/inpageedit/inpageedit-next/edit/master/website/:path',
    },
  },
})

function section(dir: string, title: string, priority: string[]) {
  return {
    scanStartPath: dir,
    resolvePath: `/${dir}/`,
    rootGroupText: title,
    includeRootIndexFile: true,
    useTitleFromFileHeading: true,
    useTitleFromFrontmatter: true,
    useFolderTitleFromIndexFile: true,
    useFolderLinkFromIndexFile: true,
    manualSortFileNameByPriority: priority,
    excludeByGlobPattern: ['README.md', '_drafts/**'],
  }
}

function sidebarByNav(): DefaultTheme.SidebarMulti {
  const generated = generateSidebar([
    section('guide', '用户指南', [
      'index.md',
      'installation.md',
      'persist-preferences.md',
      'custom-text.md',
      'v1.md',
    ]),
    section('plugins', '插件', ['index.md', 'official', 'thirdparty']),
    section('development', '开发', [
      'index.md',
      'art-of-ipe.md',
      'plugins-101',
      'contribute-to-core',
      'api-references',
      'sdk.md',
    ]),
    section('about', '关于', ['index.md']),
    {
      ...section('changelogs', '更新日志', []),
      // index.md only redirects old /changelogs/#<version> links
      includeRootIndexFile: false,
      // Newest minor first: each page's frontmatter `order` is 1000 * major + minor (0.x is 0)
      sortMenusByFrontmatterOrder: true,
      sortMenusOrderByDescending: true,
    },
  ]) as Record<string, { base: string; items: DefaultTheme.SidebarItem[] }>
  // Links come out relative to each section's base; make them absolute so sections can share a sidebar
  const items = (key: string) => absolute(generated[key].items, generated[key].base)
  const more = [...items('/about/'), ...items('/changelogs/')]
  return {
    '/guide/': items('/guide/'),
    '/plugins/': items('/plugins/'),
    '/development/': items('/development/'),
    // The 更多 nav menu
    '/about/': more,
    '/changelogs/': more,
  }
}

function absolute(items: DefaultTheme.SidebarItem[], base: string): DefaultTheme.SidebarItem[] {
  return items.map((item) => ({
    ...item,
    ...(item.link && { link: base + item.link.replace(/(^|\/)index\.md$/, '$1') }),
    ...(item.items && { items: absolute(item.items, base) }),
  }))
}
