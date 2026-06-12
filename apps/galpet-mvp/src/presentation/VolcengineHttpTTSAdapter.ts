import { z } from 'zod'

import { toSafeErrorMessage } from '../domain/errorText'
import type { SynthesizeSpeechInput, TTSAdapter, TTSResult } from './TTSAdapter'

type VolcengineHttpTTSAdapterOptions = {
  appId: string
  token: string
  voiceType: string
  cluster?: string
  endpoint?: string
  fetcher?: typeof fetch
  createRequestId?: () => string
  maxRetries?: number
  retryDelayMs?: number
  timeoutMs?: number
}

const volcengineTTSResponseSchema = z.object({
  code: z.coerce.number(),
  message: z.string().optional(),
  data: z.union([
    z.string(),
    z.object({
      audio: z.string().optional(),
      duration: z.union([z.string(), z.number()]).optional(),
    }),
  ]).optional(),
  addition: z
    .object({
      duration: z.union([z.string(), z.number()]).optional(),
      frontend: z.unknown().optional(),
    })
    .optional(),
})
const defaultCluster = 'volcano_icl'
const defaultEndpoint = 'https://openspeech.bytedance.com/api/v1/tts'

export class VolcengineHttpTTSAdapter implements TTSAdapter {
  private readonly appId: string
  private readonly token: string
  private readonly voiceType: string
  private readonly cluster: string
  private readonly endpoint: string
  private readonly fetcher: typeof fetch
  private readonly createRequestId: () => string
  private readonly maxRetries: number
  private readonly retryDelayMs: number
  private readonly timeoutMs: number

  constructor(options: VolcengineHttpTTSAdapterOptions) {
    this.appId = options.appId
    this.token = options.token
    this.voiceType = options.voiceType
    this.cluster = normalizeOptionalText(options.cluster) || defaultCluster
    this.endpoint = normalizeOptionalText(options.endpoint) || defaultEndpoint
    this.fetcher = options.fetcher ?? fetch
    this.createRequestId = options.createRequestId ?? (() => crypto.randomUUID())
    this.maxRetries = options.maxRetries ?? 1
    this.retryDelayMs = options.retryDelayMs ?? 250
    this.timeoutMs = options.timeoutMs ?? 30_000
  }

  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    let lastResult: VolcengineTTSAttemptResult | undefined
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const result = await this.synthesizeOnce(input)
      lastResult = result
      if (result.status !== 'failed' || !result.retryable || attempt >= this.maxRetries) {
        return toTTSResult(result)
      }
      await delay(this.retryDelayMs)
    }

    return toTTSResult(lastResult ?? createFailure('Volcengine TTS request failed', true))
  }

  private async synthesizeOnce(input: SynthesizeSpeechInput): Promise<VolcengineTTSAttemptResult> {
    const requestId = this.createRequestId()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer; ${this.token}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          app: {
            appid: this.appId,
            token: this.token,
            cluster: this.cluster,
          },
          user: {
            uid: 'galpet-local-user',
          },
          audio: {
            voice_type: this.voiceType,
            encoding: 'mp3',
          },
          request: {
            reqid: requestId,
            text: input.text,
            operation: 'query',
            with_timestamp: 1,
            with_frontend: '1',
            frontend_type: 'unitTson',
          },
        }),
      })
    } catch (error) {
      return isAbortError(error)
        ? createFailure('Volcengine TTS request timed out', true, requestId)
        : createFailure('Volcengine TTS network request failed', true, requestId)
    } finally {
      clearTimeout(timeout)
    }

    if (!response.ok) {
      const providerError = await readProviderErrorDetail(response)
      const detail = providerError ? `: ${providerError}` : ''
      return createFailure(
        `Volcengine TTS request failed with status ${response.status}${detail}`,
        response.status === 429 || response.status >= 500,
        requestId,
      )
    }

    let result: z.infer<typeof volcengineTTSResponseSchema>
    try {
      result = volcengineTTSResponseSchema.parse(await response.json())
    } catch {
      return createFailure('Volcengine TTS response did not match expected schema', true, requestId)
    }
    const audio = typeof result.data === 'string' ? result.data : result.data?.audio
    const duration = typeof result.data === 'object' ? result.data.duration : undefined
    if (result.code !== 3000 || !audio) {
      return createFailure(result.message ?? `Volcengine TTS returned code ${result.code}`, false, requestId)
    }
    const audioBytes = decodeBase64(audio)
    if (!audioBytes) {
      return createFailure('Volcengine TTS response audio was not valid base64', false, requestId)
    }
    const durationMs = parseDurationMs(result.addition?.duration) ?? parseDurationMs(duration)

    return {
      provider: 'volcengine-http',
      status: 'ready',
      requestId,
      audioBytes,
      mimeType: 'audio/mpeg',
      durationMs,
      visemes: parseFrontendVisemes(result.addition?.frontend, durationMs),
    }
  }
}

type VolcengineTTSAttemptResult = TTSResult & {
  retryable?: boolean
}

function createFailure(error: string, retryable: boolean, requestId?: string): VolcengineTTSAttemptResult {
  return {
    provider: 'volcengine-http',
    status: 'failed',
    requestId,
    error: toSafeErrorMessage(error),
    retryable,
  }
}

function toTTSResult(result: VolcengineTTSAttemptResult): TTSResult {
  if (result.status === 'failed') {
    return {
      provider: result.provider,
      status: 'failed',
      requestId: result.requestId,
      error: result.error,
    }
  }

  return result
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function normalizeOptionalText(value: string | undefined): string {
  return value?.trim() ?? ''
}

async function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return
  }
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function readProviderErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text()
    if (!text.trim()) {
      return undefined
    }
    return toSafeErrorMessage(formatProviderErrorText(text))
  } catch {
    return undefined
  }
}

function formatProviderErrorText(text: string): string {
  try {
    const parsed = JSON.parse(text) as unknown
    const detail = extractProviderErrorDetail(parsed)
    if (detail) {
      return detail
    }
  } catch {
    return text
  }
  return text
}

function extractProviderErrorDetail(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  if (!value || typeof value !== 'object') {
    return undefined
  }

  const record = value as Record<string, unknown>
  const error = record.error
  if (typeof error === 'string') {
    return error
  }
  if (error && typeof error === 'object') {
    const errorRecord = error as Record<string, unknown>
    return [errorRecord.code, errorRecord.message].map(formatErrorPart).filter(isNonEmptyString).join(' ')
  }

  return [record.code, record.message].map(formatErrorPart).filter(isNonEmptyString).join(' ')
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function formatErrorPart(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  return ''
}

function decodeBase64(base64: string): Uint8Array | undefined {
  let binary: string
  try {
    binary = atob(base64)
  } catch {
    return undefined
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function parseDurationMs(duration: string | number | undefined): number | undefined {
  if (duration === undefined) {
    return undefined
  }
  const parsed = Number(duration)
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined
}

function parseFrontendVisemes(frontend: unknown, durationMs: number | undefined): TTSResult['visemes'] {
  const parsed = parseFrontend(frontend)
  const phonemes = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { phonemes?: unknown[] }).phonemes)
      ? (parsed as { phonemes: unknown[] }).phonemes
      : []
  if (phonemes.length === 0) {
    return undefined
  }

  const frames = phonemes.flatMap((phoneme) => {
    const parsedPhoneme = parseFrontendPhoneme(phoneme, durationMs)
    if (!parsedPhoneme) {
      return []
    }
    return [{ t: parsedPhoneme.startMs, mouth: mouthForPhoneme(parsedPhoneme.phoneme), phoneme: parsedPhoneme.phoneme }]
  })
  const lastPhoneme = parseFrontendPhoneme(phonemes[phonemes.length - 1], durationMs)
  if (lastPhoneme) {
    frames.push({ t: lastPhoneme.endMs, mouth: 0, phoneme: lastPhoneme.phoneme })
  }
  return frames.length ? frames : undefined
}

function parseFrontend(frontend: unknown): unknown {
  if (typeof frontend !== 'string') {
    return frontend
  }
  try {
    return JSON.parse(frontend)
  } catch {
    return undefined
  }
}

function parseFrontendPhoneme(
  phoneme: unknown,
  durationMs: number | undefined,
): { phoneme: string; startMs: number; endMs: number } | undefined {
  if (typeof phoneme !== 'object' || phoneme === null) {
    return undefined
  }
  const record = phoneme as Record<string, unknown>
  const label = String(record.phone ?? record.phoneme ?? '')
  const startMs = normalizeTimestampMs(record.start_time ?? record.startTime ?? record.begin_time, durationMs)
  const endMs = normalizeTimestampMs(record.end_time ?? record.endTime ?? record.finish_time, durationMs)
  if (!label || startMs === undefined || endMs === undefined) {
    return undefined
  }
  return { phoneme: label, startMs, endMs }
}

function normalizeTimestampMs(timestamp: unknown, durationMs: number | undefined): number | undefined {
  const value = Number(timestamp)
  if (!Number.isFinite(value) || value < 0) {
    return undefined
  }
  if (durationMs && durationMs > 1000 && value > 0 && value <= 30) {
    return Math.round(value * 1000)
  }
  return Math.round(value)
}

function mouthForPhoneme(phoneme: string): number {
  return /^(sil|sp|pau|silence)$/i.test(phoneme) ? 0 : 0.78
}
