import type { ReactNode } from 'react'
import { SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import css from './ModelMenuSwitch.module.css'

interface ModelMenuSwitchInjected {
  /** Return to the Code Agent draft's native Agent menu. */
  readonly openAgents: () => void
}

/** Offer both types of Code Agent on the dsh model menu of a blank Project conversation. */
export function ModelMenuSwitch({
  dismiss, openAgents, codeAgent, t,
}: InjectFace<ModelMenuSwitchInjected> & PropsRuntime<'conversation.input.model.header'> & PropsLocale<'paperpanelNativeAgents'>): ReactNode {
  if (codeAgent !== true) return null
  return (
    <SegmentedControl id="pp-model-mode" className={css.switch} label={t('picker.aria')} value="models"
      options={[{ value: 'models', label: t('switch.models') }, { value: 'agents', label: t('switch.agents') }]}
      onChange={(next) => {
        if (next !== 'agents') return
        dismiss()
        openAgents()
      }} />
  )
}
