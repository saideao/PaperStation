/** Local native and legacy Agent rows, search results, and archive controls for the WorkspaceBrowser. */
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  FishLogo, IconArchiveOutlineRegular, IconChevronDownOutlineRegular, IconChevronRightOutlineRegular,
  IconEllipsisOutlineRegular, IconUnarchiveOutlineRegular, Menu, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { AgentRowsOwnerProps } from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { NativeAgentConversation, NativeAgentConversationSearchHit, NativeAgentWorkspaceConversation } from './contract.ts'
import { workspaceRowKey, type NativeController, type NativeState } from './controller.ts'
import { ProviderIcon } from './ProviderIcon.tsx'
import { relativeTime } from './format.ts'
import css from './SidebarRows.module.css'

const SEARCH_DELAY_MS = 160

/** The Agent store, local search and archive actions, and the two ways to open a row. */
export interface SidebarRowsInjected {
  readonly hooks: {
    readonly state: ObservableSnapshot<NativeState>
    readonly scheme: ObservableSnapshot<'light' | 'dark'>
    readonly onPage: ObservableSnapshot<boolean>
    readonly modelSessionId: ObservableSnapshot<string | undefined>
  }
  readonly search: NativeController['searchWorkspaceRows']
  readonly setArchived: NativeController['setWorkspaceRowArchived']
  readonly open: (conversation: NativeAgentConversation) => void
  readonly openLegacy: (row: Extract<NativeAgentWorkspaceConversation, { kind: 'legacy' }>) => void
  readonly openModel: (row: Extract<NativeAgentWorkspaceConversation, { kind: 'dsh' }>) => void
}

type Props = InjectFace<SidebarRowsInjected> & PropsLocale<'paperpanelNativeAgents'> & AgentRowsOwnerProps
type RowProps = Pick<Props, 'open' | 'openLegacy' | 'openModel' | 'setArchived' | 't'>
type Row = NativeAgentWorkspaceConversation

function details(row: Row, t: Props['t']) {
  if (row.kind === 'dsh') return { provider: undefined, title: row.title || t('model.untitled'), updatedAt: row.updatedAt }
  const conversation = row.kind === 'native' ? row.conversation : row
  return { provider: conversation.providerId, title: conversation.title || conversation.providerId, updatedAt: conversation.updatedAt }
}

function show(row: Row, { open, openLegacy, openModel }: RowProps): void {
  if (row.kind === 'native') open(row.conversation)
  else if (row.kind === 'dsh') openModel(row)
  else openLegacy(row)
}

function inGroup(row: Row, owner: AgentRowsOwnerProps): boolean {
  return owner.project === null
    ? row.workspaceId === null || !owner.projects.some(project => project.workspaceId === row.workspaceId)
    : row.workspaceId === owner.project.workspaceId
}

function AgentRow({ row, dark, archived, selected, ...actions }: RowProps & {
  row: Row
  dark: boolean
  archived: boolean
  selected: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const { provider, title, updatedAt } = details(row, actions.t)
  const { t } = actions
  const chooseArchive = () => {
    setMenuOpen(false)
    void actions.setArchived(row, !archived)
  }
  return (
    <div className={css.rowShell} data-selected={selected ? '' : undefined}>
      <Tooltip label={`${title} · ${relativeTime(updatedAt, Date.now(), t)}`} side="right" portal>
        <button type="button" className={css.row} data-pp-agent-row={workspaceRowKey(row)}
          data-legacy={row.kind === 'legacy' ? '' : undefined} onClick={() => { show(row, actions) }}>
          {provider === undefined ? <FishLogo size={14} /> : <ProviderIcon providerId={provider} size={14} dark={dark} />}
          <span className={css.title}>{title}</span>
        </button>
      </Tooltip>
      <Menu open={menuOpen} align="end" portal compact autoFocus
        anchor={(
          <button type="button" aria-label={t('sidebar.more')} aria-haspopup="menu" aria-expanded={menuOpen}
            className={css.more} data-pp-agent-more onClick={() => { setMenuOpen(open => !open) }}>
            <IconEllipsisOutlineRegular size={14} />
          </button>
        )}
        items={[{ id: 'toggle-archive', label: t(archived ? 'sidebar.unarchive' : 'sidebar.archive'),
          icon: archived ? <IconUnarchiveOutlineRegular /> : <IconArchiveOutlineRegular /> }]}
        onSelect={chooseArchive}
        onClose={() => { setMenuOpen(false) }}
      />
    </div>
  )
}

function AgentRowList({ rows, archived, useState: useNative, useScheme, useOnPage, useModelSessionId, ...actions }: Props & {
  rows: readonly Row[]
  archived: boolean
}): ReactNode {
  const current = useNative(state => state.conversation?.conversationId)
  const dark = useScheme(value => value) === 'dark'
  const onPage = useOnPage(value => value)
  const modelSessionId = useModelSessionId(value => value)
  if (!rows.length) return null
  return (
    <div className={css.rows} data-pp-agent-rows="">
      {rows.map(row => <AgentRow key={workspaceRowKey(row)} row={row} dark={dark} archived={archived}
        selected={row.kind === 'native' ? onPage && row.conversation.conversationId === current
          : row.kind === 'dsh' && modelSessionId === row.sessionId} {...actions} />)}
    </div>
  )
}

function ArchivedRows(props: Props): ReactNode {
  const { useState: useNative, projects, t } = props
  const rows = useNative(state => state.archivedRows)
  const [expanded, setExpanded] = useState(false)
  if (!rows.length) return null
  const group = (project: Props['project']) => rows.filter(row => inGroup(row, { project, projects }))
  const unfiled = group(null)
  return (
    <div className={css.archiveSection} data-pp-agent-archive="">
      <button type="button" className={css.archiveToggle} aria-expanded={expanded} data-pp-agent-archive-toggle=""
        onClick={() => { setExpanded(value => !value) }}>
        {expanded ? <IconChevronDownOutlineRegular size={12} /> : <IconChevronRightOutlineRegular size={12} />}
        {t('sidebar.archivedCount', { n: rows.length })}
      </button>
      {expanded && <div className={css.archiveGroups} data-pp-agent-archived-rows="">
        {projects.map((project) => {
          const matched = group(project)
          return matched.length > 0 && (
            <section key={project.workspaceId} className={css.archiveGroup}>
              <div className={css.archiveGroupTitle}>{project.title || project.path}</div>
              <AgentRowList {...props} archived rows={matched} />
            </section>
          )
        })}
        {unfiled.length > 0 && (
          <section className={css.archiveGroup}>
            <div className={css.archiveGroupTitle}>{t('sidebar.unfiled')}</div>
            <AgentRowList {...props} archived rows={unfiled} />
          </section>
        )}
      </div>}
    </div>
  )
}

function highlight({ excerpt, ranges }: NativeAgentConversationSearchHit): ReactNode {
  const first = ranges[0]?.[0] ?? 0
  const context = Array.from(excerpt.slice(0, first)).slice(-3).join('')
  let from = first - context.length
  const text: ReactNode[] = from > 0 ? ['…'] : []
  for (const [start, end] of ranges) {
    text.push(excerpt.slice(from, start), <mark key={start}>{excerpt.slice(start, end)}</mark>)
    from = end
  }
  return [...text, excerpt.slice(from)]
}

function SearchRows({ query, afterOpen, ...props }: Props & { query: string; afterOpen: () => void }): ReactNode {
  const { t, projects, search, useState: useNative } = props
  const archiveChange = useNative(state => state.archiveChange)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ query: string; hits: readonly NativeAgentConversationSearchHit[] | null }>()
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      void search(query).then((reply) => {
        if (!cancelled) setResult({ query, hits: reply.ok ? reply.value : null })
      })
    }, SEARCH_DELAY_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [archiveChange, query, retry, search])
  const groups = new Map<string | null, { title: string; hits: NativeAgentConversationSearchHit[] }>()
  for (const hit of result?.hits ?? []) {
    const project = projects.find(item => item.workspaceId === hit.row.workspaceId)
    const id = project?.workspaceId ?? null
    const existing = groups.get(id)
    if (existing === undefined) groups.set(id, { title: project?.title || project?.path || t('sidebar.unfiled'), hits: [hit] })
    else existing.hits.push(hit)
  }
  const unfiled = groups.get(null)
  if (unfiled !== undefined) {
    groups.delete(null)
    groups.set(null, unfiled)
  }
  return (
    <div className={css.searchResults} aria-busy={result?.query !== query} data-pp-agent-search-results="">
      {result?.query === query && result.hits === null && (
        <div className={css.emptySearch} role="status">
          {t('sidebar.searchFailed')}
          <button type="button" className={css.textAction} onClick={() => { setRetry(value => value + 1) }}>{t('sidebar.retry')}</button>
        </div>
      )}
      {result?.query === query && result.hits?.length === 0 && (
        <div className={css.emptySearch} role="status" data-pp-agent-search-empty="">{t('sidebar.searchEmpty')}</div>
      )}
      {[...groups].map(([id, group]) => (
        <section key={id ?? 'unfiled'} className={css.searchGroup} aria-label={group.title}>
          <div className={css.searchGroupTitle}>{group.title}</div>
          {group.hits.map(hit => (
            <SearchHitRow key={workspaceRowKey(hit.row)} hit={hit} afterOpen={afterOpen} {...props} />
          ))}
        </section>
      ))}
    </div>
  )
}

function SearchHitRow({ hit, afterOpen, ...actions }: RowProps & {
  hit: NativeAgentConversationSearchHit
  afterOpen: () => void
}): ReactNode {
  const { row, archived, updatedAt } = hit
  const { title } = details(row, actions.t)
  const { t } = actions
  return (
    <div className={css.searchResult} data-pp-agent-search-hit="" data-archived={archived ? '' : undefined}>
      <button type="button" className={css.hit} onClick={() => { show(row, actions); afterOpen() }}>
        <span className={css.hitTop}>
          <span className={css.title}>{title}</span>
          {archived && <span className={css.archiveBadge}>{t('sidebar.archived')}</span>}
        </span>
        <time dateTime={new Date(updatedAt).toISOString()} className={css.hitTime}>{relativeTime(updatedAt, Date.now(), t)}</time>
        <span className={css.excerpt}>{highlight(hit)}</span>
      </button>
      {archived && (
        <button type="button" className={`${css.textAction} ${css.unarchiveLink}`} data-pp-agent-search-unarchive=""
          onClick={() => { void actions.setArchived(row, false) }}>
          {t('sidebar.unarchive')}
        </button>
      )}
    </div>
  )
}

function ProjectRows(props: Props): ReactNode {
  const all = props.useState(state => state.workspaceRows)
  const rows = all.filter(row => inGroup(row, props))
  if (rows.length === 0) return null
  const list = <AgentRowList {...props} rows={rows} archived={false} />
  return props.renderSection === undefined ? list : props.renderSection(list)
}

/** Render the Agent content selected by the sidebar owner. */
export function SidebarRows(props: Props): ReactNode {
  if (props.view?.kind === 'search') return <SearchRows {...props} query={props.view.query} afterOpen={props.view.onOpen} />
  if (props.view?.kind === 'archive') return <ArchivedRows {...props} />
  return <ProjectRows {...props} />
}

interface ArchiveToastInjected {
  readonly hooks: { readonly state: ObservableSnapshot<NativeState> }
  readonly dismiss: NativeController['dismissArchiveNotice']
  readonly setArchived: NativeController['setWorkspaceRowArchived']
}

/** App overlay keeps undo available after the archived row leaves the tree. */
export function SidebarArchiveToast({
  useState: useNative, dismiss, setArchived, t,
}: PropsRuntime<'shell.overlay'> & PropsLocale<'paperpanelNativeAgents'> & InjectFace<ArchiveToastInjected>): ReactNode {
  const notice = useNative(state => state.archiveNotice)
  if (notice === null) return null
  return createPortal(
    <div className={css.archiveToast} role="status" data-pp-agent-archive-toast="">
      {t(`sidebar.${notice.kind}`)}
      {notice.kind === 'archived' && <>
        {' · '}
        <button type="button" className={css.textAction} onClick={() => { dismiss(notice.seq); void setArchived(notice.row, false) }}>
          {t('sidebar.undo')}
        </button>
      </>}
    </div>,
    document.body,
  )
}
