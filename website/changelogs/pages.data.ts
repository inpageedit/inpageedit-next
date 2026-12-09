import { createContentLoader } from 'vitepress'

export interface ChangelogPage {
  title: string
  url: string
}

declare const data: ChangelogPage[]
export { data }

// One page per minor version; frontmatter `order` sorts them, newest first
export default createContentLoader('changelogs/*.md', {
  transform: (pages): ChangelogPage[] =>
    pages
      .filter((page) => typeof page.frontmatter.order === 'number')
      .sort((a, b) => b.frontmatter.order - a.frontmatter.order)
      .map((page) => ({ title: String(page.frontmatter.title), url: page.url })),
})
