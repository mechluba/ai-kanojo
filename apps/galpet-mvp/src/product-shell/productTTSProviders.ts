const realProductTTSProviderNames = new Set(['volcengine-http'])

export function isRealProductTTSProvider(provider: string): boolean {
  return realProductTTSProviderNames.has(provider)
}
