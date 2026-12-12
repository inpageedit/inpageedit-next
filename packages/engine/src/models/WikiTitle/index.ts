import { WikiSiteInfo } from '../../types/WikiMetadata'
import { wikiUrlencode } from '../../utils/url.js'

// 使用 WeakMap 避免内存泄漏
const caches = new WeakMap<WikiSiteInfo, WikiTitleConstructor>()

// 命名空间查找索引
interface NamespaceIndex {
  byName: Map<string, number>
  byCanonical: Map<string, number>
  byAlias: Map<string, number>
  byNormalized: Map<string, number> // 标准化索引：全小写+下划线格式
}

// 特殊页面别名索引
interface SpecialPageIndex {
  byRealName: Map<string, string> // realname -> realname
  byAlias: Map<string, string> // alias -> realname
  byNormalized: Map<string, string> // normalized -> realname
}

export interface IWikiTitle {
  /**
   * Get db key without namespace prefix
   * e.g. "template:hello world" -> "Hello_world"
   */
  getMainDBKey(): string

  /**
   * Get page name without namespace prefix
   * e.g. "template:hello world" -> "Hello world"
   */
  getMainText(): string

  /**
   * Get db key with namespace prefix
   * e.g. "template:hello world" -> "Template:Hello_world"
   */
  getPrefixedDBKey(): string

  /**
   * Get page name with namespace prefix
   * e.g. "template:hello world" -> "Template:Hello world"
   */
  getPrefixedText(): string

  // Shortcuts
  toText: () => string
  toString: () => string

  /**
   * Get namespace ID
   * e.g. "template:hello world" -> 10
   */
  getNamespaceId(): number

  /**
   * Get namespace text
   * e.g. "template:hello world" -> "Template"
   */
  getNamespaceText(): string

  /**
   * Get namespace db key
   * e.g. "template talk:hello world" -> "Template_talk"
   */
  getNamespaceDBKey(): string

  /**
   * Get subject page
   * If current page is subject page, return itself
   * e.g. "template talk:hello world" -> new WikiTitle("Template:Hello world")
   */
  getSubjectPage(): IWikiTitle

  /**
   * Get talk page
   * If current page is talk page, return itself
   * If current page cannot have talk page, return null
   * e.g. "template:hello world" -> new WikiTitle("Template talk:Hello world")
   */
  getTalkPage(): IWikiTitle | null

  /**
   * Get URL of the page
   * e.g. "template:hello world" -> "https://example.com/wiki/Template:Hello_world"
   */
  getURL(params?: Record<string, string> | URLSearchParams): URL

  /**
   * Reset current title with given title string
   */
  setTitle(title: string): IWikiTitle

  /**
   * Set main title, keep current ns, update dbkey
   */
  setMainText(mainTitle: string): IWikiTitle

  /**
   * Set namespace by text
   */
  setNamespaceText(namespaceText: string): IWikiTitle

  /**
   * Set namespace by ID
   */
  setNamespaceId(namespaceId: number): IWikiTitle

  /**
   * Check if the title is equal to another title
   */
  equals(other: IWikiTitle | string): boolean

  /**
   * Check if the title is specific special page
   * e.g. "Special:Diff" is "差异" or "diff" -> true
   */
  isSpecial(alia: string): boolean

  newTitle(title: string, namespace?: number): IWikiTitle
}

export interface WikiTitleConstructor {
  new (title: string, namespace?: number): IWikiTitle
  create(title: string, namespace?: number): IWikiTitle
}

// 工具函数
const titleUtils = {
  toDBKey: (text: string): string => text.replace(/ /g, '_'),
  toNormalText: (text: string): string => text.replace(/_/g, ' '),
  // Match MediaWiki's core title whitespace set rather than treating every control as a space.
  normalize: (text: string): string => text
    .normalize('NFC')
    .replace(/[\u200e\u200f\u202a-\u202e]+/g, '')
    .replace(/[ _\u00a0\u1680\u180e\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, ' ')
    .replace(/^ | $/g, ''),
  ensureCase: (text: string, caseType: string): string => {
    if (caseType === 'first-letter') {
      const code = text.codePointAt(0)
      if (code === undefined) return text
      const first = String.fromCodePoint(code)
      return first.toUpperCase() + text.slice(first.length)
    } else {
      return text
    }
  },
}

// 特殊页面工具函数
const specialPageUtils = {
  /**
   * 标准化特殊页面名称：转换为全小写
   */
  normalizeSpecialPageName: (name: string): string => {
    return name.toLowerCase()
  },

  /**
   * 构建特殊页面别名索引
   */
  buildSpecialPageIndex: (metadata: WikiSiteInfo): SpecialPageIndex => {
    const byRealName = new Map<string, string>()
    const byAlias = new Map<string, string>()
    const byNormalized = new Map<string, string>()

    for (const specialPage of metadata.specialpagealiases) {
      const realName = specialPage.realname
      byRealName.set(realName, realName)

      // 添加标准化索引
      const normalizedRealName = specialPageUtils.normalizeSpecialPageName(realName)
      byNormalized.set(normalizedRealName, realName)

      // 处理别名
      for (const alias of specialPage.aliases) {
        byAlias.set(alias, realName)

        // 添加标准化的别名索引
        const normalizedAlias = specialPageUtils.normalizeSpecialPageName(alias)
        byNormalized.set(normalizedAlias, realName)
      }
    }

    return { byRealName, byAlias, byNormalized }
  },

  /**
   * 查找特殊页面的真实名称
   */
  findSpecialPageRealName: (name: string, index: SpecialPageIndex): string | null => {
    // 提取主部分（忽略子页面）
    const mainPart = name.split('/')[0]

    // 首先尝试原始输入（精确匹配）
    let result = index.byRealName.get(mainPart) ?? index.byAlias.get(mainPart)
    if (result !== undefined) {
      return result
    }

    // 标准化输入并查找
    const normalized = specialPageUtils.normalizeSpecialPageName(mainPart)
    return index.byNormalized.get(normalized) ?? null
  },
}

// 命名空间工具函数
const namespaceUtils = {
  /**
   * 标准化命名空间文本：转换为全小写+下划线格式
   */
  normalizeNamespaceText: (text: string): string => {
    return text
      .replace(/[_\s]+/g, '_') // 将空格和下划线统一为下划线
      .toLowerCase()
      .replace(/^_+|_+$/g, '') // 移除首尾下划线
  },

  buildIndex: (metadata: WikiSiteInfo): NamespaceIndex => {
    const byName = new Map<string, number>()
    const byCanonical = new Map<string, number>()
    const byAlias = new Map<string, number>()
    const byNormalized = new Map<string, number>()

    // 构建命名空间索引
    for (const [id, ns] of Object.entries(metadata.namespaces)) {
      const nsId = parseInt(id)
      byName.set(ns.name, nsId)
      byCanonical.set(ns.canonical ?? '', nsId)

      // 添加标准化索引
      const normalizedName = namespaceUtils.normalizeNamespaceText(ns.name)
      const normalizedCanonical = namespaceUtils.normalizeNamespaceText(ns.canonical ?? '')
      byNormalized.set(normalizedName, nsId)
      byNormalized.set(normalizedCanonical, nsId)
    }

    // 构建别名索引
    for (const alias of metadata.namespacealiases) {
      byAlias.set(alias.alias, alias.id)

      // 添加标准化的别名索引
      const normalizedAlias = namespaceUtils.normalizeNamespaceText(alias.alias)
      byNormalized.set(normalizedAlias, alias.id)
    }

    return { byName, byCanonical, byAlias, byNormalized }
  },

  findNamespaceId: (namespaceText: string, index: NamespaceIndex): number | null => {
    // 首先尝试原始输入（精确匹配）
    let result =
      index.byName.get(namespaceText) ??
      index.byCanonical.get(namespaceText) ??
      index.byAlias.get(namespaceText)
    if (result !== undefined) {
      return result
    }

    // 标准化输入并查找
    const normalized = namespaceUtils.normalizeNamespaceText(namespaceText)
    return index.byNormalized.get(normalized) ?? null
  },

  isTalkPage: (ns: number): boolean => ns % 2 === 1 && ns > 0,

  getDefaultNamespaceInfo: (ns: number) => ({
    id: ns,
    name: '',
    canonical: '',
    case: 'first-letter' as const,
    content: false,
    nonincludable: false,
    subpages: false,
  }),
}

/** @param baseUrl absolute `$wgServer` of the same wiki (`WikiMetadataService.baseUrl`) */
export function createWikiTitleModel(
  metadata: WikiSiteInfo,
  baseUrl: string
): WikiTitleConstructor {
  const exists = caches.get(metadata)
  if (exists) {
    return exists
  }

  // 预建命名空间索引
  const namespaceIndex = namespaceUtils.buildIndex(metadata)
  // 预建特殊页面索引
  const specialPageIndex = specialPageUtils.buildSpecialPageIndex(metadata)

  class WikiTitle implements IWikiTitle {
    static readonly _meta = metadata
    static readonly _namespaceIndex = namespaceIndex
    static readonly _specialPageIndex = specialPageIndex

    #title = ''
    #ns = 0

    constructor(title: string, namespace?: number) {
      this.assignTitle(title, namespace)
    }

    static create(title: string, namespace?: number): WikiTitle {
      return new WikiTitle(title, namespace)
    }
    newTitle = WikiTitle.create.bind(WikiTitle)

    private parseTitlePrefix(rawTitle: string): { namespaceId: number; mainTitle: string } | null {
      const colonIndex = rawTitle.indexOf(':')
      if (colonIndex <= 0) return null
      const namespaceId = namespaceUtils.findNamespaceId(
        rawTitle.substring(0, colonIndex),
        WikiTitle._namespaceIndex
      )
      if (namespaceId === null) return null
      return { namespaceId, mainTitle: rawTitle.substring(colonIndex + 1) }
    }

    private validateNamespace(namespace: number): void {
      if (!Number.isSafeInteger(namespace) ||
          (namespace !== 0 && !Object.prototype.hasOwnProperty.call(WikiTitle._meta.namespaces, namespace))) {
        throw new Error('Invalid namespace')
      }
    }

    private assignMain(title: string, namespace: number): void {
      const normalized = titleUtils.normalize(title)
      if (!normalized) throw new Error('Invalid title')
      this.validateNamespace(namespace)
      this.#title = normalized
      this.#ns = namespace
    }

    private assignTitle(title: string, namespace?: number): void {
      let normalized = titleUtils.normalize(title)
      if (namespace === undefined && normalized.startsWith(':')) {
        normalized = normalized.slice(1)
      }
      const parsed = this.parseTitlePrefix(normalized)
      if (parsed && (namespace === undefined || parsed.namespaceId === namespace)) {
        this.assignMain(parsed.mainTitle, parsed.namespaceId)
      } else {
        this.assignMain(normalized, namespace ?? 0)
      }
    }

    private getNamespaceInfo() {
      return (
        WikiTitle._meta.namespaces[this.#ns] ?? namespaceUtils.getDefaultNamespaceInfo(this.#ns)
      )
    }

    /**
     * 若为特殊页面，返回解析后的真实主名（含子页面）；否则返回 null
     */
    private resolveSpecialFullTitle(): string | null {
      if (this.#ns !== -1) return null
      const realName = specialPageUtils.findSpecialPageRealName(
        this.#title,
        WikiTitle._specialPageIndex
      )
      if (!realName) return null
      const subPage = this.#title.includes('/')
        ? this.#title.substring(this.#title.indexOf('/'))
        : ''
      return realName + subPage
    }

    /**
     * 将主标题格式化为输出内容（文本或 DBKey），并做大小写规范化
     */
    private formatMainForOutput(mode: 'text' | 'db'): string {
      const nsInfo = this.getNamespaceInfo()
      const resolved = this.resolveSpecialFullTitle()
      const base = resolved ?? this.#title
      const converted = mode === 'db' ? titleUtils.toDBKey(base) : titleUtils.toNormalText(base)
      return titleUtils.ensureCase(converted, nsInfo.case)
    }

    getMainDBKey(): string {
      return this.formatMainForOutput('db')
    }

    getMainText(): string {
      return this.formatMainForOutput('text')
    }

    private getMainRootText(): string {
      return this.getMainText().split('/')[0]
    }

    getPrefixedDBKey(): string {
      if (this.#ns === 0) {
        return this.getMainDBKey()
      }
      return `${this.getNamespaceDBKey()}:${this.getMainDBKey()}`
    }

    getPrefixedText(): string {
      if (this.#ns === 0) {
        return this.getMainText()
      }
      return `${this.getNamespaceText()}:${this.getMainText()}`
    }

    // aliases
    toText = this.getPrefixedText.bind(this)
    toString = this.getPrefixedDBKey.bind(this)

    getNamespaceId(): number {
      return this.#ns
    }

    getNamespaceText(): string {
      return this.getNamespaceInfo().name ?? ''
    }
    getNamespaceDBKey(): string {
      const nsInfo = this.getNamespaceInfo()
      return titleUtils.ensureCase(titleUtils.toDBKey(this.getNamespaceText()), nsInfo.case)
    }

    getSubjectPage(): IWikiTitle {
      if (namespaceUtils.isTalkPage(this.#ns)) {
        const subjectNs = this.#ns - 1
        return new WikiTitle(this.#title, subjectNs)
      }
      return this
    }

    getTalkPage(): IWikiTitle | null {
      if (namespaceUtils.isTalkPage(this.#ns)) {
        return this
      }

      // 特殊页面和媒体页面没有讨论页
      if (this.#ns < 0) {
        return null
      }

      const talkNs = this.#ns + 1
      const talkNsInfo = WikiTitle._meta.namespaces[talkNs.toString()]
      if (!talkNsInfo) {
        return null
      }

      return new WikiTitle(this.#title, talkNs)
    }

    getURL(params?: Record<string, string> | URLSearchParams): URL {
      const prefixedDbKey = this.getPrefixedDBKey()
      return this.buildArticleURL(prefixedDbKey, params)
    }

    /**
     * 构建文章 URL 并附加查询参数
     */
    private buildArticleURL(
      prefixedDbKey: string,
      params?: Record<string, string> | URLSearchParams
    ): URL {
      const articlePath = WikiTitle._meta.general.articlepath
      const encoded = wikiUrlencode(prefixedDbKey)
      // A replacer function: a string replacement would read `$&`, `$'`… in the title as patterns
      const path = articlePath.replace('$1', () => encoded)
      const url = new URL(path, baseUrl)
      if (params) {
        const searchParams =
          params instanceof URLSearchParams ? params : new URLSearchParams(params)
        searchParams.forEach((value, key) => {
          url.searchParams.set(key, value)
        })
      }
      return url
    }

    setTitle(title: string): this {
      this.assignTitle(title)
      return this
    }

    setMainText(text: string): this {
      this.assignMain(text, this.#ns)
      return this
    }

    setNamespaceText(namespaceText: string): this {
      const namespaceId = namespaceUtils.findNamespaceId(namespaceText, WikiTitle._namespaceIndex)
      if (namespaceId !== null) this.setNamespaceId(namespaceId)
      return this
    }

    setNamespaceId(namespaceId: number): this {
      this.validateNamespace(namespaceId)
      this.#ns = namespaceId
      return this
    }

    equals(other: IWikiTitle | string): boolean {
      if (typeof other === 'string') {
        other = new WikiTitle(other)
      }
      return this.getPrefixedDBKey() === other.getPrefixedDBKey()
    }

    isSpecial(alia: string): boolean {
      // 如果不是特殊页面命名空间，直接返回 false
      if (this.#ns !== -1) {
        return false
      }
      const targetTitle = new WikiTitle(alia, -1)
      return this.getMainRootText() === targetTitle.getMainRootText()
    }

    toJSON(): Record<string, any> {
      return {
        ns: this.#ns,
        text: this.getMainText(),
        title: this.getPrefixedText(),
        url: this.getURL().toString(),
        isSpecial: this.#ns < 0,
      }
    }
  }

  caches.set(metadata, WikiTitle)
  return WikiTitle
}
