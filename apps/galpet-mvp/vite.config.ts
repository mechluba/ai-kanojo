import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { loadEnv, type Plugin } from 'vite'
import { readFile } from 'node:fs/promises'

import { localAIProxyPathPrefix } from './src/runtime/localAIProxy'
import {
  memoryLabExternalApiPrefix,
} from './src/memory-lab/externalSignals'
import {
  memoryLabImageApiPrefix,
  type MemoryLabImageConfig,
} from './src/memory-lab/imageGenerationAdapter'
import {
  buildTTSRewriteSystemPrompt,
  getTTSStyle,
  memoryLabTTSApiPrefix,
  normalizeSpokenText,
  ttsChatDemoApiPrefix,
  ttsChatDemoUpstreamApiPrefix,
  ttsChatDemoStyles,
  type ChatMessage,
  type MemoryLabVoiceListRequest,
  type MemoryLabVoiceListResponse,
  type TTSChatDemoRequest,
  type MemoryLabTTSConfig,
  type MemoryLabTTSRequest,
  type TTSStyle,
  type VoiceOption,
} from './src/tts-chat-demo/shared'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('.', import.meta.url))
  const env = { ...process.env, ...loadEnv(mode, root, '') }

  return {
    plugins: [ttsChatDemoPlugin(env), localAIProxyPlugin(), react()],
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          debug: fileURLToPath(new URL('./debug.html', import.meta.url)),
          memoryLab: fileURLToPath(new URL('./memory-lab.html', import.meta.url)),
          companionLab: fileURLToPath(new URL('./companion-lab.html', import.meta.url)),
          product: fileURLToPath(new URL('./product.html', import.meta.url)),
          ttsChatDemo: fileURLToPath(new URL('./tts-chat-demo.html', import.meta.url)),
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.ts',
    },
  }
})

type TTSChatDemoEnv = Record<string, string | undefined>

type DeepSeekChatResponse = {
  choices?: Array<{
    message?: {
      content?: string
    }
  }>
}

type TTSChatAIOutput = {
  assistantText: string
  spokenText: string
}

type MiniMaxTTSResponse = {
  data?: {
    audio?: string
  }
  extra_info?: {
    audio_length?: number
  }
  base_resp?: {
    status_code?: number
    status_msg?: string
  }
}

type MiniMaxVoiceListResponse = {
  system_voice?: MiniMaxVoiceListItem[]
  voice_cloning?: MiniMaxVoiceListItem[]
  voice_generation?: MiniMaxVoiceListItem[]
  music_generation?: MiniMaxVoiceListItem[]
  base_resp?: {
    status_code?: number
    status_msg?: string
  }
}

type MiniMaxVoiceListItem = {
  voice_id?: string
  voice_name?: string
  description?: string[] | string
  created_time?: string
}

type MemoryLabImageRequest = {
  imageConfig?: MemoryLabImageConfig
  messageId?: string
  scene?: string
  prompt?: string
}

type ArkImageGenerationResponse = {
  id?: string
  created?: number
  data?: Array<{
    url?: string
    b64_json?: string
  }>
  error?: {
    code?: string
    message?: string
  }
}

function ttsChatDemoPlugin(env: TTSChatDemoEnv): Plugin {
  return {
    name: 'galpet-tts-chat-demo-api',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        void handleTTSChatDemoRequest(request, response, next, env)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        void handleTTSChatDemoRequest(request, response, next, env)
      })
    },
  }
}

async function handleTTSChatDemoRequest(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
  env: TTSChatDemoEnv,
): Promise<void> {
  if (request.url?.startsWith(memoryLabExternalApiPrefix)) {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (request.method === 'GET' && url.pathname === `${memoryLabExternalApiPrefix}/rss`) {
        await proxyMemoryLabRss(url, response)
        return
      }
      sendJson(response, 404, { error: { message: 'Unknown Memory Lab external endpoint' } })
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown Memory Lab external error'
      sendJson(response, 502, { error: { message: detail } })
    }
    return
  }

  if (request.url?.startsWith(memoryLabImageApiPrefix)) {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (request.method === 'POST' && url.pathname === `${memoryLabImageApiPrefix}/generate`) {
        sendJson(response, 200, await createMemoryLabImageGeneration(request))
        return
      }
      sendJson(response, 404, { error: { message: 'Unknown Memory Lab image endpoint' } })
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown Memory Lab image error'
      sendJson(response, 500, { error: { message: detail } })
    }
    return
  }

  if (request.url?.startsWith(memoryLabTTSApiPrefix)) {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (request.method === 'POST' && url.pathname === `${memoryLabTTSApiPrefix}/reply`) {
        sendJson(response, 200, await createMemoryLabTTSReply(request, env))
        return
      }
      if (request.method === 'POST' && url.pathname === `${memoryLabTTSApiPrefix}/voices`) {
        sendJson(response, 200, await listMemoryLabTTSVoices(request))
        return
      }
      sendJson(response, 404, { error: { message: 'Unknown Memory Lab TTS endpoint' } })
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown Memory Lab TTS error'
      sendJson(response, 500, { error: { message: detail } })
    }
    return
  }

  if (request.url?.startsWith(ttsChatDemoUpstreamApiPrefix)) {
    try {
      await forwardTTSChatDemoUpstreamRequest(request, response, env)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown upstream TTS chat demo error'
      sendJson(response, 502, { error: { message: `Upstream TTS chat demo request failed: ${detail}` } })
    }
    return
  }

  if (!request.url?.startsWith(ttsChatDemoApiPrefix)) {
    next()
    return
  }

  try {
    const url = new URL(request.url, 'http://localhost')
    if (request.method === 'GET' && url.pathname === `${ttsChatDemoApiPrefix}/config`) {
      sendJson(response, 200, buildTTSChatDemoConfig(env))
      return
    }
    if (request.method === 'POST' && url.pathname === `${ttsChatDemoApiPrefix}/reply`) {
      sendJson(response, 200, await createTTSChatDemoReply(request, env))
      return
    }
    sendJson(response, 404, { error: { message: 'Unknown TTS chat demo endpoint' } })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown TTS chat demo error'
    sendJson(response, 500, { error: { message: detail } })
  }
}

async function proxyMemoryLabRss(url: URL, response: ServerResponse): Promise<void> {
  const target = url.searchParams.get('url')
  if (!target || !/^https?:\/\//i.test(target)) {
    sendJson(response, 400, { error: { message: 'Invalid RSS URL' } })
    return
  }
  const upstream = await fetch(target, {
    headers: {
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
      'User-Agent': 'AiNakojo-MemoryLab/1.0',
    },
  })
  response.statusCode = upstream.status
  response.statusMessage = upstream.statusText
  response.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/xml; charset=utf-8')
  response.end(Buffer.from(await upstream.arrayBuffer()))
}

async function forwardTTSChatDemoUpstreamRequest(
  request: IncomingMessage,
  response: ServerResponse,
  env: TTSChatDemoEnv,
): Promise<void> {
  const targetUrl = resolveTTSChatDemoUpstreamTarget(request.url ?? '', env)
  if (!targetUrl) {
    sendJson(response, 400, { error: { message: 'Invalid upstream TTS chat demo target' } })
    return
  }

  const requestBody = await readRequestBody(request)
  const upstreamResponse = await fetch(targetUrl, {
    method: request.method,
    headers: makeForwardHeaders(request),
    body: requestBody.length > 0 && request.method !== 'GET' && request.method !== 'HEAD'
      ? requestBody
      : undefined,
  })

  response.statusCode = upstreamResponse.status
  response.statusMessage = upstreamResponse.statusText
  upstreamResponse.headers.forEach((value, name) => {
    if (!shouldDropResponseHeader(name)) {
      response.setHeader(name, value)
    }
  })
  response.end(Buffer.from(await upstreamResponse.arrayBuffer()))
}

function resolveTTSChatDemoUpstreamTarget(requestUrl: string, env: TTSChatDemoEnv): string | undefined {
  const url = new URL(requestUrl, 'http://localhost')
  const upstreamBaseUrl = getTTSChatDemoUpstreamBaseUrl(env)
  const downstreamPath = url.pathname.slice(ttsChatDemoUpstreamApiPrefix.length)
  if (!downstreamPath.startsWith('/')) {
    return undefined
  }
  try {
    return new URL(`${ttsChatDemoApiPrefix}${downstreamPath}${url.search}`, upstreamBaseUrl).toString()
  } catch {
    return undefined
  }
}

function buildTTSChatDemoConfig(env: TTSChatDemoEnv) {
  const voices = getVoiceOptions(env)
  const defaultVoiceId = clean(env.MINIMAX_DEFAULT_VOICE_ID) || voices[0]?.id || ''
  return {
    voices,
    styles: ttsChatDemoStyles,
    defaults: {
      voiceId: defaultVoiceId,
      styleId: 'tired',
    },
    configured: {
      deepseek: Boolean(getDeepSeekApiKey(env)),
      minimax: Boolean(getMiniMaxApiKey(env)),
    },
    model: {
      deepseek: getDeepSeekModel(env),
      minimax: getMiniMaxModel(env),
    },
  }
}

async function createTTSChatDemoReply(request: IncomingMessage, env: TTSChatDemoEnv) {
  const startedAt = Date.now()
  const payload = await readJsonBody<TTSChatDemoRequest>(request)
  return createTTSChatDemoReplyFromPayload(payload, env, startedAt)
}

async function createMemoryLabTTSReply(request: IncomingMessage, env: TTSChatDemoEnv) {
  const startedAt = Date.now()
  const payload = await readJsonBody<MemoryLabTTSRequest>(request)
  const voiceConfig = normalizeMemoryLabTTSConfig(payload.voiceConfig)
  if (!voiceConfig.minimaxApiKey) {
    throw new Error('MiniMax API key is not configured in Memory Lab voice settings')
  }
  if (!voiceConfig.voiceId) {
    throw new Error('MiniMax voiceId is not configured in Memory Lab voice settings')
  }
  const style = getTTSStyle(payload.styleId)
  const messages = normalizeChatMessages(payload.messages)
  const spokenText = normalizeSpokenText(messages.at(-1)?.content ?? '')
  if (!spokenText) {
    throw new Error('Memory Lab TTS text is empty')
  }

  const ttsStartedAt = Date.now()
  const audio = await requestMiniMaxSpeech(buildMemoryLabTTSEnv(env, voiceConfig), voiceConfig.voiceId, style, spokenText)
  const ttsMs = Date.now() - ttsStartedAt

  return {
    assistantText: spokenText,
    spokenText,
    style,
    voice: {
      id: voiceConfig.voiceId,
      label: voiceConfig.voiceLabel || voiceConfig.voiceId,
      description: 'Configured in Memory Lab voice settings',
    },
    audio,
    timings: {
      aiMs: 0,
      ttsMs,
      totalMs: Date.now() - startedAt,
    },
  }
}

async function listMemoryLabTTSVoices(request: IncomingMessage): Promise<MemoryLabVoiceListResponse> {
  const payload = await readJsonBody<MemoryLabVoiceListRequest>(request)
  const apiKey = clean(payload.voiceConfig?.minimaxApiKey)
  if (!apiKey) {
    throw new Error('MiniMax API key is not configured in Memory Lab voice settings')
  }
  const baseUrl = (clean(payload.voiceConfig?.baseUrl) || 'https://api.minimaxi.com').replace(/\/+$/, '')
  const response = await fetch(`${baseUrl}/v1/get_voice`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ voice_type: payload.voiceType ?? 'all' }),
  })
  if (!response.ok) {
    throw new Error(`MiniMax voice list request failed with status ${response.status}: ${await readShortError(response)}`)
  }
  const body = await response.json() as MiniMaxVoiceListResponse
  if (body.base_resp?.status_code !== 0) {
    throw new Error(body.base_resp?.status_msg || 'MiniMax voice list request failed')
  }
  const systemVoice = normalizeMiniMaxVoiceList(body.system_voice, 'system_voice')
  const voiceCloning = normalizeMiniMaxVoiceList(body.voice_cloning, 'voice_cloning')
  const voiceGeneration = normalizeMiniMaxVoiceList(body.voice_generation, 'voice_generation')
  const musicGeneration = normalizeMiniMaxVoiceList(body.music_generation, 'music_generation')
  return {
    voices: [...voiceCloning, ...voiceGeneration, ...musicGeneration, ...systemVoice],
    counts: {
      systemVoice: systemVoice.length,
      voiceCloning: voiceCloning.length,
      voiceGeneration: voiceGeneration.length,
      musicGeneration: musicGeneration.length,
    },
  }
}

async function createMemoryLabImageGeneration(request: IncomingMessage) {
  const startedAt = Date.now()
  const payload = await readJsonBody<MemoryLabImageRequest>(request)
  const config = normalizeMemoryLabImageConfig(payload.imageConfig)
  if (!config.apiKey) {
    throw new Error('Ark image API key is not configured in Memory Lab image settings')
  }
  if (!payload.prompt?.trim()) {
    throw new Error('Memory Lab image prompt is empty')
  }
  const referenceImage = await resolveMemoryLabReferenceImage(config.referenceImageUrl)
  const requestBody: Record<string, unknown> = {
    model: config.model,
    prompt: payload.prompt.trim(),
    sequential_image_generation: config.sequentialImageGeneration,
    response_format: config.responseFormat,
    size: config.size,
    stream: false,
    watermark: config.watermark,
  }
  if (referenceImage) {
    requestBody.image = referenceImage
  }

  const response = await fetch(config.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  })
  if (!response.ok) {
    throw new Error(`Ark image request failed with status ${response.status}: ${await readShortError(response)}`)
  }
  const body = await response.json() as ArkImageGenerationResponse
  if (body.error?.message) {
    throw new Error(body.error.message)
  }
  const firstImage = body.data?.[0]
  if (!firstImage?.url && !firstImage?.b64_json) {
    throw new Error('Ark image response did not include an image URL or b64_json')
  }
  return {
    provider: 'volcengine-ark',
    status: 'ready',
    requestId: body.id || response.headers.get('x-request-id') || response.headers.get('x-tt-logid') || undefined,
    imageUrl: firstImage.url,
    b64Json: firstImage.b64_json,
    prompt: payload.prompt.trim(),
    durationMs: Date.now() - startedAt,
  }
}

function normalizeMemoryLabImageConfig(config: MemoryLabImageConfig | undefined): Required<MemoryLabImageConfig> {
  return {
    apiKey: clean(config?.apiKey),
    endpoint: (clean(config?.endpoint) || 'https://ark.cn-beijing.volces.com/api/v3/images/generations').replace(/\/+$/, ''),
    model: clean(config?.model) || 'doubao-seedream-5-0-260128',
    referenceImageUrl: clean(config?.referenceImageUrl) || '/memory-lab/nakojo-persona.png',
    responseFormat: config?.responseFormat === 'b64_json' ? 'b64_json' : 'url',
    size: clean(config?.size) || '2K',
    watermark: config?.watermark ?? true,
    sequentialImageGeneration: config?.sequentialImageGeneration === 'auto' ? 'auto' : 'disabled',
    textPrompt: clean(config?.textPrompt),
    imagePrompt: clean(config?.imagePrompt),
  }
}

async function resolveMemoryLabReferenceImage(referenceImageUrl: string): Promise<string | undefined> {
  const value = clean(referenceImageUrl)
  if (!value) {
    return undefined
  }
  if (/^https?:\/\//i.test(value) || /^data:image\//i.test(value)) {
    return value
  }
  if (!value.startsWith('/')) {
    return value
  }
  const filePath = fileURLToPath(new URL(`./public${value}`, import.meta.url))
  const bytes = await readFile(filePath)
  const mimeType = value.toLowerCase().endsWith('.jpg') || value.toLowerCase().endsWith('.jpeg')
    ? 'image/jpeg'
    : 'image/png'
  return `data:${mimeType};base64,${bytes.toString('base64')}`
}

async function createTTSChatDemoReplyFromPayload(
  payload: TTSChatDemoRequest,
  env: TTSChatDemoEnv,
  startedAt: number,
) {
  const voices = getVoiceOptions(env)
  const voice = voices.find((item) => item.id === payload.voiceId)
  if (!voice) {
    throw new Error('MiniMax voice is not configured for this demo')
  }
  const style = getTTSStyle(payload.styleId)
  const messages = normalizeChatMessages(payload.messages)
  if (messages.length === 0) {
    throw new Error('Message history is empty')
  }

  const aiStartedAt = Date.now()
  const aiOutput = await requestDeepSeekTTSRewrite(env, style, messages)
  const aiMs = Date.now() - aiStartedAt
  const spokenText = normalizeSpokenText(aiOutput.spokenText || aiOutput.assistantText)

  const ttsStartedAt = Date.now()
  const audio = await requestMiniMaxSpeech(env, voice.id, style, spokenText)
  const ttsMs = Date.now() - ttsStartedAt

  return {
    assistantText: aiOutput.assistantText,
    spokenText,
    style,
    voice,
    audio,
    timings: {
      aiMs,
      ttsMs,
      totalMs: Date.now() - startedAt,
    },
  }
}

function buildMemoryLabTTSEnv(env: TTSChatDemoEnv, config: Required<MemoryLabTTSConfig>): TTSChatDemoEnv {
  return {
    ...env,
    MINIMAX_API_KEY: config.minimaxApiKey,
    MINIMAX_API_BASE: config.baseUrl,
    MINIMAX_TTS_MODEL: config.model,
    MINIMAX_DEFAULT_VOICE_ID: config.voiceId,
    MINIMAX_VOICES: JSON.stringify([
      {
        id: config.voiceId,
        label: config.voiceLabel || 'Memory Lab MiniMax voice',
        description: 'Configured in Memory Lab voice settings',
      },
    ]),
  }
}

function normalizeMemoryLabTTSConfig(config: MemoryLabTTSConfig | undefined): Required<MemoryLabTTSConfig> {
  return {
    minimaxApiKey: clean(config?.minimaxApiKey),
    voiceId: clean(config?.voiceId),
    voiceLabel: clean(config?.voiceLabel),
    baseUrl: (clean(config?.baseUrl) || 'https://api.minimaxi.com').replace(/\/+$/, ''),
    model: clean(config?.model) || 'speech-2.8-hd',
  }
}

function normalizeMiniMaxVoiceList(
  items: MiniMaxVoiceListItem[] | undefined,
  category: MemoryLabVoiceListResponse['voices'][number]['category'],
): MemoryLabVoiceListResponse['voices'] {
  const voices: MemoryLabVoiceListResponse['voices'] = []
  for (const item of Array.isArray(items) ? items : []) {
    const id = clean(item.voice_id)
    if (!id) {
      continue
    }
    const description = Array.isArray(item.description)
      ? item.description.filter((entry) => typeof entry === 'string' && entry.trim()).join(' ')
      : clean(item.description)
    voices.push({
        id,
        label: clean(item.voice_name) || id,
        description: description || undefined,
        category,
        createdTime: clean(item.created_time) || undefined,
    })
  }
  return voices
}

async function requestDeepSeekTTSRewrite(
  env: TTSChatDemoEnv,
  style: TTSStyle,
  messages: ChatMessage[],
): Promise<TTSChatAIOutput> {
  const apiKey = getDeepSeekApiKey(env)
  if (!apiKey) {
    throw new Error('DeepSeek API key is not configured')
  }
  const response = await fetch(`${getDeepSeekBaseUrl(env)}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: getDeepSeekModel(env),
      stream: false,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildTTSRewriteSystemPrompt(style) },
        ...messages.slice(-12),
      ],
    }),
  })
  if (!response.ok) {
    throw new Error(`DeepSeek request failed with status ${response.status}: ${await readShortError(response)}`)
  }

  const body = await response.json() as DeepSeekChatResponse
  const content = body.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('DeepSeek response did not include message content')
  }
  return normalizeAIOutput(parseJsonContent(content))
}

async function requestMiniMaxSpeech(
  env: TTSChatDemoEnv,
  voiceId: string,
  style: TTSStyle,
  text: string,
) {
  const apiKey = getMiniMaxApiKey(env)
  if (!apiKey) {
    throw new Error('MiniMax API key is not configured')
  }
  const response = await fetch(`${getMiniMaxBaseUrl(env)}/v1/t2a_v2`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: getMiniMaxModel(env),
      text,
      stream: false,
      voice_setting: {
        voice_id: voiceId,
        speed: style.speed,
        vol: 1,
        pitch: 0,
        emotion: style.minimaxEmotion,
      },
      audio_setting: {
        sample_rate: 32000,
        bitrate: 128000,
        format: 'mp3',
        channel: 1,
      },
    }),
  })
  if (!response.ok) {
    throw new Error(`MiniMax TTS request failed with status ${response.status}: ${await readShortError(response)}`)
  }

  const body = await response.json() as MiniMaxTTSResponse
  if (body.base_resp?.status_code !== 0 || !body.data?.audio) {
    throw new Error(body.base_resp?.status_msg || 'MiniMax TTS response did not include audio')
  }
  return {
    mimeType: 'audio/mpeg',
    base64: Buffer.from(body.data.audio, 'hex').toString('base64'),
    durationMs: body.extra_info?.audio_length,
  }
}

function getVoiceOptions(env: TTSChatDemoEnv): VoiceOption[] {
  const rawVoices = clean(env.MINIMAX_VOICES)
  if (rawVoices) {
    try {
      const parsed = JSON.parse(rawVoices) as unknown
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeVoiceOption).filter((voice): voice is VoiceOption => Boolean(voice))
      }
    } catch {
      return []
    }
  }

  const defaultVoiceId = clean(env.MINIMAX_DEFAULT_VOICE_ID)
  return defaultVoiceId
    ? [{ id: defaultVoiceId, label: 'MiniMax default voice', description: 'Configured by MINIMAX_DEFAULT_VOICE_ID' }]
    : []
}

function normalizeVoiceOption(value: unknown): VoiceOption | undefined {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const record = value as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  if (!id) {
    return undefined
  }
  return {
    id,
    label: typeof record.label === 'string' && record.label.trim() ? record.label.trim() : id,
    description: typeof record.description === 'string' && record.description.trim()
      ? record.description.trim()
      : undefined,
  }
}

function normalizeChatMessages(messages: ChatMessage[] | undefined): ChatMessage[] {
  return (Array.isArray(messages) ? messages : [])
    .map((message) => ({
      role: message.role === 'assistant' ? 'assistant' as const : 'user' as const,
      content: clean(message.content).slice(0, 1200),
    }))
    .filter((message) => message.content.length > 0)
}

function normalizeAIOutput(value: unknown): TTSChatAIOutput {
  if (!value || typeof value !== 'object') {
    throw new Error('DeepSeek JSON was not an object')
  }
  const record = value as Record<string, unknown>
  const assistantText = clean(record.assistantText)
  const spokenText = clean(record.spokenText)
  if (!assistantText && !spokenText) {
    throw new Error('DeepSeek JSON did not include assistantText or spokenText')
  }
  return {
    assistantText: assistantText || spokenText,
    spokenText: spokenText || assistantText,
  }
}

function parseJsonContent(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(content.slice(start, end + 1))
    }
    throw new Error('DeepSeek response was not valid JSON')
  }
}

function getDeepSeekApiKey(env: TTSChatDemoEnv): string {
  return clean(env.DEEPSEEK_API_KEY) || clean(env.VITE_DEEPSEEK_API_KEY) || clean(env.AI_API_KEY) || clean(env.VITE_AI_API_KEY)
}

function getDeepSeekModel(env: TTSChatDemoEnv): string {
  return clean(env.DEEPSEEK_MODEL) || clean(env.VITE_DEEPSEEK_MODEL) || clean(env.AI_MODEL) || clean(env.VITE_AI_MODEL) || 'deepseek-v4-flash'
}

function getDeepSeekBaseUrl(env: TTSChatDemoEnv): string {
  return (clean(env.DEEPSEEK_BASE_URL) || clean(env.VITE_DEEPSEEK_BASE_URL) || clean(env.AI_BASE_URL) || clean(env.VITE_AI_BASE_URL) || 'https://api.deepseek.com').replace(/\/+$/, '')
}

function getMiniMaxApiKey(env: TTSChatDemoEnv): string {
  return clean(env.MINIMAX_API_KEY) || clean(env.VITE_MINIMAX_API_KEY)
}

function getMiniMaxBaseUrl(env: TTSChatDemoEnv): string {
  return (clean(env.MINIMAX_API_BASE) || clean(env.VITE_MINIMAX_API_BASE) || 'https://api.minimaxi.com').replace(/\/+$/, '')
}

function getMiniMaxModel(env: TTSChatDemoEnv): string {
  return clean(env.MINIMAX_TTS_MODEL) || clean(env.VITE_MINIMAX_TTS_MODEL) || 'speech-2.8-hd'
}

function getTTSChatDemoUpstreamBaseUrl(env: TTSChatDemoEnv): string {
  return (
    clean(env.TTS_CHAT_DEMO_UPSTREAM_URL) ||
    clean(env.VITE_TTS_CHAT_DEMO_UPSTREAM_URL) ||
    'http://127.0.0.1:5175'
  ).replace(/\/+$/, '')
}

async function readJsonBody<T>(request: IncomingMessage): Promise<T> {
  const buffer = await readRequestBody(request)
  if (buffer.length === 0) {
    throw new Error('Request body is empty')
  }
  return JSON.parse(buffer.toString('utf-8')) as T
}

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.end(JSON.stringify(body))
}

async function readShortError(response: Response): Promise<string> {
  const text = await response.text()
  return text.trim().slice(0, 800) || response.statusText
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function localAIProxyPlugin(): Plugin {
  return {
    name: 'galpet-local-ai-proxy',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        void handleLocalAIProxyRequest(request, response, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        void handleLocalAIProxyRequest(request, response, next)
      })
    },
  }
}

async function handleLocalAIProxyRequest(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): Promise<void> {
  if (!request.url?.startsWith(localAIProxyPathPrefix)) {
    next()
    return
  }

  try {
    await forwardLocalAIProxyRequest(request, response)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown proxy error'
    response.statusCode = 502
    response.setHeader('content-type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ error: { message: `Local AI proxy request failed: ${detail}` } }))
  }
}

async function forwardLocalAIProxyRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const targetUrl = resolveLocalAIProxyTarget(request.url ?? '')
  if (!targetUrl) {
    response.statusCode = 400
    response.setHeader('content-type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ error: { message: 'Invalid local AI proxy target' } }))
    return
  }

  const requestBody = await readRequestBody(request)
  const upstreamResponse = await fetch(targetUrl, {
    method: request.method,
    headers: makeForwardHeaders(request),
    body: requestBody.length > 0 && request.method !== 'GET' && request.method !== 'HEAD'
      ? requestBody
      : undefined,
  })

  response.statusCode = upstreamResponse.status
  response.statusMessage = upstreamResponse.statusText
  upstreamResponse.headers.forEach((value, name) => {
    if (!shouldDropResponseHeader(name)) {
      response.setHeader(name, value)
    }
  })
  response.end(Buffer.from(await upstreamResponse.arrayBuffer()))
}

function resolveLocalAIProxyTarget(requestUrl: string): string | undefined {
  const proxyPath = requestUrl.slice(localAIProxyPathPrefix.length)
  const pathStartIndex = proxyPath.indexOf('/')
  if (pathStartIndex < 1) {
    return undefined
  }

  let baseUrl: string
  try {
    baseUrl = decodeURIComponent(proxyPath.slice(0, pathStartIndex)).replace(/\/+$/, '')
  } catch {
    return undefined
  }

  const downstreamPath = proxyPath.slice(pathStartIndex)
  try {
    const targetUrl = new URL(`${baseUrl}${downstreamPath}`)
    if (!['http:', 'https:'].includes(targetUrl.protocol)) {
      return undefined
    }
    return targetUrl.toString()
  } catch {
    return undefined
  }
}

function makeForwardHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (!value || shouldDropRequestHeader(name)) {
      continue
    }
    if (Array.isArray(value)) {
      value.forEach((item) => headers.append(name, item))
    } else {
      headers.set(name, value)
    }
  }
  return headers
}

async function readRequestBody(request: IncomingMessage): Promise<Buffer> {
  if (request.method === 'GET' || request.method === 'HEAD') {
    return Buffer.alloc(0)
  }

  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

function shouldDropRequestHeader(name: string): boolean {
  return [
    'accept-encoding',
    'connection',
    'content-length',
    'host',
    'origin',
    'referer',
    'transfer-encoding',
  ].includes(name.toLowerCase())
}

function shouldDropResponseHeader(name: string): boolean {
  return [
    'connection',
    'content-encoding',
    'content-length',
    'transfer-encoding',
  ].includes(name.toLowerCase())
}
