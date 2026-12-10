import { defineConfig } from 'vitepress'
import {
  GitChangelog,
  GitChangelogMarkdownSection,
} from '@nolebase/vitepress-plugin-git-changelog/vite'
import { InlineLinkPreviewElementTransform } from '@nolebase/vitepress-plugin-inline-link-preview/markdown-it'
import {
  PageProperties,
  PagePropertiesMarkdownSection,
} from '@nolebase/vitepress-plugin-page-properties/vite'
import { transformerTwoslash } from '@shikijs/vitepress-twoslash'
// @ts-ignore
import taskLists from 'markdown-it-task-lists'
import {
  groupIconMdPlugin,
  groupIconVitePlugin,
  localIconLoader,
} from 'vitepress-plugin-group-icons'
import MarkdownItFootnote from 'markdown-it-footnote'
import { render as renderDiagram } from 'pele'
import { rawPath, writeAgentDocs } from './agentDocs'
import { vpVarsOnBody } from './vpVarsOnBody'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import ts from 'typescript'

const GITHUB_REPO_URL = 'https://github.com/inpageedit/inpageedit-next'

const twoSlashDts = await readFile(
  resolve(import.meta.dirname, '../../.templates/twoslash-global.d.ts'),
  'utf-8'
)

// https://vitepress.dev/reference/site-config
export default defineConfig({
  base: process.env.DOCS_BASE_URL || '/',
  title: 'InPageEdit NEXT',
  description: '🚀 Modular, Extensible Supercharged Plugin for MediaWiki',

  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      ...(await import('./zh-CN.js')).default,
    },
  },
  themeConfig: {
    logo: '/images/logo/ipe-uwu.png',
    outline: {
      level: [2, 3],
    },
    socialLinks: [
      { icon: 'npm', link: 'https://www.npmjs.com/package/@inpageedit/core' },
      { icon: 'github', link: GITHUB_REPO_URL },
    ],
    footer: {
      message: '✏️ InPageEdit NEXT · 🤖 <a href="/llms.txt" target="_blank">llms.txt</a>',
      copyright: `Copyright © 2025-present <a href="https://github.com/dragon-fish" target="_blank">Dragon Fish</a>`,
    },
    search: {
      provider: 'algolia',
      options: {
        appId: 'KRIUP3MXAF',
        indexName: 'IPE NEXT Docs',
        apiKey: '93a6f9f7845826528098263676ea95ed',
      },
    },
  },

  head: [
    // Algolia site verification
    ['meta', { name: 'algolia-site-verification', content: '17034004E7860468' }],
  ],

  markdown: {
    config: (md) => {
      // ```mermaid fences become inline SVG at build time; colors come from --pele-* CSS variables
      // (theme/style.scss), so dark mode needs no re-render. A syntax error fails the build.
      // v-pre: the SVG is compiled as part of the Vue page and must not be read as a template.
      const fence = md.renderer.rules.fence!
      md.renderer.rules.fence = (tokens, idx, ...rest) =>
        tokens[idx].info.trim() === 'mermaid'
          ? `<div class="pele-diagram" v-pre>${renderDiagram(tokens[idx].content).svg}</div>\n`
          : fence(tokens, idx, ...rest)
      md.use(taskLists)
      md.use(InlineLinkPreviewElementTransform)
      md.use(groupIconMdPlugin)
      md.use(MarkdownItFootnote)
      md.renderer.rules.footnote_block_open = () =>
        `<h2 id="footnotes">Footnotes</h2>\n<section class="footnotes">\n<ol class="footnote-list">`
      md.renderer.rules.footnote_block_close = () => `</ol>\n</section>`
    },
    codeTransformers: [
      // {
      //   name: 'twoslash-inject-global-dts',
      //   enforce: 'pre',
      //   preprocess(code, options) {
      //     this.meta.twoslash?.meta
      //     console.info(code, options)
      //     return code
      //   },
      // },
      transformerTwoslash({
        twoslashOptions: {
          extraFiles: {
            'twoslash-global.d.ts': twoSlashDts,
          },
          compilerOptions: {
            target: ts.ScriptTarget.ES2020,
            module: ts.ModuleKind.ESNext,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            // Resolve @inpageedit/engine to its sources: the module augmentations that type
            // `ctx.preferences`, `ctx.quickEdit`, events etc. live there.
            customConditions: ['source'],
            strict: true,
            noImplicitAny: true,
            skipLibCheck: true,
            jsx: ts.JsxEmit.ReactJSX,
            jsxImportSource: 'jsx-dom',
          },
        },
        floatingVue: {},
        throws: false,
        onTwoslashError(error, code, lang, options) {
          console.error('[TwoSlashError]', error, code, lang)
        },
      }),
    ],
    languages: ['js', 'jsx', 'ts', 'tsx', 'wiki', 'json', 'css', 'html', 'bash'],
  },

  buildEnd: (site) => writeAgentDocs(site),
  // Lets an agent that fetched a page find its Markdown source
  transformHead: ({ pageData }) => [
    ['link', { rel: 'alternate', type: 'text/markdown', href: rawPath(pageData.relativePath) }],
  ],
  lastUpdated: true,
  cleanUrls: true,
  metaChunk: true,
  sitemap: {
    hostname: 'https://www.ipe.wiki',
  },

  ignoreDeadLinks: true,
  vue: {
    template: {
      compilerOptions: {
        isCustomElement: (tag) => tag.startsWith('schema-'),
      },
    },
  },
  vite: {
    plugins: [
      groupIconVitePlugin({
        customIcon: {
          'gadgets-definition': localIconLoader(import.meta.url, '../public/icons/mediawiki.svg'),
        },
      }),
      GitChangelog({
        maxGitLogCount: 100,
        repoURL: () => GITHUB_REPO_URL,
      }),
      GitChangelogMarkdownSection({}),
      PageProperties(),
      PagePropertiesMarkdownSection({}),
    ],
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, '../../'),
        '#': resolve(import.meta.dirname, '../'),
        $: resolve(import.meta.dirname, '../components'),
      },
    },
    css: {
      postcss: { plugins: [vpVarsOnBody] },
    },
    optimizeDeps: {
      exclude: ['@nolebase/vitepress-plugin-inline-link-preview/client'],
    },
    ssr: {
      noExternal: ['@nolebase/vitepress-plugin-inline-link-preview'],
    },
    publicDir: resolve(import.meta.dirname, '../public'),
    server: {
      port: 1225,
      host: true,
    },
  },
})
