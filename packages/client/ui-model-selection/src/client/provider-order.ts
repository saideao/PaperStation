/** Shared provider presentation for the composer and command model pickers. */

/**
 * Put the account and official providers first, preserving every other relative order.
 * @param groups - Provider groups in catalog order.
 * @returns a sorted copy; model order within each group is unchanged.
 */
export function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {
  return groups.toSorted((left, right) =>
    (left.id === 'deepseek-account' ? 0 : left.id === 'deepseek-official' ? 1 : 2)
      - (right.id === 'deepseek-account' ? 0 : right.id === 'deepseek-official' ? 1 : 2))
}

/**
 * Localize the two built-in DeepSeek routes and keep adapter-owned names for other providers.
 * @param provider - provider identity and catalog display name.
 * @param t - model picker's translator.
 * @returns the provider name shown in either picker.
 */
export function modelProviderName(
  provider: { readonly id: string; readonly name: string },
  t: (key: 'provider.account' | 'provider.official') => string,
): string {
  if (provider.id === 'deepseek-account') return t('provider.account')
  if (provider.id === 'deepseek-official') return t('provider.official')
  return provider.name
}
