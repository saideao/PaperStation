/**
 * PaperStation community edition (Max 8129ebdd): 「去设置 →」 under a model provider's failure opens Settings → 模型. The
 * plugin's apply sets how (`settings/open-section`); outside it the button does nothing.
 */
let open: () => void = () => undefined

/** @param next - opens Settings → 模型. */
export function setOpenModelSettings(next: () => void): void { open = next }

/** Open Settings → 模型. */
export function openModelSettings(): void { open() }
