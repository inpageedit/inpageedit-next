import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

/** The skills shipped in @inpageedit/core's npm package; the site serves the same files. */
const SKILLS_DIR = resolve(import.meta.dirname, '../../../packages/core/skills')
export const SITE_URL = 'https://www.ipe.wiki'

/** `/raw/<page path>.md`: the Markdown source a page is built from */
export const rawPath = (page: string) => `/raw/${page}`

/**
 * Write what coding agents read into the built site: `/skills/<name>.md` (for people who write
 * wiki scripts and have no node_modules to read the skills from), `/raw/<page>.md` for every
 * page, and `/llms.txt` listing both.
 */
export async function writeAgentDocs({
  outDir,
  srcDir,
  pages,
}: {
  outDir: string
  srcDir: string
  pages: string[]
}) {
  const skills = await writeSkills(outDir)
  const docs = await writeRawPages(outDir, srcDir, pages)
  await writeFile(
    resolve(outDir, 'llms.txt'),
    `# InPageEdit

> InPageEdit (IPE) is a modular MediaWiki editing toolkit. Version 1.0 changed the plugin API:
> code written for 0.19 does not work. Read the skills below before writing an IPE plugin or a
> wiki script (common.js, gadget) that customizes IPE.

The documentation is in Chinese. Every page is also served as Markdown: \`${SITE_URL}${rawPath('<path>.md')}\`.

## Skills

${skills.join('\n')}

${docs.join('\n\n')}
`
  )
}

async function writeSkills(outDir: string) {
  const names = (await readdir(SKILLS_DIR, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  await mkdir(resolve(outDir, 'skills'), { recursive: true })
  const lines: string[] = []
  for (const name of names) {
    const source = resolve(SKILLS_DIR, name, 'SKILL.md')
    await copyFile(source, resolve(outDir, 'skills', `${name}.md`))
    const description = (await readFile(source, 'utf8')).match(/^description:\s*(.+)$/m)?.[1]
    if (!description) throw new Error(`[agent-docs] ${name}/SKILL.md has no description`)
    lines.push(`- [${name}](${SITE_URL}/skills/${name}.md): ${description}`)
  }
  return lines
}

/** Sections of llms.txt, by the top folder of the page */
const SECTIONS: Record<string, string> = {
  '': 'Home',
  guide: 'Guide (users and site admins)',
  development: 'Development (plugins, SDK, API reference)',
  plugins: 'Official plugins',
  changelogs: 'Changelogs',
  about: 'About',
}

async function writeRawPages(outDir: string, srcDir: string, pages: string[]) {
  const sections = new Map<string, string[]>()
  // A folder's index first
  const order = (page: string) => page.replace(/(^|\/)index\.md$/, '$1')
  for (const page of [...pages].sort((a, b) => order(a).localeCompare(order(b)))) {
    // Drafts, templates and the repo README are not pages of the site
    if (page === 'README.md') continue
    if (page.split('/').some((part) => part.startsWith('_') || part.startsWith('.'))) continue
    // Spotlight pages are a Vue component with no prose; guide/v1.md carries the same facts
    if (page.startsWith('spotlight/')) continue
    const source = await resolveIncludes(await readFile(resolve(srcDir, page), 'utf8'), srcDir)
    const target = resolve(outDir, rawPath(page).slice(1))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, source)

    const folder = page.includes('/') ? page.slice(0, page.indexOf('/')) : ''
    const [, frontmatter = '', body = source] =
      source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? []
    // A home layout has its title as the hero name, which may carry markup (the NEXT span)
    const title = (
      frontmatter.match(/^(?:title|\s+name):\s*['"]?(.+?)['"]?\s*$/m)?.[1] ??
      body.match(/^#\s+(.+)$/m)?.[1] ??
      page
    ).replace(/<[^>]+>/g, '')
    const list = sections.get(folder) ?? []
    list.push(`- [${title}](${SITE_URL}${rawPath(page)})`)
    sections.set(folder, list)
  }
  const rank = (folder: string) => {
    const index = Object.keys(SECTIONS).indexOf(folder)
    return index < 0 ? Infinity : index
  }
  return [...sections]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([folder, lines]) => `## ${SECTIONS[folder] ?? folder}\n\n${lines.join('\n')}`)
}

/** `<!-- @include: @/path.md -->` as VitePress resolves it, so the raw page is complete */
async function resolveIncludes(source: string, srcDir: string): Promise<string> {
  const pattern = /<!--\s*@include:\s*@\/(\S+?)\s*-->/g
  let out = source
  for (const [match, file] of source.matchAll(pattern)) {
    const included = await resolveIncludes(await readFile(resolve(srcDir, file), 'utf8'), srcDir)
    // A function replacement: a string one would read `$&`, `$'`… in the included page as patterns
    out = out.replace(match, () => included.trim())
  }
  return out
}
