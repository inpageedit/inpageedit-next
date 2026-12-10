import { Inject, InPageEdit } from '@/InPageEdit'
import { Endpoints } from '@/constants/endpoints.js'
import './style.scss'

/**
 * Announces InPageEdit 1.0 in the 0.19 line: a banner in the preferences panel for everyone, and
 * a one-time toast for users who can edit site scripts (they maintain the gadgets that need work).
 *
 * The strings ship with the code instead of the remote i18n index: the notice must read correctly
 * the day it is released, before any translation round.
 */
const NOTICE_URL = `${Endpoints.HOME_URL}guide/v1`
const ADMIN_TOAST_KEY = 'next-notice/admin-toast-shown'
/** Shared with 1.0, which reads it to know which version a user comes from. */
const LAST_VERSION_KEY = 'InPageEdit:lastVersion'

const MESSAGES = {
  en: {
    title: 'InPageEdit 1.0 is coming',
    banner:
      'InPageEdit 1.0 will soon replace this version, with breaking changes. Your settings migrate automatically, but gadgets, site scripts and plugins written for 0.19 need updates.',
    admin:
      'You can edit this wiki’s scripts. Before 1.0 becomes the default, check the gadgets and site scripts that load or customise InPageEdit.',
    link: 'What to do, and how to try 1.0 now',
    downgradedTitle: 'Back on InPageEdit 0.19',
    downgraded:
      'This wiki last ran InPageEdit {previous} for you. Its settings were moved to 1.0 and are not used by this version: import your backup from the Sync tab to restore them.',
  },
  'zh-hans': {
    title: 'InPageEdit 1.0 即将到来',
    banner:
      'InPageEdit 1.0 即将取代当前版本，其中包含不兼容的改动。你的设置会自动迁移，但为 0.19 编写的小工具、站点脚本和插件需要适配。',
    admin:
      '你可以编辑本站的脚本。在 1.0 成为默认版本之前，请检查站点中加载或定制 InPageEdit 的小工具和脚本。',
    link: '需要做什么，以及如何提前试用 1.0',
    downgradedTitle: '已退回 InPageEdit 0.19',
    downgraded:
      '你上次在本站运行的是 InPageEdit {previous}。设置已迁移到 1.0，当前版本不再使用它们：可以在「同步」分页导入之前的备份来恢复。',
  },
  'zh-hant': {
    title: 'InPageEdit 1.0 即將到來',
    banner:
      'InPageEdit 1.0 即將取代目前版本，其中包含不相容的變更。你的設定會自動遷移，但為 0.19 編寫的小工具、站點腳本和外掛需要調整。',
    admin:
      '你可以編輯本站的腳本。在 1.0 成為預設版本之前，請檢查站點中載入或自訂 InPageEdit 的小工具和腳本。',
    link: '需要做什麼，以及如何搶先試用 1.0',
    downgradedTitle: '已退回 InPageEdit 0.19',
    downgraded:
      '你上次在本站執行的是 InPageEdit {previous}。設定已遷移到 1.0，目前版本不再使用它們：可以在「同步」分頁匯入先前的備份來還原。',
  },
  ja: {
    title: 'InPageEdit 1.0 がまもなく登場',
    banner:
      'InPageEdit 1.0 は近日中にこのバージョンを置き換えます。互換性のない変更を含みます。設定は自動で移行されますが、0.19 向けのガジェット、サイトスクリプト、プラグインは対応が必要です。',
    admin:
      'あなたはこのウィキのスクリプトを編集できます。1.0 が既定になる前に、InPageEdit を読み込む・カスタマイズするガジェットとサイトスクリプトを確認してください。',
    link: 'やるべきことと、1.0 を先行して試す方法',
    downgradedTitle: 'InPageEdit 0.19 に戻りました',
    downgraded:
      '前回このウィキでは InPageEdit {previous} が動作していました。設定は 1.0 に移行済みで、このバージョンでは使われません。「同期」タブからバックアップをインポートすると復元できます。',
  },
}

function pickMessages(language: string) {
  const lang = (language || '').toLowerCase()
  if (lang.startsWith('zh')) {
    return /^zh-(hant|tw|hk|mo)/.test(lang) ? MESSAGES['zh-hant'] : MESSAGES['zh-hans']
  }
  if (lang.startsWith('ja')) return MESSAGES.ja
  return MESSAGES.en
}

@Inject(['wiki', 'modal', 'i18n', 'storage'])
export class PluginNextNotice extends BasePlugin {
  constructor(public ctx: InPageEdit) {
    super(ctx, {}, 'next-notice')
  }

  protected start() {
    this.ctx.on('preferences-ui/modal-shown', ({ modal }) => {
      modal.get$content().prepend(this.createBanner())
    })
    this.showAdminToastOnce()
    this.recordVersion()
  }

  /** The 1.x version recorded before this one ran, if any: its settings were migrated away. */
  private downgradedFrom?: string

  /**
   * Remember this version for 1.0, but never over a 1.x record. A page can run both versions:
   * 0.19.2 starts first and 1.0 replaces it moments later, so a record or a toast written at
   * startup would flip on every page load. The way back from 1.x is told in the preferences
   * banner instead, which only a 0.19 that kept the page can open.
   */
  private recordVersion() {
    try {
      const previous = localStorage.getItem(LAST_VERSION_KEY)
      if (previous && /^[1-9]\d*\./.test(previous)) this.downgradedFrom = previous
      else localStorage.setItem(LAST_VERSION_KEY, this.ctx.version)
    } catch {}
  }

  private get messages() {
    return pickMessages(this.ctx.i18n.language)
  }

  private createLink() {
    return (
      <a className="ipe-next-notice__link" href={NOTICE_URL} target="_blank" rel="noopener">
        {this.messages.link}
      </a>
    )
  }

  private createBanner() {
    const m = this.messages
    return (
      <div className="ipe-next-notice" role="note">
        <strong>{m.title}</strong>
        <p>{m.banner}</p>
        {this.downgradedFrom ? (
          <p>
            <strong>{m.downgradedTitle}</strong>
            <br />
            {m.downgraded.replace('{previous}', this.downgradedFrom)}
          </p>
        ) : null}
        <p>{this.createLink()} →</p>
      </div>
    ) as HTMLElement
  }

  private async showAdminToastOnce() {
    if (!this.ctx.wiki.hasAnyRight('editsitejs', 'editinterface')) return
    if (await this.ctx.storage.simpleKV.get(ADMIN_TOAST_KEY)) return
    await this.ctx.storage.simpleKV.set(ADMIN_TOAST_KEY, 1)
    const m = this.messages
    this.ctx.modal.notify('info', {
      title: m.title,
      content: (
        <div>
          <p>{m.admin}</p>
          <p>{this.createLink()} →</p>
        </div>
      ) as HTMLElement,
      closeAfter: 0,
    })
  }
}
