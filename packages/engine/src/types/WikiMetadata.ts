export interface WikiSiteInfo {
  general: WikiSiteGeneralInfo
  specialpagealiases: WikiSpecialPageAlias[]
  namespacealiases: WikiNameSpaceAlias[]
  magicwords: WikiMagicWord[]
  namespaces: Record<string, WikiNamespace>
  repos: WikiFileRepo[]
  /** Allowed upload file extensions. Optional: older MediaWiki / some foreign repos may omit it. */
  fileextensions?: { ext: string }[]
}

export interface WikiSiteGeneralInfo {
  mainpage: string
  base: string
  sitename: string
  mainpageisdomainroot: boolean
  logo: string
  generator: string
  phpversion: string
  phpsapi: string
  dbtype: string
  dbversion: string
  imagewhitelistenabled: boolean
  langconversion: boolean
  titleconversion: boolean
  linkprefixcharset: string
  linkprefix: string
  linktrail: string
  legaltitlechars: string
  invalidusernamechars: string
  allunicodefixes: boolean
  fixarabicunicode: boolean
  fixmalayalamunicode: boolean
  'git-hash'?: string
  'git-branch'?: string
  case: 'first-letter' | string // ?
  lang: string
  fallback?: {
    code: string
  }[]
  variants: {
    code: string
    name: string
  }[]
  rtl: boolean
  fallback8bitEncoding: string
  readonly: boolean
  writeapi: boolean
  maxarticlesize: number
  timezone: string
  timeoffset: number
  articlepath: string
  scriptpath: string
  script: string
  variantarticlepath: string | false
  server: string
  servername: string
  wikiid: string
  time: string
  misermode: boolean
  uploadsenabled: boolean
  maxuploadsize: number
  minuploadchunksize: number
  galleryoptions: {
    imagesPerRow: number
    imageWidth: number
    imageHeight: number
    captionLength: boolean
    showBytes: boolean
    showDimensions: boolean
    mode: 'traditional' | string // ?
  }
  thumblimits: Record<`${number}`, number>
  imagelimits: Record<`${number}`, { width: number; height: number }>
  favicon: string
  centralidlookupprovider: string
  allcentralidlookupproviders: string[]
  interwikimagic: boolean
  magiclinks: Record<string, boolean>
  categorycollation: 'uppercase' | string // ?
  citeresponsivereferences: boolean
}

export interface WikiSpecialPageAlias {
  realname: string
  aliases: string[]
}

export interface WikiNameSpaceAlias {
  id: number
  alias: string
}

export interface WikiNamespace {
  canonical?: string
  case: 'first-letter' | string // ?
  content: boolean
  id: number
  name: string
  namespaceprotection?: string
  nonincludable: boolean
  subpages: boolean
}

export interface WikiMagicWord {
  name: string
  aliases: string[]
  'case-sensitive': boolean
}

export interface WikiUserInfo extends Partial<Omit<WikiUserBlockInfo, 'blockpartial'>> {
  /** MediaWiki formatversion=1 uses an empty string for a present flag. */
  blockpartial?: boolean | ''
  id: number
  name: string
  groups: string[]
  rights: string[]
  options: WikiUserOptions
}

export interface WikiUserBlockInfo {
  /** System or composite blocks may have no local block ID. */
  blockid: number | null
  blockedby: string
  /** Zero identifies a block without an associated user account. */
  blockedbyid: number
  blockreason: string
  blockedtimestamp: string
  blockexpiry: string
  /** Only some pages, namespaces or actions are blocked. */
  blockpartial: boolean
}

type IntBool = 0 | 1
export interface WikiUserOptions {
  minordefault: IntBool
  watchcreations: IntBool
  watchdefault: IntBool
  watchdeletion: IntBool
  watchuploads: IntBool
  watchmoves: IntBool
  language: string
  [key: string]: unknown
}

export interface WikiFileRepo {
  name: string
  displayname: string
  rootUrl: string
  local: boolean
  url: string
  thumbUrl: string
  initialCapital: boolean
  scriptDirUrl: string
  canUpload: boolean
}
