<template lang="pug">
#ipe-plugin-install-manager
  .ipeps-header
    .ipeps-header-title {{ $`Plugins` }}
    .ipeps-input-wrapper
      input.ipeps-input.with-icon(
        v-model.trim='searchInput',
        type='text',
        :placeholder='$`Search plugins...`',
        :disabled='!pluginsFromRegistries.length'
      )
      .ipeps-input-icon 🔍
    button.ipeps-button(
      @click='refreshRegistries',
      :disabled='isRefreshing || !hasRegistries',
      :class='{ refreshing: isRefreshing }',
      variant='primary'
    ) {{ isRefreshing ? $`Refreshing...` : $`Refresh` }}

  .ipeps-loading(v-if='!hasRegistries && !firstInit')
    .loading-spinner
    .loading-text {{ $`Loading...` }}

  .ipeps-list(v-else-if='allPluginsToDisplay.length')
    .ipeps-item(
      v-for='plugin in allPluginsToDisplay',
      :key='plugin._key',
      :class='{ installed: isInstalledKey(plugin._key) && !isPeerBlocked(plugin), broken: plugin.isBroken || isPeerBlocked(plugin) }'
    )
      .plugin-info
        .plugin-header
          .item-name {{ plugin.name || plugin.id }}
          span.ipeps-badge(
            v-if='isInstalledKey(plugin._key) || plugin.isBroken || getPeerProblems(plugin).length',
            :class='{ "is-installed": isInstalledKey(plugin._key) && !isPeerBlocked(plugin), "is-broken": plugin.isBroken || getPeerProblems(plugin).length }'
          ) {{ getBadge(plugin) }}
        .ipeps-tags
          a.ipeps-tag.registry-tag(
            v-if='plugin.registryHomepage && !plugin.isRegistryMissing',
            :href='plugin.registryHomepage',
            target='_blank',
            :title='plugin.registryLabel'
          ) {{ plugin.registryLabel }}
          span.ipeps-tag.registry-tag(
            v-else,
            :title='plugin.registryLabel',
            :class='{ broken: plugin.isRegistryMissing }'
          ) {{ plugin.registryLabel }}
          .plugin-id.ipeps-tag(:class='{ broken: plugin.isBroken && !plugin.isRegistryMissing }') {{ plugin.id }}
        .plugin-desc(:class='{ "broken-desc": plugin.isBroken }') {{ getDesc(plugin) }}
        ul.plugin-peer-problems(v-if='getPeerProblems(plugin).length')
          li(v-for='(problem, index) in getPeerProblems(plugin)', :key='index') {{ describeProblem(problem) }}
        .plugin-meta
          span.version(v-if='plugin.version') v{{ plugin.version }}
          span.author(v-if='plugin.author') 👤 {{ plugin.author }}
          span.license(v-if='plugin.license') 📜 {{ plugin.license }}
      UIBaseButton(
        :active='isInstalledKey(plugin._key)',
        :variant='isInstalledKey(plugin._key) ? "danger" : "primary"',
        @click='togglePluginByKey(plugin)'
      ) {{ isInstalledKey(plugin._key) ? $`Remove` : $`Install` }}

  .ipeps-empty(v-else)
    .plugin-empty-icon 📦
    .plugin-empty-text {{ $`No matching plugins found` }}
</template>

<script setup lang="ts" vapor>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PluginStorePackage, PluginStoreRegistry } from '../schema.js'
import type { PeerProblem } from '../peer-deps.js'
import UIBaseButton from './ui/UIBaseButton.vue'

interface RegistryWithUrl extends PluginStoreRegistry {
  registryUrl: string
}
interface PluginIdentifier {
  registry: string
  id: string
}

interface PluginViewModel extends PluginStorePackage {
  _key: string
  registry: string
  registryHomepage: string
  registryLabel: string
  isBroken: boolean
  isRegistryMissing: boolean
}

// --- state ---
const ctx = useIPE()
const $ = ctx.$
const $$ = ctx.$$
const registryInfos = ref<RegistryWithUrl[]>([])
const installedPlugins = ref<PluginIdentifier[]>([])
const searchInput = ref('')
const isRefreshing = ref(false)

// helpers
const makeKey = (r: string, id: string) => `${r}\n${id}` // stable + O(1)

const installedKeySet = computed(
  () => new Set(installedPlugins.value.map((p) => makeKey(p.registry, p.id)))
)
const isInstalledKey = (key: string) => installedKeySet.value.has(key)

const urlToLabel = (registryUrl: string) => {
  try {
    return new URL(registryUrl).hostname
  } catch {
    return registryUrl
  }
}

const firstInit = ref(false)
const hasRegistries = computed(() => registryInfos.value.length > 0)

const pluginsFromRegistries = computed<PluginViewModel[]>(
  () =>
    registryInfos.value.flatMap((reg) =>
      (reg.packages || []).map((pkg) => ({
        ...pkg,
        _key: makeKey(reg.registryUrl, pkg.id),
        registry: reg.registryUrl,
        registryHomepage: reg.homepage,
        registryLabel: urlToLabel(reg.registryUrl),
        isBroken: false,
        isRegistryMissing: false,
      }))
    ) as PluginViewModel[]
)

// merge normal + broken, and normalize once here
const normalizedPlugins = computed(() => {
  const q = searchInput.value.trim().toLowerCase()

  const all: Array<any> = pluginsFromRegistries.value

  // broken installed plugins (installed but not available now)
  const availableKeys = new Set(all.map((p) => p._key))
  const availableRegs = new Set(registryInfos.value.map((r) => r.registryUrl))

  const broken = installedPlugins.value
    .filter((p) => !availableKeys.has(makeKey(p.registry, p.id)))
    .map((p) => {
      const regInfo = registryInfos.value.find((r) => r.registryUrl === p.registry)
      return {
        id: p.id,
        name: undefined,
        description: undefined,
        version: undefined,
        author: undefined,
        license: undefined,
        _key: makeKey(p.registry, p.id),
        registry: p.registry,
        registryHomepage: regInfo?.homepage,
        registryLabel: urlToLabel(p.registry),
        isBroken: true,
        isRegistryMissing: !availableRegs.has(p.registry),
      }
    })

  const filtered = (list: any[]) => {
    if (!q) return list
    return list.filter(
      (p) =>
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.id && p.id.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q)) ||
        (p.author && p.author.toLowerCase().includes(q)) ||
        (p.registry && p.registry.toLowerCase().includes(q))
    )
  }

  // broken on top
  return [...filtered(broken), ...filtered(all)]
})

const allPluginsToDisplay = computed(() => normalizedPlugins.value)

const getDesc = (p: any) => {
  if (p.description) return p.description
  if (!p.isBroken) return ''
  return p.isRegistryMissing
    ? $$`plugin-store.broken.registry-unavailable`
    : $$`plugin-store.broken.plugin-removed`
}

// peerDependencies
// The store is not reactive: bump on store events so peer results are recomputed
const peerTick = ref(0)
const peerProblemsByKey = computed(() => {
  peerTick.value
  const map = new Map<string, PeerProblem[]>()
  for (const p of allPluginsToDisplay.value) {
    if (p.isBroken) continue
    const problems = isInstalledKey(p._key)
      ? ctx.store.getPeerProblems(p.registry, p.id)
      : ctx.store.checkPackage(p.registry, p)
    if (problems?.length) map.set(p._key, problems)
  }
  return map
})
const getPeerProblems = (p: any): PeerProblem[] => peerProblemsByKey.value.get(p._key) ?? []
/** Installed, but not loaded because of unsatisfied peers */
const isPeerBlocked = (p: any) => isInstalledKey(p._key) && getPeerProblems(p).length > 0

const describeProblem = (problem: PeerProblem) => {
  const name = ctx.store.findPackageByName(problem.name)?.name ?? problem.name
  const { range } = problem
  if (problem.type === 'version') {
    return $({
      name,
      range,
      found: problem.found,
    })`Requires {{ name }} {{ range }} (current: {{ found }})`
  }
  if (problem.type === 'missing') {
    return $({
      name,
      range,
    })`Requires the plugin {{ name }} {{ range }}, which is not installed or cannot be loaded`
  }
  return $({ name, range })`Invalid version range for {{ name }}: {{ range }}`
}

const getBadge = (p: any) => {
  if (p.isBroken) return $$`plugin-store.tags.broken`
  if (isPeerBlocked(p)) return $`⚠️ Not loaded`
  if (isInstalledKey(p._key)) return $$`plugin-store.tags.installed`
  return $`Incompatible`
}

// actions
const enablePlugin = async (registry: string, id: string) => {
  try {
    await ctx.store.installAndSetPreference(registry, id)
  } catch (error: any) {
    if (error?.name !== 'PluginPeerError') throw error
    const pkg: PluginStorePackage = error.pkg
    ctx.modal.notify('warning', {
      title: $({ name: pkg.name || pkg.id })`{{ name }} cannot be installed`,
      content: (error.problems as PeerProblem[]).map(describeProblem).join('\n'),
    })
  }
}
const disablePlugin = async (registry: string, id: string) => {
  ctx.store.uninstallAndRemovePreference(registry, id)
}
const togglePlugin = (registry: string, id: string) =>
  isInstalledKey(makeKey(registry, id)) ? disablePlugin(registry, id) : enablePlugin(registry, id)
const togglePluginByKey = (p: any) => togglePlugin(p.registry, p.id)

const refreshRegistries = async () => {
  if (isRefreshing.value) return
  if (registryInfos.value.length === 0) {
    ctx.modal.notify('info', {
      content: 'No registry configured. Please add a registry first.',
    })
    return
  }

  isRefreshing.value = true
  const results = await ctx.store.refreshAllRegistryCaches()
  const okResults = Object.entries(results).filter(([_, r]) => r !== null)
  registryInfos.value = okResults.map(([url, r]) => ({
    ...r!,
    registryUrl: url,
  }))
  const failedUrls = Object.entries(results)
    .filter(([_, r]) => r === null)
    .map(([url]) => url)
  isRefreshing.value = false

  if (okResults.length === 0) {
    ctx.modal.notify('error', {
      content: 'All registries failed to refresh',
    })
  } else {
    ctx.modal.notify('success', {
      content: `${okResults.length} ${okResults.length === 1 ? 'registry' : 'registries'} refreshed successfully.`,
    })
    if (failedUrls.length > 0) {
      ctx.modal.notify('warning', {
        content: `${failedUrls.length} ${failedUrls.length === 1 ? 'registry' : 'registries'} failed to refresh:\n${failedUrls.join('\n')}`,
      })
    }
  }
}

// init
const init = async () => {
  firstInit.value = false
  const urls = (await ctx.store.ctx.preferences.get('pluginStore.registries')) || []
  const regResults = await Promise.allSettled(
    urls.map(async (url: string) => ({
      ...(await ctx.store.getRegistryInfo(url)),
      registryUrl: url,
    }))
  )
  registryInfos.value = regResults
    .filter((r) => r.status === 'fulfilled')
    .map((r) => (r as PromiseFulfilledResult<RegistryWithUrl>).value)

  installedPlugins.value = (await ctx.preferences.get('pluginStore.plugins')) || []

  firstInit.value = true
}

function onPreferencesChanged(payload: { changes: Record<string, unknown> }) {
  const regs = payload.changes['pluginStore.registries'] as string[]
  const plugins = payload.changes['pluginStore.plugins'] as PluginIdentifier[]
  if (Array.isArray(plugins)) installedPlugins.value = plugins
  if (Array.isArray(regs)) {
    init()
  }
}

const bumpPeerTick = () => {
  peerTick.value++
}
const peerListeners: (() => void)[] = []

onMounted(() => {
  init()
  ctx.on('preferences/changed', onPreferencesChanged)
  peerListeners.push(
    ctx.on('plugin-store/peer-status-changed', bumpPeerTick),
    ctx.on('plugin-store/plugin-installed', bumpPeerTick),
    ctx.on('plugin-store/plugin-uninstalled', bumpPeerTick)
  )
})
onBeforeUnmount(() => {
  peerListeners.forEach((dispose) => dispose())
})
</script>

<style scoped lang="scss">
@use './style.scss' as *;

.plugin-info {
  flex: 1;
  min-width: 0;
}
.plugin-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.375rem;
}
.registry-tag {
  color: var(--ipe-modal-accent);
  background: color-mix(in srgb, var(--ipe-modal-accent) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--ipe-modal-accent) 18%, transparent);
  text-decoration: none;
  transition: all 0.2s ease;
  &:hover {
    background: color-mix(in srgb, var(--ipe-modal-accent) 12%, transparent);
    border-color: color-mix(in srgb, var(--ipe-modal-accent) 30%, transparent);
  }
  &.broken {
    text-decoration: line-through;
    opacity: 0.65;
    cursor: not-allowed;
  }
}
.plugin-id {
  &.broken {
    opacity: 0.65;
    text-decoration: line-through;
  }
}
.plugin-desc {
  font-size: 0.8125rem;
  color: var(--ipe-modal-muted);
  margin-bottom: 0.5rem;
  line-height: 1.6;
  &.broken-desc {
    color: color-mix(in srgb, var(--ipe-modal-warning) 80%, var(--ipe-modal-text));
    font-style: italic;
  }
}
.plugin-peer-problems {
  margin: 0 0 0.5rem;
  padding-left: 1.25em;
  list-style: disc;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: color-mix(in srgb, var(--ipe-modal-warning) 80%, var(--ipe-modal-text));
}
.plugin-meta {
  font-size: 0.75rem;
  color: var(--ipe-modal-muted);
  display: flex;
  gap: 1rem;
  align-items: center;
  .version {
    font-family: monospace;
    font-weight: 500;
    color: color-mix(in srgb, var(--ipe-modal-text) 80%, var(--ipe-modal-muted));
  }
  .author {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .license {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
}
</style>
