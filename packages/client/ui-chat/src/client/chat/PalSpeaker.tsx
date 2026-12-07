/**
 * PaperStation preview (owner 11-17, Max brand/paperstation-final README 1): the line over each answer, a Pal face and
 * 「PaperStation」. Each answer keeps one face, picked from a seed that stays the same across renders, scrolling and
 * reopening the conversation; an answer still being written shows the main face.
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { memo } from 'react'
import happy from '../assets/pal/pal-happy.svg'
import idea from '../assets/pal/pal-idea.svg'
import love from '../assets/pal/pal-love.svg'
import main from '../assets/pal/pal-main.svg'
import surprised from '../assets/pal/pal-surprised.svg'
import wink from '../assets/pal/pal-wink.svg'
import css from './TurnProcessNodeView.module.css'

/** The six faces the owner chose, in the order of the brief. */
export const PAL_FACES: readonly string[] = [love, happy, wink, idea, main, surprised]

/**
 * The face for one answer.
 * @param seed - stable for that answer (its Turn's start time and number); undefined while it is being written.
 * @returns the face's image address.
 */
export function palFace(seed: string | undefined): string {
  if (seed === undefined) return main
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return PAL_FACES[(hash >>> 0) % PAL_FACES.length] ?? main
}

/**
 * The speaker line: a 32px Pal (Max 41792969), 「PaperStation」 (13px, secondary) and the grey 「AI 生成」 label
 * (Max brand/ai-label 1).
 */
export const PalSpeaker = memo(function PalSpeaker({ seed, aiTag, t }: PropsLocale<'chat'> & {
  readonly seed: string | undefined
  readonly aiTag: string
}) {
  return (
    <div className={css.speaker} data-pal-speaker data-pal-live={seed === undefined || undefined}>
      <img className={css.pal} src={palFace(seed)} width={32} height={32} alt="" draggable={false} />
      <span aria-hidden="true">{t('message.speakerName')}</span>
      <span className={css.aiTag}>{aiTag}</span>
    </div>
  )
})
