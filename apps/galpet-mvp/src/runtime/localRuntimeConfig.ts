import { createDefaultHeroinePersona, type HeroinePersona } from '../domain/types'

export type RuntimeConfigSource = 'env' | 'local' | 'mixed' | 'none'
export type AIProvider = 'deepseek' | 'ark' | 'custom'

export type RuntimeConfigWarning = {
  code: 'local_config_invalid' | 'env_ai_provider_invalid' | 'local_ai_provider_invalid'
  detail: string
}

export type RuntimeAIConfig = {
  provider: AIProvider
  apiKey: string
  model: string
  baseUrl: string
}

export type RuntimeConfig = {
  source: RuntimeConfigSource
  sources: {
    ai: RuntimeConfigSource
    tts: RuntimeConfigSource
    proactive: RuntimeConfigSource
    persona: RuntimeConfigSource
    live2d: RuntimeConfigSource
  }
  warnings: RuntimeConfigWarning[]
  ai: RuntimeAIConfig
  tts: {
    appId: string
    token: string
    voiceType: string
    cluster: string
    endpoint: string
  }
  proactive: {
    quietHours: {
      enabled: boolean
      startHour: number
      endHour: number
    }
  }
  persona: HeroinePersona
  live2d: {
    modelUrl: string
    cubismCoreUrl: string
  }
}

export type RuntimeConfigSummary = {
  ai: {
    configured: boolean
    provider: AIProvider
    providerLabel: string
    source: RuntimeConfigSource
    model: string
    baseUrl: string
  }
  tts: {
    configured: boolean
    source: RuntimeConfigSource
    cluster: string
    endpoint: string
  }
  proactive: {
    source: RuntimeConfigSource
    quietHours: RuntimeConfig['proactive']['quietHours']
  }
  persona: {
    source: RuntimeConfigSource
    name: string
  }
  live2d: {
    configured: boolean
    source: RuntimeConfigSource
    modelUrl: string
    cubismCoreUrl: string
  }
  warningCodes: RuntimeConfigWarning['code'][]
}

export type RuntimeEnv = Record<string, string | undefined>

export type LocalRuntimeConfigInput = {
  ai: {
    provider?: AIProvider
    apiKey: string
    model?: string
    baseUrl?: string
  }
  tts: {
    appId: string
    token: string
    voiceType: string
    cluster?: string
    endpoint?: string
  }
  proactive: RuntimeConfig['proactive']
  persona?: Partial<HeroinePersona>
  live2d?: {
    modelUrl?: string
    cubismCoreUrl?: string
  }
}

type NormalizedLocalRuntimeConfig = Omit<RuntimeConfig, 'source' | 'sources' | 'warnings'>

const localRuntimeConfigKey = 'galpet.runtimeConfig.v1'
const defaultModel = 'deepseek-v4-flash'
const defaultTTSCluster = 'volcano_icl'
const defaultQuietHours = { enabled: false, startHour: 22, endHour: 7 }
const arkDefaultBaseUrl = 'https://ark.cn-beijing.volces.com/api/v3'
const localConfigInvalidWarning: RuntimeConfigWarning = {
  code: 'local_config_invalid',
  detail: '本地运行配置已损坏，已回退到安全默认配置',
}
const envAIProviderInvalidWarning: RuntimeConfigWarning = {
  code: 'env_ai_provider_invalid',
  detail: 'AI Provider 环境变量无效，已忽略这组 AI 环境配置',
}
const localAIProviderInvalidWarning: RuntimeConfigWarning = {
  code: 'local_ai_provider_invalid',
  detail: '本地 AI Provider 配置无效，已忽略这组本地 AI 凭据',
}

export function loadRuntimeConfig(env: RuntimeEnv): RuntimeConfig {
  const envConfigResult = fromEnv(env)
  const envConfig = envConfigResult.config
  const localConfigResult = loadLocalRuntimeConfig()
  const localConfig = localConfigResult.config
  const emptyConfig = createEmptyLocalRuntimeConfig()
  const baseConfig = localConfig ?? emptyConfig
  const localSourceConfig = localConfig ?? createEmptySourceConfig()
  const hasQuietHoursEnv = hasAnyQuietHoursEnv(env)

  const aiProvider = envConfig.ai.provider ?? baseConfig.ai.provider
  const ai = {
    provider: aiProvider,
    apiKey: envConfig.ai.apiKey || baseConfig.ai.apiKey,
    model: envConfig.ai.model || baseConfig.ai.model || getDefaultAIModel(aiProvider),
    baseUrl: envConfig.ai.baseUrl || baseConfig.ai.baseUrl,
  }
  const tts = {
    appId: envConfig.tts.appId || baseConfig.tts.appId,
    token: envConfig.tts.token || baseConfig.tts.token,
    voiceType: envConfig.tts.voiceType || baseConfig.tts.voiceType,
    cluster: envConfig.tts.cluster || baseConfig.tts.cluster || defaultTTSCluster,
    endpoint: envConfig.tts.endpoint || baseConfig.tts.endpoint,
  }
  const proactive = hasQuietHoursEnv ? envConfig.proactive : baseConfig.proactive
  const persona = {
    name: envConfig.persona.name || baseConfig.persona.name,
    profile: envConfig.persona.profile || baseConfig.persona.profile,
    speakingStyle: envConfig.persona.speakingStyle || baseConfig.persona.speakingStyle,
  }
  const live2d = {
    modelUrl: envConfig.live2d.modelUrl || baseConfig.live2d.modelUrl,
    cubismCoreUrl: envConfig.live2d.cubismCoreUrl || baseConfig.live2d.cubismCoreUrl,
  }
  const normalized = normalizeConfig({ ai, tts, proactive, persona, live2d })
  const sources = {
    ai: getAIConfigSource(envConfig, localSourceConfig, normalized),
    tts: getTTSConfigSource(envConfig, baseConfig, normalized),
    proactive: hasQuietHoursEnv ? 'env' : localConfig?.proactive.quietHours.enabled ? 'local' : 'none',
    persona: getPersonaConfigSource(envConfig, localSourceConfig),
    live2d: getConfiguredSource(
      envConfig.live2d.modelUrl || envConfig.live2d.cubismCoreUrl,
      localSourceConfig.live2d.modelUrl || localSourceConfig.live2d.cubismCoreUrl,
    ),
  } satisfies RuntimeConfig['sources']

  return {
    ...normalized,
    source: combineSources(Object.values(sources)),
    sources,
    warnings: [
      ...(localConfigResult.warning ? [localConfigResult.warning] : []),
      ...(envConfigResult.warning ? [envConfigResult.warning] : []),
    ],
  }
}

export function summarizeRuntimeConfig(config: RuntimeConfig): RuntimeConfigSummary {
  return {
    ai: {
      configured: isRuntimeAIConfigUsable(config.ai),
      provider: config.ai.provider,
      providerLabel: getAIProviderLabel(config.ai.provider),
      source: config.sources.ai,
      model: config.ai.model,
      baseUrl: config.ai.baseUrl,
    },
    tts: {
      configured: Boolean(config.tts.appId && config.tts.token && config.tts.voiceType),
      source: config.sources.tts,
      cluster: config.tts.cluster,
      endpoint: config.tts.endpoint,
    },
    proactive: {
      source: config.sources.proactive,
      quietHours: { ...config.proactive.quietHours },
    },
    persona: {
      source: config.sources.persona,
      name: config.persona.name,
    },
    live2d: {
      configured: Boolean(config.live2d.modelUrl && config.live2d.cubismCoreUrl),
      source: config.sources.live2d,
      modelUrl: config.live2d.modelUrl,
      cubismCoreUrl: config.live2d.cubismCoreUrl,
    },
    warningCodes: config.warnings.map((warning) => warning.code),
  }
}

export function saveLocalRuntimeConfig(input: LocalRuntimeConfigInput): void {
  localStorage.setItem(localRuntimeConfigKey, JSON.stringify(normalizeConfig(input)))
}

export function clearLocalRuntimeConfig(): void {
  localStorage.removeItem(localRuntimeConfigKey)
}

export function maskSecret(value: string): string {
  if (!value) {
    return '未配置'
  }

  if (value.length <= 8) {
    return `${value.slice(0, 2)}...`
  }

  return `${value.slice(0, 4)}...${value.slice(-4)}`
}

export function getAIProviderLabel(provider: AIProvider): string {
  if (provider === 'ark') {
    return 'Ark'
  }
  if (provider === 'custom') {
    return 'Custom'
  }
  return 'DeepSeek'
}

export function getDefaultAIBaseUrl(provider: AIProvider): string {
  if (provider === 'ark') {
    return arkDefaultBaseUrl
  }
  if (provider === 'custom') {
    return ''
  }
  return 'https://api.deepseek.com'
}

export function isRuntimeAIConfigUsable(ai: RuntimeAIConfig): boolean {
  if (!ai.apiKey || !ai.model) {
    return false
  }

  return ai.provider !== 'custom' || Boolean(ai.baseUrl)
}

function fromEnv(env: RuntimeEnv): { config: PartialLocalRuntimeConfigInput; warning?: RuntimeConfigWarning } {
  const providerResult = getEnvAIProvider(env)
  const provider = providerResult.provider
  const aiConfig = providerResult.warning
    ? { provider: undefined, apiKey: '', model: '', baseUrl: '' }
    : {
        provider,
        apiKey: getEnvAIValue(env, provider, 'apiKey'),
        model: getEnvAIValue(env, provider, 'model'),
        baseUrl: getEnvAIValue(env, provider, 'baseUrl'),
      }
  return {
    config: {
      ai: aiConfig,
      tts: {
        appId: env.VITE_VOLCENGINE_TTS_APP_ID?.trim() ?? '',
        token: env.VITE_VOLCENGINE_TTS_TOKEN?.trim() ?? '',
        voiceType: env.VITE_VOLCENGINE_TTS_VOICE_TYPE?.trim() ?? '',
        cluster: env.VITE_VOLCENGINE_TTS_CLUSTER?.trim() ?? '',
        endpoint: env.VITE_VOLCENGINE_TTS_ENDPOINT?.trim() ?? '',
      },
      proactive: {
        quietHours: {
          enabled: env.VITE_GALPET_QUIET_HOURS_ENABLED === 'true',
          startHour: parseHour(env.VITE_GALPET_QUIET_HOURS_START, defaultQuietHours.startHour),
          endHour: parseHour(env.VITE_GALPET_QUIET_HOURS_END, defaultQuietHours.endHour),
        },
      },
      persona: {
        name: env.VITE_GALPET_HEROINE_NAME?.trim() ?? '',
        profile: env.VITE_GALPET_HEROINE_PROFILE?.trim() ?? '',
        speakingStyle: env.VITE_GALPET_HEROINE_SPEAKING_STYLE?.trim() ?? '',
      },
      live2d: {
        modelUrl: env.VITE_GALPET_LIVE2D_MODEL_URL?.trim() ?? '',
        cubismCoreUrl: env.VITE_GALPET_LIVE2D_CUBISM_CORE_URL?.trim() ?? '',
      },
    },
    warning: providerResult.warning,
  }
}

type PartialLocalRuntimeConfigInput = {
  ai: {
    provider?: AIProvider
    apiKey: string
    model: string
    baseUrl: string
  }
  tts: RuntimeConfig['tts']
  proactive: RuntimeConfig['proactive']
  persona: HeroinePersona
  live2d: RuntimeConfig['live2d']
}

function loadLocalRuntimeConfig(): { config?: NormalizedLocalRuntimeConfig; warning?: RuntimeConfigWarning } {
  const raw = localStorage.getItem(localRuntimeConfigKey)
  if (!raw) {
    return {}
  }

  try {
    const input = JSON.parse(raw) as LocalRuntimeConfigInput
    const warning = getLocalAIProviderWarning(input)
    const config = normalizeConfig(warning ? omitLocalAISecrets(input) : input)
    return { config, warning }
  } catch {
    return { warning: localConfigInvalidWarning }
  }
}

function getLocalAIProviderWarning(input: LocalRuntimeConfigInput): RuntimeConfigWarning | undefined {
  const provider = input.ai.provider
  if (provider !== undefined && !parseAIProvider(provider)) {
    return localAIProviderInvalidWarning
  }
  return undefined
}

function omitLocalAISecrets(input: LocalRuntimeConfigInput): LocalRuntimeConfigInput {
  return {
    ...input,
    ai: {
      ...input.ai,
      provider: undefined,
      apiKey: '',
      model: '',
      baseUrl: '',
    },
  }
}

function createEmptyLocalRuntimeConfig(): NormalizedLocalRuntimeConfig {
  const defaultPersona = createDefaultHeroinePersona()
  return {
    ai: { provider: 'deepseek', apiKey: '', model: defaultModel, baseUrl: '' },
    tts: { appId: '', token: '', voiceType: '', cluster: defaultTTSCluster, endpoint: '' },
    proactive: { quietHours: { ...defaultQuietHours } },
    persona: defaultPersona,
    live2d: { modelUrl: '', cubismCoreUrl: '' },
  }
}

function createEmptySourceConfig(): NormalizedLocalRuntimeConfig {
  return {
    ai: { provider: 'deepseek', apiKey: '', model: '', baseUrl: '' },
    tts: { appId: '', token: '', voiceType: '', cluster: '', endpoint: '' },
    proactive: { quietHours: { ...defaultQuietHours } },
    persona: { name: '', profile: '', speakingStyle: '' },
    live2d: { modelUrl: '', cubismCoreUrl: '' },
  }
}

function normalizeConfig(input: LocalRuntimeConfigInput): NormalizedLocalRuntimeConfig {
  const provider = normalizeAIProvider(input.ai.provider)
  return {
    ai: {
      provider,
      apiKey: input.ai.apiKey.trim(),
      model: input.ai.model?.trim() || getDefaultAIModel(provider),
      baseUrl: input.ai.baseUrl?.trim() ?? '',
    },
    tts: {
      appId: input.tts.appId.trim(),
      token: input.tts.token.trim(),
      voiceType: input.tts.voiceType.trim(),
      cluster: input.tts.cluster?.trim() || defaultTTSCluster,
      endpoint: input.tts.endpoint?.trim() ?? '',
    },
    proactive: {
      quietHours: {
        enabled: Boolean(input.proactive?.quietHours.enabled),
        startHour: normalizeHour(input.proactive?.quietHours.startHour, defaultQuietHours.startHour),
        endHour: normalizeHour(input.proactive?.quietHours.endHour, defaultQuietHours.endHour),
      },
    },
    persona: normalizePersona(input.persona),
    live2d: {
      modelUrl: input.live2d?.modelUrl?.trim() ?? '',
      cubismCoreUrl: input.live2d?.cubismCoreUrl?.trim() ?? '',
    },
  }
}

function normalizeAIProvider(provider: string | undefined): AIProvider {
  return parseAIProvider(provider) ?? 'deepseek'
}

function parseAIProvider(provider: string | undefined): AIProvider | undefined {
  if (provider === 'deepseek' || provider === 'ark' || provider === 'custom') {
    return provider
  }
  return undefined
}

export function getDefaultAIModel(provider: AIProvider): string {
  return provider === 'deepseek' ? defaultModel : ''
}

function getEnvAIProvider(env: RuntimeEnv): { provider?: AIProvider; warning?: RuntimeConfigWarning } {
  if (env.VITE_AI_PROVIDER) {
    const provider = parseAIProvider(env.VITE_AI_PROVIDER.trim())
    return provider ? { provider } : { warning: envAIProviderInvalidWarning }
  }
  if (hasAnyArkAIEnv(env)) {
    return { provider: 'ark' }
  }
  if (hasAnyDeepSeekAIEnv(env)) {
    return { provider: 'deepseek' }
  }
  if (env.VITE_AI_API_KEY || env.VITE_AI_MODEL || env.VITE_AI_BASE_URL) {
    return { provider: 'custom' }
  }
  return {}
}

function hasAnyArkAIEnv(env: RuntimeEnv): boolean {
  return Boolean(env.VITE_ARK_API_KEY || env.VITE_ARK_MODEL || env.VITE_ARK_BASE_URL)
}

function hasAnyDeepSeekAIEnv(env: RuntimeEnv): boolean {
  return Boolean(env.VITE_DEEPSEEK_API_KEY || env.VITE_DEEPSEEK_MODEL || env.VITE_DEEPSEEK_BASE_URL)
}

function getEnvAIValue(
  env: RuntimeEnv,
  provider: AIProvider | undefined,
  field: 'apiKey' | 'model' | 'baseUrl',
): string {
  const generic = {
    apiKey: env.VITE_AI_API_KEY,
    model: env.VITE_AI_MODEL,
    baseUrl: env.VITE_AI_BASE_URL,
  }[field]?.trim()
  if (generic) {
    return generic
  }

  if (provider === 'ark') {
    return (
      {
        apiKey: env.VITE_ARK_API_KEY,
        model: env.VITE_ARK_MODEL,
        baseUrl: env.VITE_ARK_BASE_URL,
      }[field]?.trim() ?? ''
    )
  }

  if (provider === 'custom') {
    return ''
  }

  return (
    {
      apiKey: env.VITE_DEEPSEEK_API_KEY,
      model: env.VITE_DEEPSEEK_MODEL,
      baseUrl: env.VITE_DEEPSEEK_BASE_URL,
    }[field]?.trim() ?? ''
  )
}

function hasAnyQuietHoursEnv(env: RuntimeEnv): boolean {
  return Boolean(
    env.VITE_GALPET_QUIET_HOURS_ENABLED !== undefined ||
      env.VITE_GALPET_QUIET_HOURS_START !== undefined ||
      env.VITE_GALPET_QUIET_HOURS_END !== undefined,
  )
}

function getConfiguredSource(envValue: string, localValue: string): RuntimeConfigSource {
  if (envValue) {
    return 'env'
  }
  if (localValue) {
    return 'local'
  }
  return 'none'
}

function getAIConfigSource(
  envConfig: PartialLocalRuntimeConfigInput,
  localConfig: NormalizedLocalRuntimeConfig,
  finalConfig: NormalizedLocalRuntimeConfig,
): RuntimeConfigSource {
  if (!isRuntimeAIConfigUsable(finalConfig.ai)) {
    return 'none'
  }

  return combineSources([
    getConfiguredSource(envConfig.ai.provider ?? '', localConfig.ai.provider),
    getConfiguredSource(envConfig.ai.apiKey, localConfig.ai.apiKey),
    getConfiguredSource(envConfig.ai.model, localConfig.ai.model),
    getConfiguredSource(envConfig.ai.baseUrl, localConfig.ai.baseUrl),
  ])
}

function getTTSConfigSource(
  envConfig: PartialLocalRuntimeConfigInput,
  localConfig: NormalizedLocalRuntimeConfig,
  finalConfig: NormalizedLocalRuntimeConfig,
): RuntimeConfigSource {
  if (!finalConfig.tts.appId || !finalConfig.tts.token || !finalConfig.tts.voiceType) {
    return 'none'
  }

  return combineSources([
    getConfiguredSource(envConfig.tts.appId, localConfig.tts.appId),
    getConfiguredSource(envConfig.tts.token, localConfig.tts.token),
    getConfiguredSource(envConfig.tts.voiceType, localConfig.tts.voiceType),
    getConfiguredSource(envConfig.tts.cluster, localConfig.tts.cluster),
    getConfiguredSource(envConfig.tts.endpoint, localConfig.tts.endpoint),
  ])
}

function getPersonaConfigSource(
  envConfig: PartialLocalRuntimeConfigInput,
  localConfig: NormalizedLocalRuntimeConfig,
): RuntimeConfigSource {
  return combineSources([
    getConfiguredSource(envConfig.persona.name, localConfig.persona.name),
    getConfiguredSource(envConfig.persona.profile, localConfig.persona.profile),
    getConfiguredSource(envConfig.persona.speakingStyle, localConfig.persona.speakingStyle),
  ])
}

function combineSources(sources: RuntimeConfigSource[]): RuntimeConfigSource {
  const configuredSources = sources.filter((source) => source !== 'none')
  if (configuredSources.length === 0) {
    return 'none'
  }

  return configuredSources.every((source) => source === configuredSources[0]) ? configuredSources[0] : 'mixed'
}

function parseHour(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback
  }

  return normalizeHour(Number(value), fallback)
}

function normalizeHour(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(0, Math.min(23, Math.trunc(value)))
}

function normalizePersona(input: Partial<HeroinePersona> | undefined): HeroinePersona {
  const fallback = createDefaultHeroinePersona()
  return {
    name: input?.name?.trim() || fallback.name,
    profile: input?.profile?.trim() || fallback.profile,
    speakingStyle: input?.speakingStyle?.trim() || fallback.speakingStyle,
  }
}
