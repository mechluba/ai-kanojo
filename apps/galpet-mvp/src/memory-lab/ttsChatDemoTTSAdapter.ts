import type { SynthesizeSpeechInput, TTSAdapter, TTSResult } from '../presentation/TTSAdapter'
import {
  memoryLabTTSApiPrefix,
  ttsChatDemoApiPrefix,
  ttsChatDemoUpstreamApiPrefix,
  type MemoryLabTTSConfig,
  type MemoryLabTTSRequest,
  type TTSChatDemoConfig,
  type TTSChatDemoResponse,
  type TTSChatDemoRequest,
  type TTSStyleId,
} from '../tts-chat-demo/shared'

type TTSChatDemoTTSAdapterOptions = {
  apiPrefix: string
  config: TTSChatDemoConfig
  voiceConfig?: MemoryLabTTSConfig
  fetcher?: typeof fetch
}

type TTSChatDemoProbe = {
  apiPrefix: string
  usable: boolean
  detail: string
}

export async function createTTSChatDemoTTSAdapter(options: {
  fetcher?: typeof fetch
  memoryLabVoiceConfig?: MemoryLabTTSConfig
  requireMemoryLabVoiceConfig?: boolean
} = {}): Promise<TTSAdapter | undefined> {
  const fetcher = options.fetcher ?? getDefaultFetcher()
  const memoryLabVoiceConfig = normalizeMemoryLabVoiceConfig(options.memoryLabVoiceConfig)
  if (isMemoryLabVoiceConfigUsable(memoryLabVoiceConfig)) {
    return new TTSChatDemoTTSAdapter({
      apiPrefix: memoryLabTTSApiPrefix,
      config: buildMemoryLabTTSConfig(memoryLabVoiceConfig),
      voiceConfig: memoryLabVoiceConfig,
      fetcher,
    })
  }
  if (options.requireMemoryLabVoiceConfig) {
    return new MissingMemoryLabVoiceConfigTTSAdapter(describeMissingMemoryLabVoiceConfig(memoryLabVoiceConfig))
  }

  const probes: TTSChatDemoProbe[] = []
  for (const apiPrefix of [ttsChatDemoApiPrefix, ttsChatDemoUpstreamApiPrefix]) {
    const probe = await loadTTSChatDemoConfigForAdapter(fetcher, apiPrefix)
    probes.push(probe)
    if (probe.config && isTTSChatDemoConfigUsable(probe.config)) {
      return new TTSChatDemoTTSAdapter({ apiPrefix, config: probe.config, fetcher })
    }
  }
  return new MissingTTSChatDemoTTSAdapter(probes)
}

export class TTSChatDemoTTSAdapter implements TTSAdapter {
  private readonly apiPrefix: string
  private readonly config: TTSChatDemoConfig
  private readonly voiceConfig?: MemoryLabTTSConfig
  private readonly fetcher: typeof fetch

  constructor(options: TTSChatDemoTTSAdapterOptions) {
    this.apiPrefix = options.apiPrefix
    this.config = options.config
    this.voiceConfig = options.voiceConfig
    this.fetcher = options.fetcher ?? getDefaultFetcher()
  }

  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    const styleId = toDemoStyleId(input.voiceStyle, this.config.defaults.styleId)
    let response: TTSChatDemoResponse
    try {
      response = await this.requestDemoReply({
        messages: [{ role: 'assistant', content: input.text }],
        voiceId: this.config.defaults.voiceId,
        styleId,
      })
    } catch (error) {
      return {
        provider: 'minimax-demo',
        status: 'failed',
        error: error instanceof Error ? error.message : 'TTS Chat Demo request failed',
      }
    }
    const audioBytes = decodeBase64(response.audio.base64)
    if (!audioBytes) {
      return {
        provider: 'minimax-demo',
        status: 'failed',
        error: 'TTS Chat Demo response audio was not valid base64',
      }
    }

    return {
      provider: 'minimax-demo',
      status: 'ready',
      requestId: `${response.voice.id}/${response.style.id}`,
      audioBytes,
      mimeType: response.audio.mimeType,
      durationMs: response.audio.durationMs,
    }
  }

  private async requestDemoReply(input: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
    voiceId: string
    styleId: TTSStyleId
  }): Promise<TTSChatDemoResponse> {
    const body: TTSChatDemoRequest | MemoryLabTTSRequest = this.voiceConfig
      ? { ...input, voiceConfig: this.voiceConfig }
      : input
    const response = await this.fetcher(`${this.apiPrefix}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      throw new Error(`TTS Chat Demo request failed with status ${response.status}: ${await readDemoError(response)}`)
    }
    return await response.json() as TTSChatDemoResponse
  }
}

function getDefaultFetcher(): typeof fetch {
  return globalThis.fetch.bind(globalThis) as typeof fetch
}

function buildMemoryLabTTSConfig(config: MemoryLabTTSConfig): TTSChatDemoConfig {
  return {
    voices: [
      {
        id: config.voiceId,
        label: config.voiceLabel?.trim() || 'Memory Lab MiniMax voice',
        description: 'Memory Lab local voice settings',
      },
    ],
    styles: [],
    defaults: {
      voiceId: config.voiceId,
      styleId: 'soft',
    },
    configured: {
      deepseek: true,
      minimax: true,
    },
    model: {
      deepseek: 'main-app',
      minimax: config.model?.trim() || 'speech-2.8-hd',
    },
  }
}

function normalizeMemoryLabVoiceConfig(config: MemoryLabTTSConfig | undefined): MemoryLabTTSConfig | undefined {
  if (!config) {
    return undefined
  }
  return {
    minimaxApiKey: config.minimaxApiKey.trim(),
    voiceId: config.voiceId.trim(),
    voiceLabel: config.voiceLabel?.trim(),
    baseUrl: config.baseUrl?.trim() || 'https://api.minimaxi.com',
    model: config.model?.trim() || 'speech-2.8-hd',
  }
}

function isMemoryLabVoiceConfigUsable(config: MemoryLabTTSConfig | undefined): config is MemoryLabTTSConfig {
  return Boolean(config?.minimaxApiKey && config.voiceId)
}

class MissingMemoryLabVoiceConfigTTSAdapter implements TTSAdapter {
  private readonly missingFields: string[]

  constructor(missingFields: string[]) {
    this.missingFields = missingFields
  }

  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    void input
    return {
      provider: 'minimax-demo',
      status: 'skipped',
      error: `Memory Lab MiniMax TTS config missing: ${this.missingFields.join(', ')}`,
    }
  }
}

function describeMissingMemoryLabVoiceConfig(config: MemoryLabTTSConfig | undefined): string[] {
  const missingFields: string[] = []
  if (!config?.minimaxApiKey) {
    missingFields.push('API Key')
  }
  if (!config?.voiceId) {
    missingFields.push('Voice ID')
  }
  return missingFields.length > 0 ? missingFields : ['unknown required field']
}

class MissingTTSChatDemoTTSAdapter implements TTSAdapter {
  private readonly probes: TTSChatDemoProbe[]

  constructor(probes: TTSChatDemoProbe[]) {
    this.probes = probes
  }

  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    void input
    return {
      provider: 'minimax-demo',
      status: 'skipped',
      error: `MiniMax demo unavailable: ${this.probes.map((probe) => `${probe.apiPrefix} ${probe.detail}`).join('；')}`,
    }
  }
}

async function loadTTSChatDemoConfigForAdapter(
  fetcher: typeof fetch,
  apiPrefix: string,
): Promise<TTSChatDemoProbe & { config?: TTSChatDemoConfig }> {
  try {
    const response = await fetcher(`${apiPrefix}/config`)
    if (!response.ok) {
      return {
        apiPrefix,
        usable: false,
        detail: `config request failed with status ${response.status}: ${await readDemoError(response)}`,
      }
    }
    const config = await response.json() as TTSChatDemoConfig
    return {
      apiPrefix,
      usable: isTTSChatDemoConfigUsable(config),
      detail: describeTTSChatDemoConfig(config),
      config,
    }
  } catch (error) {
    return {
      apiPrefix,
      usable: false,
      detail: `config fetch failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    }
  }
}

function describeTTSChatDemoConfig(config: TTSChatDemoConfig): string {
  return [
    `deepseek=${Boolean(config.configured?.deepseek)}`,
    `minimax=${Boolean(config.configured?.minimax)}`,
    `voiceCount=${Array.isArray(config.voices) ? config.voices.length : 0}`,
    `defaultVoice=${Boolean(config.defaults?.voiceId)}`,
  ].join(', ')
}

function isTTSChatDemoConfigUsable(config: TTSChatDemoConfig | undefined): config is TTSChatDemoConfig {
  return Boolean(
    config?.configured?.deepseek
    && config.configured?.minimax
    && config.defaults?.voiceId
    && Array.isArray(config.voices)
    && config.voices.some((voice) => voice.id === config.defaults.voiceId)
    && Array.isArray(config.styles)
    && config.styles.length > 0,
  )
}

function toDemoStyleId(voiceStyle: string, fallback: TTSStyleId): TTSStyleId {
  const normalized = voiceStyle.toLowerCase()
  if (normalized.includes('shy')) {
    return 'shy'
  }
  if (normalized.includes('bright') || normalized.includes('playful') || normalized.includes('teasing')) {
    return 'teasing'
  }
  if (normalized.includes('surpris')) {
    return 'surprised'
  }
  if (normalized.includes('annoy') || normalized.includes('upset')) {
    return 'annoyed'
  }
  if (normalized.includes('tired')) {
    return 'tired'
  }
  if (normalized.includes('bedside')) {
    return 'bedside'
  }
  if (normalized.includes('soft') || normalized.includes('concern')) {
    return 'soft'
  }
  return fallback
}

function decodeBase64(value: string): Uint8Array | undefined {
  if (!value.trim()) {
    return undefined
  }
  try {
    const binary = atob(value)
    return Uint8Array.from(binary, (char) => char.charCodeAt(0))
  } catch {
    return undefined
  }
}

async function readDemoError(response: Response): Promise<string> {
  try {
    const body = await response.json() as unknown
    if (body && typeof body === 'object') {
      const message = (body as { error?: { message?: unknown } }).error?.message
      if (typeof message === 'string' && message.trim()) {
        return message
      }
    }
  } catch {
    // Fall back to status text below.
  }
  return response.statusText || 'unknown error'
}
