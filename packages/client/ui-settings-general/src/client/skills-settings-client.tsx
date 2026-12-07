/** Register Desktop Skills settings and give its transient feedback the shell lifetime. */
import { useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { IconWarningOutlineRegular, Toast } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { DesktopSkillsBridge } from '../types.ts'
import { SkillsSection, type SkillsNotice } from './SkillsSection.tsx'

/**
 * Mount the section only in an owning Electron renderer.
 * @param ctx The settings plugin Client context.
 */
export function registerDesktopSkillsSettings(ctx: Context): void {
  const bridge = (globalThis as typeof globalThis & { paperstationSkills?: DesktopSkillsBridge }).paperstationSkills
  if (bridge === undefined) return
  let notice: (SkillsNotice & { readonly sequence: number }) | undefined
  let sequence = 0
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
  const getNotice = () => notice
  const broadcast = () => { for (const listener of listeners) listener() }
  const notify = (result: SkillsNotice) => {
    notice = { ...result, sequence: ++sequence }
    broadcast()
  }
  const Skills = ({ t }: PropsLocale<'settings'>) => <SkillsSection bridge={bridge} notify={notify} t={t} />
  const Feedback = () => {
    const current = useSyncExternalStore(subscribe, getNotice)
    return current === undefined ? null : <Toast key={current.sequence} text={current.text}
      {...current.textTitle === undefined ? {} : { textTitle: current.textTitle }}
      {...current.success ? { tone: 'success' as const } : { icon: <IconWarningOutlineRegular /> }}
      {...current.action === undefined ? {} : { actions: [current.action], holdMs: 10_000 }}
      onDone={() => {
        if (notice !== current) return
        notice = undefined
        broadcast()
      }} />
  }
  const NS = 'settings'
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'pp-skills', order: -16, label: () => t('skills.title'), locale: NS,
  }, Skills))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'skills-notice', locale: NS,
  }, Feedback))
}
