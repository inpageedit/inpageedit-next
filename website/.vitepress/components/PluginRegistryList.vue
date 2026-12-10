<template>
  <div class="plugin-registry-list">
    <div v-if="loading" class="plugin-registry-status">正在读取插件注册表…</div>
    <div v-else-if="error" class="plugin-registry-status is-error">
      <p>{{ error }}</p>
      <a :href="homepage" target="_blank" rel="noopener noreferrer">直接打开注册表</a>
    </div>
    <template v-else>
      <p class="plugin-registry-meta">
        来源：<a :href="homepage" target="_blank" rel="noopener noreferrer">{{ name }}</a>
        <span> · {{ packages.length }} 个插件</span>
        <span v-if="updated"> · 更新于 {{ updated }}</span>
      </p>
      <div class="plugin-registry-grid">
        <article v-for="pkg in packages" :key="pkg.id" class="plugin-card">
          <header class="plugin-card-header">
            <span class="plugin-name">{{ pkg.name }}</span>
            <span v-if="pkg.verified" class="plugin-verified" title="已审核">✓</span>
            <code class="plugin-version">{{ pkg.version }}</code>
          </header>
          <p class="plugin-desc">{{ pkg.description || '暂无描述' }}</p>
          <footer class="plugin-meta">
            <span v-if="pkg.category" class="plugin-chip">{{ pkg.category }}</span>
            <span v-if="pkg.author" class="plugin-author">by {{ pkg.author }}</span>
          </footer>
        </article>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

/** The fields of `registry.v2.json` this list shows */
interface RegistryPackage {
  id: string
  name: string
  version: string
  description?: string | null
  author?: string | null
  category?: string | null
  verified?: boolean
}

interface Registry {
  name?: string
  homepage?: string
  generated_at?: string
  packages?: RegistryPackage[]
}

const registryUrl = 'https://registry.ipe.wiki/registry.v2.json'

const loading = ref(true)
const error = ref('')
const name = ref('InPageEdit Plugin Registry')
const homepage = ref('https://registry.ipe.wiki/')
const updated = ref('')
const packages = ref<RegistryPackage[]>([])

onMounted(async () => {
  try {
    const res = await fetch(registryUrl)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data: Registry = await res.json()
    if (data.name) name.value = data.name
    if (data.homepage) homepage.value = data.homepage
    updated.value = data.generated_at ? new Date(data.generated_at).toLocaleDateString() : ''
    packages.value = data.packages ?? []
  } catch (e: any) {
    error.value = `插件注册表加载失败：${e.message}`
  } finally {
    loading.value = false
  }
})
</script>

<style lang="scss">
.plugin-registry-list {
  margin: 1rem 0;
}

.plugin-registry-status {
  padding: 2rem;
  text-align: center;
  color: var(--vp-c-text-2);

  &.is-error {
    padding: 1rem;
    border: 1px solid var(--vp-c-danger-1);
    border-radius: var(--brick-radius-lg);
    color: var(--vp-c-danger-1);
  }
}

.plugin-registry-meta {
  color: var(--vp-c-text-2);
  font-size: 0.875rem;
}

.plugin-registry-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: 1rem;
}

.plugin-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: var(--brick-radius-lg);
  background: var(--vp-c-bg);
}

.plugin-card-header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.plugin-name {
  font-family: var(--brick-font-display);
  font-size: 1rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.plugin-verified {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: var(--brick-radius-round);
  background: var(--vp-c-success-1);
  color: var(--vp-c-bg);
  font-size: 11px;
  font-weight: 700;
}

.vp-doc .plugin-version {
  margin-left: auto;
  font-size: 0.75rem;
}

.vp-doc .plugin-desc {
  flex-grow: 1;
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 0.875rem;
  line-height: 1.5;
}

.plugin-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.75rem;
  color: var(--vp-c-text-3);
}

.plugin-chip {
  padding: 0.1em 0.6em;
  border-radius: var(--brick-radius-round);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-family: var(--brick-font-display);
  font-weight: 700;
}
</style>
