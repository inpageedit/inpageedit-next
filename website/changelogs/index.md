---
title: 更新日志
---

# InPageEdit NEXT 更新日志

<script setup lang="ts">
import { onMounted } from 'vue'
import { withBase } from 'vitepress'
import { data as pages } from './pages.data'

// Without a hash, open the newest page. Released IPE builds link to /changelogs/#<version>:
// send those to the page of that version's minor (0.x keeps one page for the whole line).
onMounted(() => {
  const version = decodeURIComponent(location.hash.slice(1))
  const match = /^(\d+)\.(\d+)\./.exec(version)
  if (!match) return location.replace(withBase(pages[0].url))
  const page = match[1] === '0' ? '0.x' : `${match[1]}.${match[2]}`
  location.replace(withBase(`/changelogs/${page}#${encodeURIComponent(version)}`))
})
</script>

<ul>
  <li v-for="page in pages" :key="page.url">
    <a :href="withBase(page.url)">InPageEdit NEXT {{ page.title }}</a>
  </li>
</ul>
