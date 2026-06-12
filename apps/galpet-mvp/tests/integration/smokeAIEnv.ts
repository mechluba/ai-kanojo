import { getAIProviderLabel, getDefaultAIBaseUrl, type AIProvider } from '../../src/runtime/localRuntimeConfig'

type SmokeAIEnv = Record<string, string | undefined>

export type SmokeAIEnvResult =
  | {
      status: 'ready'
      provider: AIProvider
      apiKey: string
      model: string
      baseUrl: string
      providerLabel: string
    }
  | {
      status: 'skip'
      reason: string
    }
  | {
      status: 'invalid'
      reason: string
    }

export function resolveSmokeAIEnv(env: SmokeAIEnv): SmokeAIEnvResult {
  const providerResult = getSmokeAIProvider(env)
  if (providerResult.status === 'invalid') {
    return providerResult
  }

  const provider = providerResult.provider
  const apiKey = getSmokeAIValue(env, provider, 'apiKey')
  if (!apiKey) {
    return { status: 'skip', reason: 'AI smoke credentials are not configured' }
  }
  const model = getSmokeAIValue(env, provider, 'model') || (provider === 'deepseek' ? 'deepseek-v4-flash' : '')
  const baseUrl = getSmokeAIValue(env, provider, 'baseUrl') || getDefaultAIBaseUrl(provider)
  if (provider === 'custom' && (!model || !baseUrl)) {
    return { status: 'invalid', reason: 'Custom AI smoke requires AI model and AI base URL' }
  }

  return {
    status: 'ready',
    provider,
    apiKey,
    model,
    baseUrl,
    providerLabel: getAIProviderLabel(provider),
  }
}

function getSmokeAIProvider(env: SmokeAIEnv): { status: 'ready'; provider: AIProvider } | { status: 'invalid'; reason: string } {
  const explicitProvider = clean(env.AI_PROVIDER) || clean(env.VITE_AI_PROVIDER)
  if (explicitProvider) {
    const provider = normalizeAIProvider(explicitProvider)
    if (!provider) {
      return { status: 'invalid', reason: 'AI provider must be deepseek, ark, or custom' }
    }
    return { status: 'ready', provider }
  }
  if (clean(env.ARK_API_KEY) || clean(env.VITE_ARK_API_KEY)) {
    return { status: 'ready', provider: 'ark' }
  }
  if (clean(env.AI_API_KEY) || clean(env.VITE_AI_API_KEY)) {
    return { status: 'ready', provider: 'custom' }
  }
  return { status: 'ready', provider: 'deepseek' }
}

function getSmokeAIValue(env: SmokeAIEnv, provider: AIProvider, field: 'apiKey' | 'model' | 'baseUrl'): string {
  const generic = {
    apiKey: clean(env.AI_API_KEY) || clean(env.VITE_AI_API_KEY),
    model: clean(env.AI_MODEL) || clean(env.VITE_AI_MODEL),
    baseUrl: clean(env.AI_BASE_URL) || clean(env.VITE_AI_BASE_URL),
  }[field]
  if (generic) {
    return generic
  }

  if (provider === 'ark') {
    return (
      {
        apiKey: clean(env.ARK_API_KEY) || clean(env.VITE_ARK_API_KEY),
        model: clean(env.ARK_MODEL) || clean(env.VITE_ARK_MODEL),
        baseUrl: clean(env.ARK_BASE_URL) || clean(env.VITE_ARK_BASE_URL),
      }[field] ?? ''
    )
  }

  if (provider === 'custom') {
    return ''
  }

  return (
    {
      apiKey: clean(env.DEEPSEEK_API_KEY) || clean(env.VITE_DEEPSEEK_API_KEY),
      model: clean(env.DEEPSEEK_MODEL) || clean(env.VITE_DEEPSEEK_MODEL),
      baseUrl: clean(env.DEEPSEEK_BASE_URL) || clean(env.VITE_DEEPSEEK_BASE_URL),
    }[field] ?? ''
  )
}

function clean(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAIProvider(value: string): AIProvider | undefined {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'deepseek' || normalized === 'ark' || normalized === 'custom') {
    return normalized
  }
  return undefined
}
