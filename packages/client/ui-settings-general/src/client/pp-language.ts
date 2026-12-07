/** @returns whether the current document language uses Chinese number and date formats. */
export const isChinese = (): boolean => (document.documentElement.lang || 'zh').toLowerCase().startsWith('zh')
