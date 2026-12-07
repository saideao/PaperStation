/** Localized titles for projected step-process activity. */
import type { ChatViewSlotProps } from '../contract/slots.ts'
import type { ProcessActivity, ProcessActivitySummary } from '../contract/process-groups.ts'

/**
 * Summarize a closed group with its main activities followed by the rejected call count.
 * @param summary - ranked work and phase evidence for this range.
 * @param t - Chat namespace translator.
 * @param language - active document language tag.
 * @returns the secondary disclosure title.
 */
export function processTitle(
  summary: ProcessActivitySummary,
  t: ChatViewSlotProps['t'],
  language: string,
): string {
  // German nouns keep their capitalization when another activity precedes them.
  const preserveCase = /^de(?:-|$)/iu.test(language)
  const continuation = (label: string): string => preserveCase ? label : label.charAt(0).toLowerCase() + label.slice(1)
  const categories: Exclude<ProcessActivity, 'rejectedCommand' | 'rejectedTool'>[] = []
  let commands = 0
  let tools = 0
  for (const { kind, count } of summary.counts) {
    switch (kind) {
      case 'rejectedCommand': commands = count; break
      case 'rejectedTool': tools = count; break
      default: categories.push(kind)
    }
  }
  const rejected = rejectionTitle(commands, tools, t)
  const title = activityTitle(categories, t, continuation)
  if (title === undefined) return rejected ?? t('message.stepProcess.done.thinking')
  return rejected === undefined ? title : title + t('message.stepProcess.comma') + continuation(rejected)
}

function rejectionTitle(commands: number, tools: number, t: ChatViewSlotProps['t']): string | undefined {
  if (commands > 0 && tools > 0) return t('message.stepProcess.done.rejectedActions', { count: commands + tools })
  if (commands > 0) return commands === 1 ? t('message.stepProcess.done.rejectedCommand')
    : t('message.stepProcess.done.rejectedCommands', { count: commands })
  if (tools > 0) return tools === 1 ? t('message.stepProcess.done.rejectedTool')
    : t('message.stepProcess.done.rejectedTools', { count: tools })
  return undefined
}

function activityTitle(
  categories: readonly Exclude<ProcessActivity, 'rejectedCommand' | 'rejectedTool'>[],
  t: ChatViewSlotProps['t'],
  continuation: (label: string) => string,
): string | undefined {
  const labels = categories.slice(0, 3).map(kind => t(`message.stepProcess.done.${kind}`))
  const first = labels[0]
  if (first === undefined) return undefined
  const second = labels[1]
  if (second === undefined) return first
  if (labels.length === 2) {
    const prefix = t('message.stepProcess.sharedPrefix')
    const shared = prefix !== '' && first.startsWith(prefix) && second.startsWith(prefix)
    return t('message.stepProcess.joinTwo', { first, second: continuation(shared ? second.slice(prefix.length) : second) })
  }
  const title = [first, ...labels.slice(1).map(continuation)].join(t('message.stepProcess.comma'))
  return categories.length > 3 ? t('message.stepProcess.more', { title }) : title
}
