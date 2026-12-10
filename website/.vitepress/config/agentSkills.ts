import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

/** The skills shipped in @inpageedit/core's npm package; the site serves the same files. */
const SKILLS_DIR = resolve(import.meta.dirname, '../../../packages/core/skills')
const SITE_URL = 'https://www.ipe.wiki'

/**
 * Write `/skills/<name>.md` and `/llms.txt` into the built site, for coding agents of people who
 * write wiki scripts and have no node_modules to read the skills from.
 */
export async function writeAgentSkills(outDir: string) {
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
    if (!description) throw new Error(`[agent-skills] ${name}/SKILL.md has no description`)
    lines.push(`- [${name}](${SITE_URL}/skills/${name}.md): ${description}`)
  }
  await writeFile(
    resolve(outDir, 'llms.txt'),
    `# InPageEdit

> InPageEdit (IPE) is a modular MediaWiki editing toolkit. Version 1.0 changed the plugin API:
> code written for 0.19 does not work. Read the skills below before writing an IPE plugin or a
> wiki script (common.js, gadget) that customizes IPE.

## Skills

${lines.join('\n')}

## Docs

- [Plugin development](${SITE_URL}/development/plugins-101/1.first-plugin): the tutorial (Chinese)
- [API reference](${SITE_URL}/development/api-references/): services and features (Chinese)
- [Migrating to 1.0](${SITE_URL}/development/migration-1.0): the full 0.19 to 1.0 mapping (Chinese)
`
  )
}
