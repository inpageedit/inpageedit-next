import type { CompareResult, InPageEdit } from '@inpageedit/engine'
import { Show } from 'solid-js'
import { IconQuickEdit } from '../../../ui/icons'
import { hasDiffRows, type DiffLayout } from '../layout'
import './style.scss'

export interface DiffTableProps {
  ctx: InPageEdit
  data: CompareResult
  layout?: DiffLayout
  /** The side was compared as given text, not as a stored revision */
  fromIsText?: boolean
  toIsText?: boolean
  /** Show another pair of revisions (previous / next navigation) */
  onNavigate?: (fromrev: number, torev: number) => void
  /** Handle the "quick edit" link of a revision; without it the link opens the edit page */
  onEdit?: (revid: number) => void
  /** Edit font as quick edit applies it (`mw-editfont-<font>`); monospace without it */
  font?: { class: string; fontFamily?: string }
}

const formatDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
}).format

const $ = (ctx: InPageEdit, key: string, params?: Record<string, unknown>) =>
  ctx.$(`quickDiffUI.${key}`, params)

/**
 * The user of a revision, as MediaWiki's history and diff pages show it: an IP links to its
 * contributions, an imported user (`imported>Name`, `prefix>Name`) is plain text.
 */
function UserLinks(props: { ctx: InPageEdit; user: string; userid?: number }) {
  const url = (title: string) => props.ctx.wiki.getUrl(title)
  const tool = (cls: string, title: string, key: string) => (
    <a href={url(title)} class={`mw-usertoollinks-${cls}`} target="_blank">
      {$(props.ctx, `userLinks.${key}`)}
    </a>
  )
  const user = props.user
  if (user.includes('>')) return <span class="mw-userlink mw-extuserlink">{user}</span>
  // Registered users have an ID; imported users, handled above, have none either
  const anonymous = !props.userid
  return (
    <span class="mw-userlinks">
      <a
        href={url(anonymous ? `Special:Contributions/${user}` : `User:${user}`)}
        class={['mw-userlink', anonymous && 'mw-anonuserlink']}
        target="_blank"
      >
        {user}
      </a>{' '}
      <span class="mw-usertoollinks">
        ({tool('talk', `User_talk:${user}`, 'talk')}
        {anonymous ? null : [' | ', tool('contribs', `Special:Contributions/${user}`, 'contribs')]}
        {/* MediaWiki shows the block link only to users who may block */}
        {props.ctx.wiki.hasRight('block')
          ? [' | ', tool('block', `Special:Block/${user}`, 'block')]
          : null}
        )
      </span>
    </span>
  )
}

/**
 * A field hidden by revision deletion, as MediaWiki shows it: struck through for those allowed to
 * see it (the API still gives it to them), a placeholder for everyone else.
 */
function Hidden(props: { ctx: InPageEdit; hidden?: boolean; placeholder: string; children: any }) {
  return (
    <Show when={props.hidden} fallback={props.children}>
      <span class="history-deleted">{props.children ?? $(props.ctx, props.placeholder)}</span>
    </Show>
  )
}

function DiffTableHeader(props: {
  ctx: InPageEdit
  side: 'from' | 'to'
  isText?: boolean
  title?: string
  revid?: number
  timestamp?: string
  user?: string
  userid?: number
  userhidden?: boolean
  parsedcomment?: string
  commenthidden?: boolean
  onEdit?: (revid: number) => void
}) {
  const cls = ['diff-title', props.side === 'from' ? 'diff-otitle' : 'diff-ntitle']
  if (props.isText || !props.revid) {
    return (
      <td colspan={2} class={cls}>
        <div class="mw-diff-title--title">
          {$(props.ctx, props.side === 'from' ? 'originalContent' : 'yourContent')}
        </div>
      </td>
    )
  }
  const revid = props.revid
  return (
    <td colspan={2} class={cls}>
      <div class="mw-diff-title--title">
        {props.title || props.timestamp} ({$(props.ctx, 'revision', { id: revid })})
      </div>
      <div class="mw-diff-title--actions">
        <a
          href={props.ctx.wiki.getUrl('', { action: 'edit', oldid: revid })}
          onClick={(e) => {
            if (!props.onEdit) return
            e.preventDefault()
            props.onEdit(revid)
          }}
        >
          <IconQuickEdit style={{ width: '1em', height: '1em' }} />
          {$(props.ctx, 'quickEdit')}
        </a>
      </div>
      <div class="mw-diff-title--user">
        <Hidden ctx={props.ctx} hidden={props.userhidden} placeholder="userHidden">
          {props.user ? (
            <UserLinks ctx={props.ctx} user={props.user} userid={props.userid} />
          ) : undefined}
        </Hidden>
      </div>
      <div class="mw-diff-title--timestamp">
        {props.timestamp ? formatDate(new Date(props.timestamp)) : ''}
      </div>
      <div class="mw-diff-title--comment">
        <Hidden ctx={props.ctx} hidden={props.commenthidden} placeholder="commentHidden">
          {props.parsedcomment ? (
            <>
              (<i innerHTML={props.parsedcomment} />)
            </>
          ) : undefined}
        </Hidden>
      </div>
    </td>
  )
}

function DiffTableNavigation(props: DiffTableProps) {
  const data = props.data
  const link = (e: MouseEvent, fromrev: number, torev: number) => {
    if (!props.onNavigate) return
    e.preventDefault()
    props.onNavigate(fromrev, torev)
  }
  return (
    <tr class="mw-diff-title--navigation">
      <td colspan={2}>
        {data.prev ? (
          <a
            href={props.ctx.wiki.getUrl('', { diff: data.fromrevid, oldid: data.prev })}
            onClick={(e) => link(e, data.prev!, data.fromrevid!)}
          >
            {$(props.ctx, 'previous')}
          </a>
        ) : (
          <i>{$(props.ctx, 'oldest')}</i>
        )}
      </td>
      <td colspan={2}>
        {data.next ? (
          <a
            href={props.ctx.wiki.getUrl('', { diff: data.next, oldid: data.torevid })}
            onClick={(e) => link(e, data.torevid!, data.next!)}
          >
            {$(props.ctx, 'next')}
          </a>
        ) : (
          <i>{$(props.ctx, 'newest')}</i>
        )}
      </td>
    </tr>
  )
}

/** MediaWiki-style diff table; `data.body` (the API's diff rows) is inserted as HTML. */
export function DiffTable(props: DiffTableProps) {
  const data = props.data
  const size = (bytes?: number) =>
    bytes === undefined ? '' : $(props.ctx, 'bytes', { count: bytes })
  return (
    <table
      class={[
        'ipe-diff',
        'diff',
        props.layout === 'inline' ? 'diff-type-inline' : 'diff-type-table',
        (props.font?.class ?? 'mw-editfont-monospace').replace('mw-editfont-', 'diff-editfont-'),
      ]}
      style={{ 'font-family': props.font?.fontFamily }}
      data-mw="interface"
    >
      <colgroup>
        <col class="diff-marker" />
        <col class="diff-content" />
        <col class="diff-marker" />
        <col class="diff-content" />
      </colgroup>
      <tbody>
        <tr>
          <DiffTableHeader
            ctx={props.ctx}
            side="from"
            isText={props.fromIsText}
            title={data.fromtitle}
            revid={data.fromrevid}
            timestamp={data.fromtimestamp}
            user={data.fromuser}
            userid={data.fromuserid}
            userhidden={data.fromuserhidden}
            parsedcomment={data.fromparsedcomment}
            commenthidden={data.fromcommenthidden}
            onEdit={props.onEdit}
          />
          <DiffTableHeader
            ctx={props.ctx}
            side="to"
            isText={props.toIsText}
            title={data.totitle}
            revid={data.torevid}
            timestamp={data.totimestamp}
            user={data.touser}
            userid={data.touserid}
            userhidden={data.touserhidden}
            parsedcomment={data.toparsedcomment}
            commenthidden={data.tocommenthidden}
            onEdit={props.onEdit}
          />
        </tr>
        <Show when={data.prev || data.next}>
          <DiffTableNavigation {...props} />
        </Show>
      </tbody>
      <Show
        when={data.body}
        fallback={
          <tbody>
            <tr>
              <td colspan={4}>
                <div class="ipe-diff-empty">
                  <i>{$(props.ctx, 'noChanges')}</i>
                </div>
              </td>
            </tr>
          </tbody>
        }
      >
        <Show
          when={props.layout === 'inline' && !hasDiffRows(data.body)}
          fallback={
            <tbody
              class={props.layout === 'inline' ? 'ipe-diff-body ipe-diff-inline' : 'ipe-diff-body'}
              innerHTML={data.body}
            />
          }
        >
          <tbody class="ipe-diff-body">
            <tr>
              <td colspan={4}>
                <div class="ipe-diff-inline" innerHTML={data.body} />
              </td>
            </tr>
          </tbody>
        </Show>
      </Show>
      <tbody>
        <tr class="diff-size">
          <td colspan={2} class="diff-size-old">
            {size(data.fromsize)}
          </td>
          <td colspan={2} class="diff-size-new">
            {size(data.tosize)}
          </td>
        </tr>
      </tbody>
    </table>
  )
}
