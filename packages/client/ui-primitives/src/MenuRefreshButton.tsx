/** Refresh a menu's data while leaving the current items available. */
import { useEffect, useRef, useState } from 'react'
import { IconRefreshOutlineRegular } from './icons/index.tsx'
import { Tooltip } from './Tooltip.tsx'
import css from './MenuRefreshButton.module.css'

/** An icon action whose caller retains the existing menu items on failure. */
export function MenuRefreshButton({ label, failedLabel, onRefresh, loading = false }: {
  label: string
  failedLabel: string
  onRefresh: () => Promise<boolean>
  loading?: boolean
}) {
  const [state, setState] = useState<'idle' | 'refreshing' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const active = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; clearTimeout(timer.current) }
  }, [])
  const refresh = async (): Promise<void> => {
    if (active.current) return
    active.current = true
    clearTimeout(timer.current)
    setState('refreshing')
    try {
      if (await onRefresh()) {
        if (mounted.current) setState('idle')
        return
      }
    } catch { /* The same local feedback describes a failed request. */ }
    finally { active.current = false }
    if (!mounted.current) return
    setState('failed')
    timer.current = setTimeout(() => { setState('idle') }, 2_000)
  }
  const display = loading ? 'refreshing' : state
  return (
    <Tooltip label={state === 'failed' ? failedLabel : label} side="bottom" portal>
      <button type="button" role="menuitem" className={css.refresh} aria-label={label}
        aria-busy={display === 'refreshing' || undefined}
        data-menu-refresh={display} onClick={() => { if (!loading) void refresh() }}>
        <IconRefreshOutlineRegular size={14} aria-hidden />
      </button>
    </Tooltip>
  )
}
