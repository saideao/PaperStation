/**
 * Each agent's own official icon (owner via Cindy cfb06d1e; Max v1.1 section 10, sources in licenses.md): unchanged
 * shape and colour, only to say whose product it is. Codex has a light and a dark picture; the other two use one.
 */
import type { ReactNode } from 'react'
import claudeCode from './assets/claude-code.png'
import codexLight from './assets/codex-light.png'
import codexDark from './assets/codex-dark.png'
import codebuddy from './assets/codebuddy.png'
import type { NativeAgentProvider } from './contract.ts'
import css from './ProviderIcon.module.css'

const ICONS: Record<NativeAgentProvider, { light: string; dark: string }> = {
  'claude-code': { light: claudeCode, dark: claudeCode },
  'codex': { light: codexLight, dark: codexDark },
  'codebuddy': { light: codebuddy, dark: codebuddy },
}

/** Display names (also the fallback before the Host reports one). */
export const PROVIDER_NAMES: Record<NativeAgentProvider, string> = {
  'claude-code': 'Claude Code',
  'codex': 'Codex',
  'codebuddy': 'CodeBuddy',
}

/**
 * One agent's icon.
 * @param props - which agent, the size in px and the active colour scheme.
 * @returns the icon.
 */
export function ProviderIcon({ providerId, size, dark }: { providerId: NativeAgentProvider; size: number; dark: boolean }): ReactNode {
  const icon = ICONS[providerId]
  return <img className={css.icon} src={dark ? icon.dark : icon.light} alt="" width={size} height={size} draggable={false}
    data-pp-agent-icon={providerId} />
}

/**
 * Settings → 模型 → 「本机 Agent」 square (#底座:#101, Max 9aba8200 3): the same icon the model lists show, 20px inside the
 * paper plugin's 28px square; an agent without a picture keeps its letter.
 * @param props - the row's agent (`cli:codex`, …), its letter, and the colour scheme.
 * @returns the icon or the letter.
 */
export function LocalAgentSquareIcon({ provider, letter, useScheme }: {
  provider: string
  letter: string
  useScheme: <U>(select: (scheme: 'light' | 'dark') => U) => U
}): ReactNode {
  const dark = useScheme(scheme => scheme === 'dark')
  const id = provider.startsWith('cli:') ? provider.slice(4) : provider
  if (!Object.hasOwn(ICONS, id)) return letter
  return <ProviderIcon providerId={id as NativeAgentProvider} size={20} dark={dark} />
}
