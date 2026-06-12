export type LocalAIProxyEnv = Record<string, unknown>

export const localAIProxyPathPrefix = '/__galpet_ai_proxy/'

export function shouldUseLocalAIProxy(env: LocalAIProxyEnv): boolean {
  const override = normalizeEnvFlag(env.VITE_GALPET_AI_PROXY)
  if (override !== undefined) {
    return override
  }
  return normalizeEnvFlag(env.DEV) === true
}

export function makeLocalAIProxyBaseUrl(targetBaseUrl: string): string {
  const normalized = targetBaseUrl.trim().replace(/\/+$/, '')
  return `${localAIProxyPathPrefix}${encodeURIComponent(normalized)}`
}

function normalizeEnvFlag(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value
  }
  if (typeof value !== 'string') {
    return undefined
  }
  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false
  }
  return undefined
}
