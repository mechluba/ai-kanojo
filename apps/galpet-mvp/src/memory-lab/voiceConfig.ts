import type { RuntimeEnv } from '../runtime/localRuntimeConfig'
import type { MemoryLabTTSConfig } from '../tts-chat-demo/shared'

export const memoryLabVoiceConfigStorageKey = 'galpet.memoryLab.voiceConfig.v1'
const defaultMiniMaxBaseUrl = 'https://api.minimaxi.com'
const defaultMiniMaxTTSModel = 'speech-2.8-hd'

export const emptyMemoryLabVoiceConfig: MemoryLabTTSConfig = {
  minimaxApiKey: '',
  voiceId: 'female-shaonv',
  voiceLabel: 'MiniMax 少女声',
  baseUrl: defaultMiniMaxBaseUrl,
  model: defaultMiniMaxTTSModel,
}

export function loadMemoryLabVoiceConfig(runtimeEnv: RuntimeEnv = {}): MemoryLabTTSConfig {
  const envConfig = buildEnvVoiceConfig(runtimeEnv)
  if (typeof localStorage === 'undefined') {
    return envConfig
  }
  try {
    const raw = localStorage.getItem(memoryLabVoiceConfigStorageKey)
    if (!raw) {
      return envConfig
    }
    return normalizeMemoryLabVoiceConfig(JSON.parse(raw) as Partial<MemoryLabTTSConfig>)
  } catch {
    return envConfig
  }
}

export function saveMemoryLabVoiceConfig(config: MemoryLabTTSConfig): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  localStorage.setItem(memoryLabVoiceConfigStorageKey, JSON.stringify(normalizeMemoryLabVoiceConfig(config)))
}

export function normalizeMemoryLabVoiceConfig(config: Partial<MemoryLabTTSConfig>): MemoryLabTTSConfig {
  return {
    minimaxApiKey: config.minimaxApiKey?.trim() ?? '',
    voiceId: config.voiceId?.trim() || emptyMemoryLabVoiceConfig.voiceId,
    voiceLabel: config.voiceLabel?.trim() || emptyMemoryLabVoiceConfig.voiceLabel,
    baseUrl: (config.baseUrl?.trim() || defaultMiniMaxBaseUrl).replace(/\/+$/, ''),
    model: config.model?.trim() || defaultMiniMaxTTSModel,
  }
}

export function isMemoryLabVoiceConfigReady(config: MemoryLabTTSConfig): boolean {
  return Boolean(config.minimaxApiKey.trim() && config.voiceId.trim())
}

function buildEnvVoiceConfig(runtimeEnv: RuntimeEnv): MemoryLabTTSConfig {
  return normalizeMemoryLabVoiceConfig({
    ...emptyMemoryLabVoiceConfig,
    minimaxApiKey: runtimeEnv.VITE_MEMORY_LAB_MINIMAX_API_KEY ?? runtimeEnv.VITE_MINIMAX_API_KEY ?? '',
    voiceId: runtimeEnv.VITE_MEMORY_LAB_MINIMAX_VOICE_ID ?? runtimeEnv.VITE_MINIMAX_VOICE_ID ?? emptyMemoryLabVoiceConfig.voiceId,
    voiceLabel: runtimeEnv.VITE_MEMORY_LAB_MINIMAX_VOICE_LABEL ?? emptyMemoryLabVoiceConfig.voiceLabel,
    baseUrl: runtimeEnv.VITE_MEMORY_LAB_MINIMAX_BASE_URL ?? runtimeEnv.VITE_MINIMAX_BASE_URL ?? emptyMemoryLabVoiceConfig.baseUrl,
    model: runtimeEnv.VITE_MEMORY_LAB_MINIMAX_TTS_MODEL ?? runtimeEnv.VITE_MEMORY_LAB_MINIMAX_MODEL ?? runtimeEnv.VITE_MINIMAX_TTS_MODEL ?? emptyMemoryLabVoiceConfig.model,
  })
}
