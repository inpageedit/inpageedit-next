---
name: writing-changelog
description: Use when adding or editing an entry in the InPageEdit docs changelog (website/changelogs/), including starting the page of a new minor version.
---

# Writing the changelog

The changelog lives in `website/changelogs/`, one page per minor version, newest first in the
sidebar.

| Page                 | Holds                       | Frontmatter `order`    |
| -------------------- | --------------------------- | ---------------------- |
| `0.x.md`             | the whole 0.x line          | `0`                    |
| `1.0.md`             | 1.0.x, prereleases included | `1000`                 |
| `<major>.<minor>.md` | that minor                  | `1000 * major + minor` |

`index.md` lists the pages and redirects the links released IPE builds open,
`/changelogs/#<version>`, to the version's page. It derives the page from the version number, so a
new page needs no change there.

## Add an entry

Insert it in its version's page, directly below `<!-- LATEST_CHANGELOG_HERE -->`, and keep the
marker.

```md
<ChangeLog version='1.0.0-alpha.2'>

- feat(quick-edit): describe the change in English (#NN by @handle)
  - 用户能感知到的中文说明

</ChangeLog>
```

- First line English, conventional-commit style; sub-bullets Chinese, what users notice.
- `(#NN by @handle)` for contributors; `(#NN)` or nothing for the maintainer (dragon-fish).
- One entry per feature or fix, however many commits.
- Breaking or headline change: prefix the line with `<Badge type='rainbow'>破坏性变更</Badge>` (or
  `新功能`, `重量级`…). A headline release adds
  `<template #title>x.y.z <Badge type='rainbow'>重量级</Badge></template>` after the opening tag.

## Start the page of a new minor

The first entry of a new minor creates its page: copy the previous page's frontmatter, heading,
`<script setup>` and `<Timeline>` wrapper, set `title` (quoted, e.g. `'1.1'`) and `order`, and move
the `<!-- LATEST_CHANGELOG_HERE -->` marker from the previous page to the new one.
