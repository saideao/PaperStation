/** Build-time values that bundlers replace before client code reaches a browser. */
declare const __DSH_PRODUCT_NAME__: string

declare const process: {
  readonly env: {
    readonly NODE_ENV?: string
    readonly [name: `DSH_CLIENT_${string}`]: string | undefined
  }
}
