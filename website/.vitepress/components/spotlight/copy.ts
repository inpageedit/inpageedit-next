/**
 * Every visible string of the spotlight, per language. The step demos read `demo` when they are
 * installed, so the code shown in spotlight/1.0.md (one slot per language) must use the same text.
 */
export const COPY = {
  zh: {
    langSwitch: 'English',
    opening: {
      badge: '1.0 正式发布',
      slogan: '推倒重来，用积木拼出你的编辑器',
      explore: '看看有什么新东西',
      tryCanary: '立即安装',
      replay: '再拆一次',
    },
    oldWindow: {
      title: '编辑：Example',
      lines: [
        "'''Example''' 是一个示例页面。",
        '== 简介 ==',
        '{{Notice}}',
        '[[File:Example.png|thumb]]',
      ],
      summary: '摘要：[InPageEdit] 没有编辑摘要',
      minor: '这是一个小编辑',
      watch: '监视本页',
      buttons: ['取消', '差异', '预览', '保存'],
    },
    act1: {
      kicker: '第一幕',
      title: '可爱积木风，整个换新',
      text: '厚边按钮按下去会下沉，边角圆润，颜色鲜亮，整个界面像一盒刚拆封的积木。设置面板和插件商店也一起重做了：插件的设置收进各自的齿轮里，被站点锁定的设置会告诉你是谁锁的。',
      settings: '打开设置面板',
      market: '逛逛插件商店',
      toolbox: '展开工具盒',
      keys: ['编辑', '预览', '差异', '移动', '上传', '设置'],
      hint: '按一下试试，会下沉的哦',
    },
    act2: {
      kicker: '第二幕',
      title: '快速编辑，换了个新窗口',
      points: [
        '窗口可以拖着走，也能同时开好几个，并排对照着改',
        '编辑、预览、差异、模板、图片、链入，选项卡一键切换',
        '手机上自动全屏，拇指也好按',
      ],
      open: '打开快速编辑',
      another: '再开一个',
      windowTitle: '编辑：Example',
      tabs: ['编辑', '预览', '差异', '模板', '图片', '链入'],
    },
    act3: {
      kicker: '第三幕',
      title: '顺手的工具，一块块补齐',
      go: '试一试 →',
      tools: [
        {
          title: '快速上传',
          text: '一次传一堆文件，每个文件单独改名、写描述、选许可协议；截图直接粘贴进编辑框。',
        },
        {
          title: '使用情况',
          text: '这页用了哪些模板和图片、谁链接了它、谁嵌入了它，在快速编辑里切个选项卡就能看。',
        },
        { title: '快速移动', text: '讨论页和子页面默认一起搬，和 MediaWiki 的移动页面表单一样。' },
        {
          title: '快速差异',
          text: '不用跳页面就能看差异；IP、导入的用户和被删除的修订信息都按 MediaWiki 的样子显示。',
        },
      ],
    },
    act4: {
      kicker: '第四幕',
      title: '写插件，像搭积木一样',
      text: '往下滚，左边的代码会一段段装进这个页面里正在运行的 IPE；往回滚，它们又会被干净地拆掉。',
      status: '已安装 {n} / {total} 个插件',
      openWindow: '打开窗口看看',
      reopen: '把窗口找回来',
      openSettings: '⚙️ 打开它的设置',
      steps: [
        {
          title: '往工具盒里加一个按钮',
          desc: '右下角的工具盒多了一块积木，点它会打开示例页的快速编辑。',
        },
        {
          title: '往快速编辑窗口里放点东西',
          desc: '窗口留好了插槽（slots），插件往里放内容，不用去翻 DOM。',
        },
        { title: '再加一个选项卡', desc: '「字数」选项卡出现在「编辑」旁边。' },
        { title: '改写界面文案', desc: '覆盖 IPE 自己的文案：窗口标题立刻变了，不用刷新。' },
        {
          title: '注册设置项和表单',
          desc: '声明一个设置项，设置面板里就有了它的表单。点舞台上的按钮改一下问候语，保存后窗口里跟着变。往回滚动，插件被卸载，它加的东西也一起消失。',
        },
      ],
      dev: [
        {
          title: '在线上 wiki 里热更新',
          text: '本地起一个开发服务器，加载进任意装了 IPE 1.0 的 wiki。改一行代码，只有这个插件被替换，不用刷新页面。',
        },
        {
          title: '插件发到 npm',
          text: '用 TypeScript 写、打包、发布，放进自己的注册表，用户在插件商店里一键安装。',
        },
        {
          title: '让编程助手来写',
          text: 'IPE 给编程助手准备了 skills 和 llms.txt，让它先读一遍，写出来的就是 1.0 的写法。',
        },
      ],
    },
    demo: {
      buttonTip: '打开示例页',
      notice: '👋 这条提示是插件放进来的',
      tab: '字数',
      count: '共 {n} 个字符',
      titleOverride: '积木编辑',
      greetingLabel: '问候语',
      greeting: '你好，积木！',
    },
    ending: {
      kicker: '现在就用上',
      title: '现在就把 1.0 装上',
      text: '站点已经用不带版本号的地址加载 IPE 的话，刷新页面就是 1.0。否则把下面这段放进你的 Special:MyPage/common.js：',
      links: [
        { text: '1.0 有什么新变化', href: '/guide/v1' },
        { text: '用户迁移指南', href: '/guide/migration-1.0' },
        { text: '开发者迁移指南', href: '/development/migration-1.0' },
      ],
    },
  },
  en: {
    langSwitch: '中文',
    opening: {
      badge: '1.0 is out',
      slogan: 'Rebuilt from scratch: snap together your own editor',
      explore: "See what's new",
      tryCanary: 'Install now',
      replay: 'Break it again',
    },
    oldWindow: {
      title: 'Edit: Example',
      lines: [
        "'''Example''' is an example page.",
        '== Intro ==',
        '{{Notice}}',
        '[[File:Example.png|thumb]]',
      ],
      summary: 'Summary: [InPageEdit] No edit summary',
      minor: 'This is a minor edit',
      watch: 'Watch this page',
      buttons: ['Cancel', 'Diff', 'Preview', 'Save'],
    },
    act1: {
      kicker: 'Act 1',
      title: 'A brand-new, brick-built look',
      text: 'Chunky buttons sink when pressed, corners are round, colours are bright: the whole UI feels like a freshly opened box of bricks. Settings and the plugin store are rebuilt too: each plugin keeps its settings behind its own gear, and a setting locked by your wiki tells you who locked it.',
      settings: 'Open settings',
      market: 'Browse the plugin store',
      toolbox: 'Open the toolbox',
      keys: ['Edit', 'Preview', 'Diff', 'Move', 'Upload', 'Settings'],
      hint: 'Press one: it sinks',
    },
    act2: {
      kicker: 'Act 2',
      title: 'Quick Edit, in a new window',
      points: [
        'Drag windows around and open several side by side',
        'Edit, preview, diff, templates, images, backlinks: one tab away',
        'Full screen on phones, easy on thumbs',
      ],
      open: 'Open Quick Edit',
      another: 'Open another',
      windowTitle: 'Edit: Example',
      tabs: ['Edit', 'Preview', 'Diff', 'Templates', 'Images', 'Links'],
    },
    act3: {
      kicker: 'Act 3',
      title: 'Handy tools, brick by brick',
      go: 'Try it →',
      tools: [
        {
          title: 'Quick Upload',
          text: 'Upload a batch of files, each with its own name, description and license; paste screenshots straight into the editor.',
        },
        {
          title: 'Usage',
          text: 'Which templates and images a page uses, who links to it and who transcludes it: one tab in Quick Edit.',
        },
        {
          title: 'Quick Move',
          text: 'Moves the talk page and subpages along by default, like MediaWiki’s own move form.',
        },
        {
          title: 'Quick Diff',
          text: 'Diffs without leaving the page; IPs, imported users and deleted revision details show the way MediaWiki shows them.',
        },
      ],
    },
    act4: {
      kicker: 'Act 4',
      title: 'Plugins snap together like bricks',
      text: 'Scroll down and each piece of code on the left is installed into the IPE running on this very page; scroll back up and it is cleanly taken apart.',
      status: '{n} / {total} plugins installed',
      openWindow: 'Open the window',
      reopen: 'Bring the window back',
      openSettings: '⚙️ Open its settings',
      steps: [
        {
          title: 'Add a toolbox button',
          desc: 'A new brick joins the toolbox; it opens Quick Edit on the example page.',
        },
        {
          title: 'Put something in the Quick Edit window',
          desc: 'Windows offer slots: plugins fill them, no DOM digging.',
        },
        { title: 'Add a tab', desc: 'A "Stats" tab appears next to "Edit".' },
        {
          title: 'Rewrite the UI text',
          desc: 'Override IPE’s own messages: the window title changes at once, no reload.',
        },
        {
          title: 'Register a setting and its form',
          desc: 'Declare a setting and the settings panel shows its form. Change the greeting with the button on the stage; once saved, the window follows. Scroll back up: the plugins are disposed and everything they added goes with them.',
        },
      ],
      dev: [
        {
          title: 'Hot reload on a live wiki',
          text: 'Run a local dev server and load it into any wiki running IPE 1.0. Change a line and only that plugin is swapped, no page reload.',
        },
        {
          title: 'Publish plugins to npm',
          text: 'Write in TypeScript, bundle, publish, list it in your own registry: users install it from the store in one click.',
        },
        {
          title: 'Let your coding agent write it',
          text: 'IPE ships skills and an llms.txt for coding agents: have yours read them first and it writes 1.0 code.',
        },
      ],
    },
    demo: {
      buttonTip: 'Open the example page',
      notice: '👋 A plugin put this notice here',
      tab: 'Stats',
      count: '{n} characters',
      titleOverride: 'Brick Edit',
      greetingLabel: 'Greeting',
      greeting: 'Hello, bricks!',
    },
    ending: {
      kicker: 'Get it now',
      title: 'Install 1.0',
      text: 'If your wiki loads IPE from the unversioned URL, just reload the page. Otherwise add this to your Special:MyPage/common.js (the docs below are in Chinese):',
      links: [
        { text: "What's new in 1.0", href: '/guide/v1' },
        { text: 'Migration guide (users)', href: '/guide/migration-1.0' },
        { text: 'Migration guide (developers)', href: '/development/migration-1.0' },
      ],
    },
  },
}

export type Lang = keyof typeof COPY
export type Copy = (typeof COPY)[Lang]

/** `{name}` placeholders, as in IPE's messages */
export const fill = (text: string, params: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? ''))
