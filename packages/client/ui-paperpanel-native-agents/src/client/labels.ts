/**
 * Localized chrome for the shared primitives (markdown, diff and terminal blocks), from the dsh `conversation`
 * dictionary — the same words the dsh tool cards use (ui-tool primitive-labels.ts / terminal-card-model.ts; plugins
 * may not import those at run time, so the few lines are repeated here).
 */
import type { DiffBlockLabels, MarkdownLabels, TerminalBlockLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'

type T = TranslateNS<'conversation'>

/**
 * Markdown labels.
 * @param t - conversation dictionary.
 * @returns the labels.
 */
export function markdownLabels(t: T): MarkdownLabels {
  return {
    code: {
      copyLabel: t('copy'), copiedLabel: t('copied'),
      toolbarLabels: { codeLabel: t('codeBlock.title'), wrapLabel: t('codeBlock.wrap'), unwrapLabel: t('codeBlock.unwrap') },
    },
    footnotes: t('markdown.footnotes'),
    image: t('markdown.image'), loadImage: t('markdown.loadImage'),
  }
}

/**
 * Diff block labels.
 * @param t - conversation dictionary.
 * @returns the labels.
 */
export function diffBlockLabels(t: T): DiffBlockLabels {
  return {
    codeLabel: t('codeBlock.title'), wrapLabel: t('codeBlock.wrap'), unwrapLabel: t('codeBlock.unwrap'),
    copy: t('copy'),
    copied: t('copied'),
    collapseAria: t('diff.collapseAria'),
    expandAria: count => t('diff.expandAria', { count }),
    collapse: t('collapse'),
    expand: count => t('diff.expandRest', { count }),
  }
}

/**
 * Terminal block labels.
 * @param t - conversation dictionary.
 * @returns the labels.
 */
export function terminalBlockLabels(t: T): TerminalBlockLabels {
  return {
    commandLine: line => t('terminal.commandLine', { n: line }),
    signal: signal => t('terminal.signal', { signal }),
    exitCode: code => t('terminal.exitCode', { code }),
    noExitCode: t('terminal.noExitCode'),
    running: t('terminal.running'),
    failed: t('terminal.failed'),
    done: t('terminal.done'),
    copy: t('copy'),
    copied: t('copied'),
    noOutput: t('terminal.noOutput'),
    collapseAria: t('terminal.collapseAria'),
    collapse: t('collapse'),
    expandAria: hidden => t('terminal.expandAria', { n: hidden }),
    expand: hidden => t('terminal.expandRest', { n: hidden }),
  }
}
