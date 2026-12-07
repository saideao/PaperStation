/** Desktop user Skills inventory, installation confirmation and removal. */
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { Button, CheckboxInput, IconDownloadOutlineRegular, IconEllipsisOutlineRegular, IconLoadingOutlineRegular,
  IconSkillOutlineRegular, IconWarningOutlineRegular, Menu, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { DesktopSkillInventory, DesktopSkillPreview, DesktopSkillResult, DesktopSkillRow, DesktopSkillsBridge } from '../types.ts'
import css from './SkillsSection.module.css'

export interface SkillsNotice {
  readonly text: string
  readonly textTitle?: string
  readonly success: boolean
  readonly action?: { readonly label: string; readonly onClick: () => void }
}
type Confirmation = { readonly kind: 'install'; readonly value: DesktopSkillPreview }
  | { readonly kind: 'uninstall'; readonly name: string; readonly id: string }
  | { readonly kind: 'invalid'; readonly message: string }

const failed = { ok: false, code: 'io' } as const
const officeDescriptions = new Map<string, Parameters<TranslateNS<'settings'>>[0]>([
  ['office', 'skills.builtInOfficeDescription'],
  ['office-docx', 'skills.builtInOfficeDocxDescription'],
  ['office-pptx', 'skills.builtInOfficePptxDescription'],
  ['office-xlsx', 'skills.builtInOfficeXlsxDescription'],
])

function dragStatus(transfer: DataTransfer): 'ready' | 'invalid' | undefined {
  if (!Array.from(transfer.types).includes('Files')) return undefined
  const files = Array.from(transfer.items).filter(item => item.kind === 'file')
  return files.some(item => item.type !== '' && !/^(?:application\/(?:zip|x-zip-compressed|x-zip|octet-stream))$/iu.test(item.type))
    ? 'invalid' : 'ready'
}

/** Render the local management page. File selection and writes remain in Electron. */
export function SkillsSection({ bridge, notify, t }: {
  bridge: DesktopSkillsBridge
  notify: (notice: SkillsNotice) => void
  t: TranslateNS<'settings'>
}) {
  const [inventory, setInventory] = useState<DesktopSkillInventory>()
  const [listFailed, setListFailed] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const [menu, setMenu] = useState<string>()
  const [pickerMenu, setPickerMenu] = useState<'header' | 'empty'>()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [dragging, setDragging] = useState<'ready' | 'invalid'>()
  const dragDepth = useRef(0)
  const [busy, setBusy] = useState(false)
  const [recent, setRecent] = useState<readonly string[]>([])
  const lifetime = useRef(0)
  const preview = confirmation?.kind === 'install' ? confirmation.value : undefined
  const multiple = (preview?.skills.length ?? 0) > 1
  const previewId = preview?.id
  useEffect(() => {
    if (previewId === undefined) return
    return () => { void bridge.cancel(previewId).catch(() => failed) }
  }, [bridge, previewId])
  const endDrag = useCallback(() => {
    dragDepth.current = 0
    setDragging(undefined)
  }, [])
  useEffect(() => {
    window.addEventListener('dragend', endDrag)
    window.addEventListener('drop', endDrag)
    return () => {
      window.removeEventListener('dragend', endDrag)
      window.removeEventListener('drop', endDrag)
    }
  }, [endDrag])
  const refresh = useCallback(async () => {
    const request = ++lifetime.current
    const result = await bridge.list().catch(() => failed)
    if (lifetime.current !== request) return
    setListFailed(!result.ok)
    if (result.ok) setInventory(result.value)
  }, [bridge])
  useEffect(() => {
    void refresh()
    const onFocus = () => { void refresh() }
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 2_000)
    return () => {
      lifetime.current++
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [refresh])

  useEffect(() => {
    if (recent.length === 0) return
    const timer = setTimeout(() => { setRecent([]) }, 1_200)
    return () => { clearTimeout(timer) }
  }, [recent])

  const windows = document.documentElement.dataset.platform === 'win32'
  const showText = t(windows ? 'skills.explorer' : 'skills.finder')
  const revealText = t(windows ? 'skills.revealExplorer' : 'skills.revealFinder')
  const bin = t(windows ? 'skills.recycleBin' : 'skills.trash')
  const errorText = (result: Extract<DesktopSkillResult<unknown>, { ok: false }>) => {
    const message = t(`skills.error.${result.code}`, { detail: result.detail ?? '' })
    const remaining = result.remaining ?? 0
    return remaining > 0 ? message + t('skills.error.batch-not-installed', { n: remaining }) : message
  }
  const showRefusal = (result: Extract<DesktopSkillResult<unknown>, { ok: false }>) => {
    setConfirmation({ kind: 'invalid', message: errorText(result) })
  }
  const prepare = async (getPreview: () => Promise<DesktopSkillResult<DesktopSkillPreview | null>>) => {
    setBusy(true)
    try {
      const result = await getPreview().catch(() => failed)
      if (result.ok) {
        if (result.value !== null) {
          setSelected(new Set(result.value.skills.map(skill => skill.name)))
          setConfirmation({ kind: 'install', value: result.value })
        }
      } else showRefusal(result)
    } finally { setBusy(false) }
  }
  const activateDrag = (event: DragEvent<HTMLElement>) => {
    const status = dragStatus(event.dataTransfer)
    if (status === undefined) return
    event.preventDefault()
    if (busy || confirmation !== undefined) return
    event.dataTransfer.dropEffect = status === 'ready' ? 'copy' : 'none'
    setDragging(status)
  }
  const drop = (event: DragEvent<HTMLElement>) => {
    const status = dragStatus(event.dataTransfer)
    if (status === undefined) return
    event.preventDefault()
    endDrag()
    if (status === 'invalid' || busy || confirmation !== undefined) return
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) void prepare(() => bridge.drop(files))
  }
  const show = async (id?: string) => {
    const result = await bridge.show(id).catch(() => failed)
    if (!result.ok) notify({ text: errorText(result), success: false })
  }
  const showRecovery = async (id: string) => {
    const result = await bridge.showRecovery(id).catch(() => failed)
    if (!result.ok) notify({ text: errorText(result), success: false })
  }
  const apply = async () => {
    if (confirmation === undefined || confirmation.kind === 'invalid') return
    setBusy(true)
    try {
      if (confirmation.kind === 'install') {
        if (selected.size === 0) return
        const result = await bridge.install(confirmation.value.id, [...selected]).catch(() => failed)
        if (!result.ok) {
          showRefusal(result)
          return
        }
        const { names, recovery } = result.value
        const [name] = names
        setRecent(names)
        if (recovery !== undefined) {
          const [affected] = recovery.names
          const data = { bin, path: recovery.displayDirectory ?? recovery.directory }
          notify({
            text: affected !== undefined && recovery.names.length === 1
              ? t('skills.installRecovered', { ...data, name: affected })
              : t('skills.installRecoveredMany', { ...data, n: recovery.names.length }),
            success: false,
            ...(recovery.displayDirectory === undefined ? {} : { textTitle: recovery.directory }),
            action: { label: revealText, onClick: () => { void showRecovery(recovery.id) } },
          })
        } else {
          notify({ text: name !== undefined && names.length === 1 ? t('skills.installSuccess', { name })
            : t('skills.installManySuccess', { n: names.length }), success: true })
        }
      } else {
        const result = await bridge.uninstall(confirmation.id).catch(() => failed)
        if (!result.ok) {
          notify({ text: errorText(result), success: false })
          return
        }
        notify({ text: t('skills.uninstallSuccess', { name: confirmation.name }), success: true })
      }
      setConfirmation(undefined)
      void refresh()
    } finally { setBusy(false) }
  }
  const close = () => { if (!busy) setConfirmation(undefined) }
  const renderRow = (row: DesktopSkillRow) => {
    const id = row.id
    const key = windows && row.name === 'diagnose-windows-sandbox-acl'
      ? 'skills.builtInWindowsAclDescription' : officeDescriptions.get(row.name)
    const localized = id === undefined && key !== undefined ? t(key) : ''
    const description = localized || row.description
    return <li className={css.row} data-recent={id !== undefined && recent.includes(row.name) || undefined} key={id ?? row.name}>
      <span className={css.icon}><IconSkillOutlineRegular size={16} aria-hidden /></span>
      <div className={css.details}>
        <div className={css.nameLine}>
          <Tooltip label={row.name} onlyWhenClipped portal>
            <span className={css.name}>{row.name}</span>
          </Tooltip>
          {row.linked === true && <Tooltip
            label={row.linkedTarget === undefined ? '' : t('skills.linkedTarget', { path: row.linkedTarget })}
            disabled={row.linkedTarget === undefined} portal>
            <span className={css.badge}>{t('skills.linked')}</span>
          </Tooltip>}
        </div>
        {description !== undefined && <Tooltip label={description} onlyWhenClipped portal>
          <span className={css.description}>{description}</span>
        </Tooltip>}
        {row.invalid !== undefined && <span className={css.warning}>{t(`skills.invalid.${row.invalid}`)}</span>}
        {row.shadowsBuiltIn === true && <span className={css.description}>{t('skills.shadowed')}</span>}
      </div>
      {id !== undefined && <Menu portal align="end" open={menu === id} onClose={() => { setMenu(undefined) }}
        items={[{ id: 'show', label: revealText }, ...row.linked === true ? [] : [{ id: 'uninstall', label: t('skills.uninstallMenu') }]]}
        onSelect={(action) => {
          setMenu(undefined)
          if (action === 'show') void show(id)
          else setConfirmation({ kind: 'uninstall', id, name: row.name })
        }}
        anchor={<button type="button" className={css.menu} aria-label={t('skills.rowMenu', { name: row.name })}
          aria-haspopup="menu" aria-expanded={menu === id} disabled={busy} onClick={() => { setMenu(menu === id ? undefined : id) }}>
          <IconEllipsisOutlineRegular size={16} aria-hidden />
        </button>} />}
    </li>
  }
  const scripts = preview?.skills.reduce((sum, skill) => sum + (selected.has(skill.name) ? skill.scripts : 0), 0) ?? 0
  const removing = confirmation?.kind === 'uninstall' ? confirmation.name : undefined
  const invalid = confirmation?.kind === 'invalid' ? confirmation.message : undefined
  const description = removing === undefined ? invalid : t('skills.uninstallDescription', { bin })
  const installButton = (placement: 'header' | 'empty') => {
    if (!windows) return <Button variant="outline" disabled={busy} onClick={() => { void prepare(() => bridge.select()) }}>
      {t('skills.select')}
    </Button>
    return <Menu portal align="end" open={pickerMenu === placement} onClose={() => { setPickerMenu(undefined) }}
      items={[{ id: 'folder', label: t('skills.selectFolders') }, { id: 'archive', label: t('skills.selectArchives') }]}
      onSelect={(mode) => {
        setPickerMenu(undefined)
        void prepare(() => bridge.select(mode === 'archive' ? 'archive' : 'folder'))
      }}
      anchor={<Button variant="outline" disabled={busy} aria-haspopup="menu" aria-expanded={pickerMenu === placement}
        onClick={() => { setPickerMenu(pickerMenu === placement ? undefined : placement) }}>{t('skills.select')}</Button>} />
  }

  return <section className={css.section} aria-label={t('skills.title')} data-skill-drop-area
    onDragEnter={(event) => { if (dragStatus(event.dataTransfer) !== undefined) dragDepth.current++; activateDrag(event) }}
    onDragOver={activateDrag}
    onDragLeave={() => { if (--dragDepth.current <= 0) endDrag() }}
    onDrop={drop}>
    {dragging !== undefined && <div className={css.dropOverlay} data-state={dragging} role="status">
      <span className={css.dropNotice}>
        {dragging === 'ready' && <IconDownloadOutlineRegular size={16} aria-hidden />}
        {t(dragging === 'ready' ? 'skills.dropReady' : 'skills.dropInvalid')}
      </span>
    </div>}
    <header className={css.header}><h2 className={css.title}>{t('skills.title')}</h2>{installButton('header')}</header>
    <p className={css.intro}>{t('skills.intro')}</p>
    {listFailed && <p className={css.warning} role="alert">{t('skills.readError')}</p>}
    {!listFailed && inventory === undefined && <div className={css.loading} role="status" aria-label={t('skills.loading')}>
      <IconLoadingOutlineRegular size={20} aria-hidden />
    </div>}
    {inventory !== undefined && <>
      <div className={css.header}>
        <h3 className={css.groupTitle}>{t('skills.installed', { n: inventory.installed.length })}</h3>
        <button className={css.link} type="button" onClick={() => { void show() }}>{showText} <span aria-hidden>↗</span></button>
      </div>
      {inventory.installed.length > 0 ? <ul className={css.rows}>{inventory.installed.map(renderRow)}</ul>
        : <div className={css.empty}>{t('skills.empty')} {installButton('empty')}</div>}
      <p className={css.caption}>{t('skills.folderNote', { path: windows ? inventory.installDirectory : '~/.agents/skills' })}</p>
      {inventory.builtIn.length > 0 && <>
        <h3 className={css.groupTitle}>{t('skills.builtIn', { n: inventory.builtIn.length })}</h3>
        <ul className={css.rows}>{inventory.builtIn.map(renderRow)}</ul>
      </>}
    </>}
    <Modal open={confirmation !== undefined} onClose={close} closeLabel={t('skills.close')}
      className={css.wideDialog ?? ''}
      title={removing === undefined ? t('skills.installTitle') : t('skills.uninstallTitle', { name: removing })}
      {...(description === undefined ? {} : { description })}
      footer={invalid !== undefined
        ? <Button variant="outline" data-modal-autofocus onClick={close}>{t('skills.ok')}</Button>
        : <>
          <Button variant="outline" data-modal-autofocus disabled={busy} onClick={close}>{t('skills.cancel')}</Button>
          <Button variant={multiple ? 'primary' : 'outline'}
            className={removing !== undefined ? css.delete : multiple ? css.installSelected : undefined}
            disabled={busy || (preview !== undefined && selected.size === 0)}
            onClick={() => { void apply() }}>{removing !== undefined ? t('skills.uninstall')
              : multiple ? t('skills.installMany', { n: selected.size }) : t('skills.install')}</Button>
        </>}>
      {preview !== undefined && <>
        <ul className={css.preview} data-scroll={preview.skills.length > 6 || undefined}>{preview.skills.map((skill) => {
          const checked = selected.has(skill.name)
          const detail = <span className={css.details}>
            <strong className={css.name}>{skill.name}</strong>
            <span className={css.description}>{skill.description}</span>
            {checked && skill.replacesExisting && <span className={css.warning}>{t('skills.replaces', { bin })}</span>}
          </span>
          return <li key={skill.name}>{!multiple ? detail : <label className={css.previewChoice}>
            <CheckboxInput checked={checked} disabled={busy} aria-label={skill.name}
              onChange={(next) => { setSelected((current) => {
                const updated = new Set(current)
                if (next) updated.add(skill.name)
                else updated.delete(skill.name)
                return updated
              }) }} />
            {detail}
          </label>}</li>
        })}</ul>
        {scripts > 0 && <p className={`${css.warning} ${css.scriptNote}`} data-multiple={multiple || undefined}>
          <IconWarningOutlineRegular size={16} aria-hidden />
          {t(scripts === 1 ? 'skills.oneScript' : 'skills.scripts', { n: scripts })}</p>}
        <Tooltip label={preview.installDirectory} onlyWhenClipped={preview.displayDirectory === undefined} portal>
          <p className={`${css.caption} ${css.installPath}`}>
            {t('skills.destination', { path: preview.displayDirectory ?? preview.installDirectory })}
          </p>
        </Tooltip>
      </>}
    </Modal>
  </section>
}
