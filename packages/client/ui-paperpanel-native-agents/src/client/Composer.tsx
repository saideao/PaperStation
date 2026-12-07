/**
 * The Agent panel's input box: the Chat page's card (ui-primitives ComposerCard — + on the left, the text, the round
 * send/stop button on the right), the controls in a row under the card. Enter sends, Shift+Enter breaks the
 * line; while a turn runs the button is ■ (stop), and turns into a spinner once stop is pressed. The draft stays
 * when sending fails.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  ComposerAddButton, ComposerCard, ComposerSendButton, IconCloseOutlineRegular, IconPlusOutlineMedium, LinkIconRegular,
  MenuSurface, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentBridge } from './contract.ts'
import css from './Composer.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type ImageNotice = { key: 'composer.imageSize' | 'composer.imagePixels' | 'composer.imageFormat'; file: string }
  | { key: 'composer.imageTotal' | 'composer.imageLimit'; file?: undefined }

/** What the main button does now. */
export type ComposerMode = 'send' | 'stop' | 'stopping' | 'finalizing'

/**
 * The composer.
 * @param props - placeholder, button mode, the send/stop callbacks, the row under the card, and whether it is the hero.
 * @returns the composer.
 */
export function Composer({
  placeholder, mode, busy, onSend, onStop, under, hero, planMode = false, onShiftTab, commands, disabled = false, dark = false,
  hold = false, prefill, input, imageScope, checkImages, t,
}: {
  placeholder: string
  /** Greyed while the agent cannot run (its sign-in or install card shows). */
  disabled?: boolean
  /** Dark theme: the greyed composer uses solid colours instead of fading the card (Max d00505fc). */
  dark?: boolean
  /** Typing goes on but sending waits (a setting is being applied — Max a95b020e). */
  hold?: boolean
  prefill?: { readonly text: string; readonly seq: number } | undefined
  input?: { readonly text: string; readonly onChange: (text: string) => void } | undefined
  mode: ComposerMode
  /** Claude is in plan mode: the box is outlined in blue (Max v1.1 section 5). */
  planMode?: boolean
  /** Shift+Tab cycles the agent's modes, as in its terminal. */
  onShiftTab?: (() => void) | undefined
  /** The agent's slash commands; none (Codex) means 「/」 offers nothing. */
  commands?: readonly { name: string; description: string }[] | undefined
  /** A message is on its way: the button waits and the text stays. */
  busy: boolean
  onSend: (text: string, files?: readonly File[]) => Promise<boolean>
  /** A Code Agent draft or conversation within which selected images stay available. */
  imageScope?: string | undefined
  /** Decode files through the owning Desktop document before adding them to this draft. */
  checkImages?: NativeAgentBridge['checkImages']
  onStop: () => void
  under: ReactNode
  hero: boolean
  t: T
}): ReactNode {
  const [localText, setLocalText] = useState('')
  const text = input?.text ?? localText
  const setText = input?.onChange ?? setLocalText
  const [highlight, setHighlight] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [selection, setSelection] = useState<{ scope: string; files: readonly File[] }>()
  const images = selection !== undefined && selection.scope === imageScope ? selection.files : []
  const [checkingImages, setCheckingImages] = useState(false)
  const [imageNotices, setImageNotices] = useState<readonly ImageNotice[]>([])
  const imageCheck = useRef(0)
  const picker = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    setSelection(undefined)
    setCheckingImages(false)
    setImageNotices([])
    return () => { imageCheck.current++ }
  }, [imageScope])
  useEffect(() => {
    if (imageNotices.length === 0) return
    const timer = setTimeout(() => { setImageNotices([]) }, 5000)
    return () => { clearTimeout(timer) }
  }, [imageNotices])
  const addImages = async (files: readonly File[]): Promise<void> => {
    if (imageScope === undefined || checkImages === undefined || files.length === 0) return
    const revision = ++imageCheck.current
    setCheckingImages(true)
    const selected = files.slice(0, 16)
    const validation = await checkImages(selected).catch(() => undefined)
    if (imageCheck.current !== revision) return
    const next = [...images]
    const notices: ImageNotice[] = []
    let total = images.reduce((size, file) => size + file.size, 0)
    for (const [index, file] of selected.entries()) {
      const checked = validation?.ok === true ? validation.value[index] : undefined
      const reason = file.size > 4 * 1024 * 1024 ? 'size' : checked === undefined ? 'format' : checked
      if (reason !== null) {
        const key = reason === 'size' ? 'composer.imageSize' : reason === 'pixels' ? 'composer.imagePixels' : 'composer.imageFormat'
        notices.push({ key, file: file.name })
      } else if (next.length >= 4) {
        if (!notices.some(notice => notice.key === 'composer.imageLimit')) notices.push({ key: 'composer.imageLimit' })
      } else if (total + file.size > 8 * 1024 * 1024) {
        if (!notices.some(notice => notice.key === 'composer.imageTotal')) notices.push({ key: 'composer.imageTotal' })
      } else {
        next.push(file)
        total += file.size
      }
    }
    if (files.length > selected.length && !notices.some(notice => notice.key === 'composer.imageLimit')) {
      notices.push({ key: 'composer.imageLimit' })
    }
    setSelection({ scope: imageScope, files: next })
    setImageNotices(notices)
    setCheckingImages(false)
  }
  useEffect(() => {
    if (prefill === undefined) return
    setText(prefill.text)
    area.current?.focus()
  }, [prefill, setText])
  // Slash commands (Max v1.1 section 5): while the box holds only 「/word」, list the agent's commands that start so.
  const slash = /^\/(\S*)$/u.exec(text)
  const matches = slash === null || dismissed || commands === undefined ? []
    : commands.filter(command => command.name.toLowerCase().startsWith((slash[1] ?? '').toLowerCase())).slice(0, 8)
  const complete = (name: string): void => {
    setText(`/${name} `)
    setDismissed(false)
    area.current?.focus()
  }
  const composing = useRef(false)
  useLayoutEffect(() => {
    const element = area.current
    if (element === null) return
    element.style.height = '0px'
    element.style.height = `${element.scrollHeight}px`
  }, [text])
  const send = (): void => {
    if (mode !== 'send' || busy || disabled || hold || checkingImages || text.trim() === '') return
    const request = images.length === 0 ? onSend(text) : onSend(text, images)
    void request.then((sent) => {
      if (sent) { setText(''); setSelection(undefined) }
    })
  }
  const keydown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (composing.current || event.nativeEvent.isComposing) return
    if (event.key === 'Tab' && event.shiftKey && onShiftTab !== undefined) {
      event.preventDefault()
      onShiftTab()
      return
    }
    if (matches.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setHighlight((highlight + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
        return
      }
      if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
        event.preventDefault()
        complete(matches[Math.min(highlight, matches.length - 1)]?.name ?? '')
        return
      }
      if (event.key === 'Escape') { event.preventDefault(); setDismissed(true); return }
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    send()
  }
  return (
    <div className={css.root} data-hero={hero || undefined} data-pp-agent-composer-root>
      {matches.length > 0 && (
        <MenuSurface className={css.commands} role="listbox" data-pp-agent-commands>
          {matches.map((command, index) => (
            <button key={command.name} type="button" role="option" aria-selected={index === Math.min(highlight, matches.length - 1)}
              className={css.command} onMouseDown={(event) => { event.preventDefault(); complete(command.name) }}>
              <span className={css.commandName}>{`/${command.name}`}</span>
              <span className={css.commandDescription}>{command.description}</span>
            </button>
          ))}
        </MenuSurface>
      )}
      {imageScope !== undefined && <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp"
        multiple hidden data-pp-agent-image-picker onChange={(event) => {
          const selected = [...event.target.files ?? []]
          event.target.value = ''
          void addImages(selected)
        }} />}
      {imageNotices.length > 0 && <div role="status" className={css.imageNotice}>
        {imageNotices.map(({ key, file }, index) => <div key={index}>{file === undefined ? t(key) : t(key, { file })}</div>)}
      </div>}
      {images.length > 0 && imageScope !== undefined && (
        <div className={css.attachments} data-pp-agent-image-draft>
          {images.map((image, index) => (
            <div key={index} className={css.attachment}>
              <LinkIconRegular kind="image" size={12} className={css.attachmentIcon} />
              <Tooltip label={image.name} onlyWhenClipped portal>
                <span className={css.attachmentName}>{image.name}</span>
              </Tooltip>
              <button type="button" className={css.removeImage} disabled={busy || checkingImages}
                aria-label={t('composer.removeImage', { name: image.name })} onClick={() => {
                  setSelection({ scope: imageScope, files: images.filter((_, position) => position !== index) })
                }}>
                <IconCloseOutlineRegular size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {/* The Chat page's card (Max #底座:#52 1d1d3f0a): 「+」, the text, send / stop on one line; plan mode outlines it. */}
      <ComposerCard className={css.card} data-pp-agent-composer data-plan={planMode || undefined}
        outline={planMode ? 'plan' : undefined}
        data-disabled={disabled || undefined} data-dark={dark || undefined}
        leading={(
          <ComposerAddButton disabled={imageScope === undefined || disabled || busy || checkingImages || mode !== 'send' || images.length >= 4}
            aria-label={t(imageScope === undefined ? 'composer.add' : 'composer.addImage')} onClick={() => { picker.current?.click() }}>
            <IconPlusOutlineMedium size={14} />
          </ComposerAddButton>
        )}
        trailing={mode === 'send' ? (
          <ComposerSendButton state={busy ? 'sending' : 'send'} aria-label={t('composer.send')} data-busy={busy || undefined}
            disabled={disabled || hold || checkingImages || text.trim() === ''} onClick={send} />
        ) : (
          // Writing the edit cards: a greyed-out stop, as in the mockup (Max 4ca630c9 #3); stopping keeps the arc.
          <ComposerSendButton data-stop data-finalizing={mode === 'finalizing' || undefined}
            state={mode === 'stopping' ? 'stopping' : mode === 'finalizing' ? 'stop-waiting' : 'stop'}
            aria-label={mode === 'finalizing' ? t('paper.finalizing') : mode === 'stopping' ? t('composer.stopping') : t('composer.stop')}
            onClick={onStop} />
        )}>
        <textarea
          ref={area}
          className={ComposerCard.inputClassName}
          value={text}
          rows={1}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => { setText(event.target.value); setHighlight(0); setDismissed(false) }}
          onKeyDown={keydown}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
        />
      </ComposerCard>
      <div className={css.under} data-pp-agent-under>{under}</div>
      {/* The Chat page's quiet line under every composer: the answers are AI-written (Max #底座:#52 1d1d3f0a 4). */}
      <p className={css.aiNote} data-pp-ai-note>{t('composer.aiNotice')}</p>
    </div>
  )
}
