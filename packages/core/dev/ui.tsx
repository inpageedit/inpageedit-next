// UI gallery: every IPE surface and control, light and dark side by side, for visual review.
// Shared components render for real; plugin surfaces (modal shell, toast, settings tabs,
// plugin-store rows, diff) reuse the markup and classes their plugins output.
import { render } from '@solidjs/web'
import { createSignal, For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import '@inpageedit/modal/style.css'
import '../src/styles/index.scss'
import '../src/plugins/preferences-ui/style.scss'
import '../src/plugins/plugin-store/style.scss'
import '../src/plugins/quick-diff/components/style.scss'
import { CheckBox, Field, RadioBox } from '../src/ui/form'
import { Alert } from '../src/ui/Alert'
import { Segmented } from '../src/ui/Segmented'
import { KeyCombo } from '../src/ui/KeyCombo'
import { ProgressBar } from '../src/ui/ProgressBar'
import { TwinSwapInput } from '../src/ui/TwinSwapInput'
import { IconEdit, IconQuickDiff, IconQuickEdit, IconUpload } from '../src/ui/icons'
import hostileSkin from './hostile-skin.css?raw'

const THEMES = ['light', 'dark'] as const

/** One gallery entry, drawn once per theme. */
function Specimen(props: { title: string; note?: string; children: () => JSX.Element }) {
  return (
    <section class="gallery-section">
      <h2>{props.title}</h2>
      {props.note && <p class="gallery-note">{props.note}</p>}
      <div class="gallery-row">
        <For each={THEMES}>
          {(theme) => (
            <div class="gallery-cell" data-ipe-theme={theme}>
              <div class="ipe-ui gallery-surface">{props.children()}</div>
            </div>
          )}
        </For>
      </div>
    </section>
  )
}

function ModalShell(props: {
  title: string
  class?: string
  compact?: boolean
  children: JSX.Element
  left?: JSX.Element
  right?: JSX.Element
}) {
  return (
    <div
      class={[
        'ipe-ui ipe-modal-modal__window ipe-modal-size--small gallery-window',
        props.compact && 'ipe-modal-compact-buttons',
        props.class,
      ]}
    >
      <div class="ipe-modal-modal__header">
        <h2 class="ipe-modal-modal__title">{props.title}</h2>
        <div class="ipe-modal-modal__icons">
          <button class="ipe-modal-modal__close" aria-label="Close">
            ×
          </button>
        </div>
      </div>
      <div class="ipe-modal-modal__content">{props.children}</div>
      <div class="ipe-modal-modal__footer">
        <div class="ipe-modal-modal__buttons ipe-modal-modal__buttons--left">{props.left}</div>
        <div class="ipe-modal-modal__buttons ipe-modal-modal__buttons--right">{props.right}</div>
      </div>
    </div>
  )
}

function Toast(props: {
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  text: string
}) {
  return (
    <div
      class={`ipe-ui ipe-modal-modal__window ipe-modal-size--auto ipe-modal-plugin--toast ipe-is-notify ipe-modal-type--${props.type}`}
    >
      <div class="ipe-modal-modal__header">
        <h2 class="ipe-modal-modal__title">
          <svg class="ipe-modal-notify-icon" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="12" r="9" />
          </svg>
          {props.title}
        </h2>
        <div class="ipe-modal-modal__icons">
          <button class="ipe-modal-modal__close">×</button>
        </div>
      </div>
      <div class="ipe-modal-modal__content">{props.text}</div>
    </div>
  )
}

function App() {
  const [hostile, setHostile] = createSignal(false)
  const toggleHostile = () => {
    setHostile(!hostile())
    document.getElementById('dev-hostile-skin')?.remove()
    if (hostile()) {
      const style = document.createElement('style')
      style.id = 'dev-hostile-skin'
      style.textContent = hostileSkin
      document.head.append(style)
    }
  }
  const [from, setFrom] = createSignal('Example')
  const [to, setTo] = createSignal('Example 2')

  return (
    <>
      <header class="gallery-header">
        <strong>IPE UI gallery</strong>
        <a href="/">← playground</a>
        <label>
          <input type="checkbox" checked={hostile()} onChange={toggleHostile} /> Hostile skin
        </label>
      </header>

      <main class="gallery-main">
        <Specimen
          title="Modal buttons"
          note=".ipe-modal-btn + ipe-is-primary / danger / ghost / text"
        >
          {() => (
            <div class="gallery-flex">
              <button class="ipe-modal-btn ipe-is-primary">Primary</button>
              <button class="ipe-modal-btn">Default</button>
              <button class="ipe-modal-btn ipe-is-danger">Danger</button>
              <button class="ipe-modal-btn ipe-is-ghost">Ghost</button>
              <button class="ipe-modal-btn ipe-is-ghost ipe-is-primary">Ghost primary</button>
              <button class="ipe-modal-btn ipe-is-text ipe-is-danger">Text danger</button>
              <button class="ipe-modal-btn ipe-is-primary" disabled>
                Disabled
              </button>
            </div>
          )}
        </Specimen>

        <Specimen title="Form fields" note="Field, text input, select, textarea, file input">
          {() => (
            <div class="gallery-stack">
              <Field label="Summary" help="Help text under the field" required>
                <input type="text" value="[IPE-NEXT] Quick edit" />
              </Field>
              <Field label="Placeholder / disabled">
                <div class="gallery-flex">
                  <input type="text" placeholder="Placeholder" />
                  <input type="text" value="Disabled" disabled />
                </div>
              </Field>
              <Field label="Select">
                <select>
                  <option>跟随我的 wiki 界面语言</option>
                  <option>English</option>
                </select>
              </Field>
              <Field label="Textarea (edit font: monospace)" error="An error message">
                <textarea class="mw-editfont-monospace" rows={3}>
                  {'== Heading ==\n{{Template}} [[Link]]'}
                </textarea>
              </Field>
              <input type="file" />
            </div>
          )}
        </Specimen>

        <Specimen title="Checkbox and radio" note="CheckBox / RadioBox from src/ui/form">
          {() => (
            <div class="gallery-stack">
              <div class="gallery-flex">
                <CheckBox checked={true}>Checked</CheckBox>
                <CheckBox checked={false}>Unchecked</CheckBox>
                <CheckBox checked={true} disabled>
                  Disabled
                </CheckBox>
              </div>
              <div class="gallery-flex">
                <RadioBox name={`r-${Math.random()}`} value="a" checked={true}>
                  遵循 MW 首选项
                </RadioBox>
                <RadioBox name={`r-${Math.random()}`} value="b" checked={false}>
                  保持当前状态
                </RadioBox>
              </div>
            </div>
          )}
        </Specimen>

        <Specimen title="Twin swap input" note="quick move / quick redirect">
          {() => (
            <TwinSwapInput
              swapLabel="Swap"
              inputs={[
                {
                  name: 'from',
                  label: 'Move from',
                  value: from(),
                  onInput: setFrom,
                  required: true,
                },
                { name: 'to', label: 'Move to', value: to(), onInput: setTo, required: true },
              ]}
            />
          )}
        </Specimen>

        <Specimen title="Segmented" note="Segmented from src/ui/Segmented, native radios">
          {() => (
            <Segmented
              name={`seg-${Math.random().toString(36).slice(2)}`}
              value="preferences"
              options={[
                { value: 'preferences', label: '遵循 MW' },
                { value: 'nochange', label: '保持' },
                { value: 'watch', label: '监视' },
                { value: 'unwatch', label: '取消监视' },
              ]}
            />
          )}
        </Specimen>

        <Specimen title="Key combo" note="KeyCombo from src/ui/KeyCombo: click, then press keys">
          {() => {
            const [value, setValue] = createSignal('ctrl-shift-s')
            return (
              <KeyCombo
                value={value()}
                onChange={setValue}
                labels={{
                  idle: '点击录入快捷键',
                  recording: '按下组合键',
                  hint: 'Esc 取消 · Backspace 清除',
                  clear: '清除快捷键',
                }}
              />
            )
          }}
        </Specimen>

        <Specimen title="Alert" note="Alert from src/ui/Alert">
          {() => (
            <div>
              <Alert type="info" title="Info">
                You are editing an old revision.
              </Alert>
              <Alert type="success" title="Success">
                Saved.
              </Alert>
              <Alert type="warning" title="Warning" closeable>
                The page has been changed since you opened it.
              </Alert>
              <Alert type="error" title="Error">
                <pre>Error: something went wrong</pre>
              </Alert>
            </div>
          )}
        </Specimen>

        <Specimen title="Tags, links, icons, progress">
          {() => (
            <div class="gallery-stack">
              <div class="gallery-flex">
                <span class="ipe-tag">tag</span>
                <span class="ipe-tag">v1.2.0</span>
                <a href="#">A link</a>
                <a href="#" class="new">
                  A red link
                </a>
              </div>
              <div class="gallery-flex gallery-icons">
                <IconEdit />
                <IconQuickEdit />
                <IconQuickDiff />
                <IconUpload />
              </div>
              <ProgressBar />
              <ProgressBar progress={60} />
            </div>
          )}
        </Specimen>

        <Specimen title="Toast" note="ipe-modal-plugin--toast, one per type">
          {() => (
            <div class="gallery-stack">
              <Toast type="info" title="Info" text="Loading the page…" />
              <Toast type="success" title="Saved" text="Your edit was saved." />
              <Toast type="warning" title="Warning" text="Edit conflict." />
              <Toast type="error" title="Failed" text="Something went wrong." />
            </div>
          )}
        </Specimen>

        <Specimen title="Modal window" note="header, content, footer with left and right buttons">
          {() => (
            <ModalShell
              title="快速编辑: Example"
              left={
                <>
                  <button class="ipe-modal-btn ipe-is-primary">提交</button>
                  <button class="ipe-modal-btn">预览</button>
                  <button class="ipe-modal-btn">差异</button>
                </>
              }
              right={<button class="ipe-modal-btn ipe-is-text ipe-is-danger">取消</button>}
            >
              <Alert type="warning" title="注意">
                你正在编辑页面的旧版本。
              </Alert>
              <textarea class="mw-editfont-monospace" rows={4}>
                This is a simulated page.
              </textarea>
            </ModalShell>
          )}
        </Specimen>

        <Specimen title="Dialog (compact buttons)" note="confirm / dialog sizes">
          {() => (
            <ModalShell
              title="确认"
              compact
              class="ipe-modal-size--dialog"
              right={
                <>
                  <button class="ipe-modal-btn ipe-is-danger ipe-is-ghost">放弃</button>
                  <button class="ipe-modal-btn ipe-is-primary ipe-is-ghost">继续编辑</button>
                </>
              }
            >
              <p>有未保存的修改，确定要关闭吗？</p>
            </ModalShell>
          )}
        </Specimen>

        <Specimen title="Settings tabs and section" note="preferences-ui">
          {() => (
            <div class="ipe-preferences">
              <div class="ipe-preferences__tabs" role="tablist">
                <button type="button" role="tab" class="ipe-preferences__tab ipe-is-active">
                  通用
                </button>
                <button type="button" role="tab" class="ipe-preferences__tab">
                  编辑器
                </button>
                <button type="button" role="tab" class="ipe-preferences__tab">
                  插件商店
                </button>
              </div>
              <section class="ipe-preferences__section">
                <h3>外观</h3>
                <Field label="主题">
                  <select>
                    <option>浅色</option>
                  </select>
                </Field>
              </section>
            </div>
          )}
        </Specimen>

        <Specimen title="Plugin store row" note="ipeps-* classes">
          {() => (
            <div id="ipe-plugin-store-app">
              <div class="ipeps-list">
                <div class="ipeps-item ipe-is-installed">
                  <div class="ipeps-plugin-info">
                    <div class="ipeps-plugin-header">
                      <div class="ipeps-item-name">Hello plugin</div>
                      <span class="ipeps-version">v1.1.0</span>
                      <span class="ipeps-badge ipe-is-active">已启用</span>
                    </div>
                    <div class="ipeps-plugin-desc">Says hello on every page.</div>
                    <div class="ipeps-tags">
                      <span class="ipeps-tag">编辑</span>
                      <span class="ipeps-tag ipe-is-verified">已认证</span>
                      <span class="ipeps-tag ipe-is-insecure">不安全</span>
                    </div>
                    <div class="ipeps-plugin-meta">
                      <span class="ipeps-plugin-id">hello</span>
                      <span class="ipeps-author">dragon-fish</span>
                      <span class="ipeps-license">MIT</span>
                      <a class="ipeps-registry" href="#">
                        InPageEdit Official Plugin Central (dev mock)
                      </a>
                    </div>
                  </div>
                  <div class="ipeps-actions">
                    <button class="ipeps-button ipe-is-ghost">停用</button>
                    <button class="ipeps-button ipe-is-danger">卸载</button>
                  </div>
                </div>
                <div class="ipeps-item">
                  <div class="ipeps-plugin-info">
                    <div class="ipeps-plugin-header">
                      <div class="ipeps-item-name">Wiki editor tools</div>
                      <span class="ipeps-version">v1.2.0</span>
                    </div>
                    <div class="ipeps-plugin-desc">
                      A longer description that wraps onto a second line, to check how the card
                      grows and where the action button stays.
                    </div>
                    <div class="ipeps-tags">
                      <span class="ipeps-tag ipe-is-deprecated">已弃用</span>
                    </div>
                    <div class="ipeps-plugin-upgrade">
                      <span>有新的大版本 2.0.0</span>
                      <button class="ipeps-button ipe-is-primary">升级到 2.0.0</button>
                    </div>
                    <div class="ipeps-plugin-meta">
                      <span class="ipeps-plugin-id">ipe-plugin-tools</span>
                      <span class="ipeps-author">someone</span>
                      <span class="ipeps-downloads">1,234 次下载</span>
                      <span class="ipeps-registry">npm</span>
                    </div>
                  </div>
                  <div class="ipeps-actions">
                    <button class="ipeps-button ipe-is-primary">安装</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Specimen>

        <Specimen title="Diff table" note="quick-diff, edit font monospace">
          {() => (
            <table class="ipe-diff diff diff-type-table diff-editfont-monospace">
              <colgroup>
                <col class="diff-marker" />
                <col class="diff-content" />
                <col class="diff-marker" />
                <col class="diff-content" />
              </colgroup>
              <tbody>
                <tr>
                  <td colspan={2} class="diff-lineno">
                    Line 8:
                  </td>
                  <td colspan={2} class="diff-lineno">
                    Line 8:
                  </td>
                </tr>
                <tr>
                  <td class="diff-marker" data-marker="−" />
                  <td class="diff-deletedline">
                    <div>
                      Some <del class="diffchange diffchange-inline">usage</del>.
                    </div>
                  </td>
                  <td class="diff-marker" data-marker="+" />
                  <td class="diff-addedline">
                    <div>
                      Some <ins class="diffchange diffchange-inline">new usage</ins>.
                    </div>
                  </td>
                </tr>
                <tr>
                  <td class="diff-marker" />
                  <td class="diff-context">
                    <div>{'{{Notice}}'}</div>
                  </td>
                  <td class="diff-marker" />
                  <td class="diff-context">
                    <div>{'{{Notice}}'}</div>
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </Specimen>

        <Specimen title="Prose" note=".ipe-prose: help pages, intros">
          {() => (
            <div class="ipe-prose">
              <h2>InPageEdit Analytics</h2>
              <p>
                A paragraph with <strong>bold</strong>, <code>code</code> and <a href="#">a link</a>
                . Press <kbd>Ctrl</kbd> + <kbd>S</kbd> to save.
              </p>
              <ul>
                <li>First item</li>
                <li>Second item</li>
              </ul>
              <blockquote>A quoted note.</blockquote>
            </div>
          )}
        </Specimen>
      </main>
    </>
  )
}

render(() => <App />, document.getElementById('app')!)
