import { z } from 'zod'

import type {
  AIClient,
  AIChatMessage,
  ExtractMemoriesInput,
  GenerateFeedBackflowInput,
  GenerateFeedPostInput,
  GenerateProactiveSessionInput,
  GenerateProactiveTeaserInput,
  GenerateReplyInput,
  PlanHerDayInput,
  PlanPassiveReplyInput,
} from './AIClient'
import {
  aiReplyOutputSchema,
  dayPlanningOutputSchema,
  feedPostOutputSchema,
  memoryExtractionOutputSchema,
  passiveReplyPlanOutputSchema,
  proactiveSessionOutputSchema,
  proactiveTeaserOutputSchema,
  type AIReplyOutput,
  type DayPlanningOutput,
  type FeedPostOutput,
  type MemoryExtractionOutput,
  type PassiveReplyPlanOutput,
  type ProactiveSessionOutput,
  type ProactiveTeaserOutput,
} from './schemas'
import { AIRequestError } from './AIRequestError'
import { toSafeErrorMessage } from '../domain/errorText'

type Fetcher = typeof fetch

type DeepSeekClientOptions = {
  apiKey: string
  model?: string
  baseUrl?: string
  providerLabel?: string
  fetcher?: Fetcher
  maxRetries?: number
  retryDelayMs?: number
  timeoutMs?: number
}

const defaultBaseUrl = 'https://api.deepseek.com'

const chatCompletionResponseSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        content: z.union([
          z.string(),
          z.array(z.object({ text: z.string().optional() }).passthrough()),
        ]),
      }),
    }),
  ),
})

export class DeepSeekClient implements AIClient {
  private readonly apiKey: string
  private readonly model: string
  private readonly baseUrl: string
  private readonly providerLabel: string
  private readonly fetcher: Fetcher
  private readonly maxRetries: number
  private readonly retryDelayMs: number
  private readonly timeoutMs: number

  constructor(options: DeepSeekClientOptions) {
    this.apiKey = options.apiKey
    this.model = options.model ?? 'deepseek-v4-flash'
    this.baseUrl = normalizeBaseUrl(options.baseUrl)
    this.providerLabel = options.providerLabel ?? 'DeepSeek'
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.maxRetries = options.maxRetries ?? 1
    this.retryDelayMs = options.retryDelayMs ?? 250
    this.timeoutMs = options.timeoutMs ?? 30_000
  }

  async generateReply(input: GenerateReplyInput): Promise<AIReplyOutput> {
    return this.requestJson(input.systemPrompt, input.messages, aiReplyOutputSchema)
  }

  async planPassiveReply(input: PlanPassiveReplyInput): Promise<PassiveReplyPlanOutput> {
    return this.requestJson(input.systemPrompt, input.messages, passiveReplyPlanOutputSchema)
  }

  async extractMemories(input: ExtractMemoriesInput): Promise<MemoryExtractionOutput> {
    return this.requestJson(input.systemPrompt, input.messages, memoryExtractionOutputSchema)
  }

  async planHerDay(input: PlanHerDayInput): Promise<DayPlanningOutput> {
    return this.requestJson(input.systemPrompt, input.messages, dayPlanningOutputSchema)
  }

  async generateProactiveTeaser(input: GenerateProactiveTeaserInput): Promise<ProactiveTeaserOutput> {
    return this.requestJson(input.systemPrompt, input.messages, proactiveTeaserOutputSchema)
  }

  async generateProactiveSession(input: GenerateProactiveSessionInput): Promise<ProactiveSessionOutput> {
    return this.requestJson(input.systemPrompt, input.messages, proactiveSessionOutputSchema)
  }

  async generateFeedPost(input: GenerateFeedPostInput): Promise<FeedPostOutput> {
    return this.requestJson(input.systemPrompt, input.messages, feedPostOutputSchema)
  }

  async generateFeedBackflow(input: GenerateFeedBackflowInput): Promise<AIReplyOutput> {
    return this.requestJson(input.systemPrompt, input.messages, aiReplyOutputSchema)
  }

  private async requestJson<T>(
    systemPrompt: string,
    messages: AIChatMessage[],
    schema: z.ZodType<T>,
  ): Promise<T> {
    let lastError: AIRequestError | undefined
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await this.requestJsonOnce(systemPrompt, messages, schema)
      } catch (error) {
        const normalized = this.toAIError(error)
        lastError = normalized
        if (!normalized.retryable || attempt >= this.maxRetries) {
          throw normalized
        }
        await delay(this.retryDelayMs)
      }
    }

    throw lastError ?? new Error('DeepSeek request failed')
  }

  private async requestJsonOnce<T>(
    systemPrompt: string,
    messages: AIChatMessage[],
    schema: z.ZodType<T>,
  ): Promise<T> {
    const requestUrl = `${this.baseUrl}/chat/completions`
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(requestUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: systemPrompt }, ...messages],
        }),
      })
    } catch (error) {
      throw this.toAITransportError(error, requestUrl)
    } finally {
      clearTimeout(timeout)
    }

    if (!response.ok) {
      const providerError = await readProviderErrorDetail(response)
      const detail = providerError ? `: ${providerError}` : ''
      const requestId = getProviderRequestId(response.headers)
      throw new AIRequestError(
        `${this.providerLabel} request failed with status ${response.status}${detail}${formatRequestIdSuffix(requestId)}`,
        {
          provider: this.providerLabel.toLowerCase(),
          code: 'http_error',
          status: response.status,
          requestId,
          requestUrl,
          retryable: response.status === 429 || response.status >= 500,
        },
      )
    }

    let completion: z.infer<typeof chatCompletionResponseSchema>
    const requestId = getProviderRequestId(response.headers)
    try {
      completion = chatCompletionResponseSchema.parse(await response.json())
    } catch (error) {
      throw new AIRequestError(`${this.providerLabel} response did not match chat completion schema${formatRequestIdSuffix(requestId)}`, {
        provider: this.providerLabel.toLowerCase(),
        code: 'invalid_response',
        requestId,
        requestUrl,
        retryable: true,
        cause: error,
      })
    }
    const content = getMessageContentText(completion.choices[0]?.message.content)
    if (!content) {
      throw new AIRequestError(`${this.providerLabel} response did not include message content${formatRequestIdSuffix(requestId)}`, {
        provider: this.providerLabel.toLowerCase(),
        code: 'invalid_response',
        requestId,
        requestUrl,
        retryable: true,
      })
    }

    let parsed: unknown
    try {
      parsed = parseModelJsonContent(content)
    } catch (error) {
      throw new AIRequestError(`${this.providerLabel} response was not valid JSON${formatRequestIdSuffix(requestId)}`, {
        provider: this.providerLabel.toLowerCase(),
        code: 'invalid_json',
        requestId,
        requestUrl,
        retryable: true,
        cause: error,
      })
    }

    try {
      return schema.parse(parsed)
    } catch (error) {
      throw new AIRequestError(`${this.providerLabel} JSON did not match expected output schema${formatRequestIdSuffix(requestId)}`, {
        provider: this.providerLabel.toLowerCase(),
        code: 'schema_error',
        requestId,
        requestUrl,
        retryable: true,
        cause: error,
      })
    }
  }

  private toAITransportError(error: unknown, requestUrl?: string): AIRequestError {
    const safeRequestUrl = requestUrl ? toSafeErrorMessage(requestUrl) : undefined
    const requestLocation = safeRequestUrl ? ` at ${safeRequestUrl}` : ''
    const causeDetail = formatTransportCause(error)
    const causeSuffix = causeDetail ? `: ${causeDetail}` : ''
    if (isAbortError(error)) {
      return new AIRequestError(`${this.providerLabel} request timed out${requestLocation}${causeSuffix}`, {
        provider: this.providerLabel.toLowerCase(),
        code: 'timeout',
        requestUrl: safeRequestUrl,
        retryable: true,
        cause: error,
      })
    }

    return new AIRequestError(`${this.providerLabel} network request failed${requestLocation}${causeSuffix}`, {
      provider: this.providerLabel.toLowerCase(),
      code: 'network_error',
      requestUrl: safeRequestUrl,
      retryable: true,
      cause: error,
    })
  }

  private toAIError(error: unknown): AIRequestError {
    if (error instanceof AIRequestError) {
      return error
    }
    return this.toAITransportError(error)
  }
}

function normalizeBaseUrl(baseUrl: string | undefined): string {
  const normalized = baseUrl?.trim() || defaultBaseUrl
  return normalized.replace(/\/+$/, '')
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function getMessageContentText(content: z.infer<typeof chatCompletionResponseSchema>['choices'][number]['message']['content'] | undefined): string {
  if (typeof content === 'string') {
    return content
  }

  return content?.map((part) => part.text ?? '').join('').trim() ?? ''
}

function getProviderRequestId(headers: Headers): string | undefined {
  const headerNames = ['x-request-id', 'request-id', 'x-requestid', 'x-tt-logid', 'x-tt-trace-id']
  for (const name of headerNames) {
    const value = normalizeProviderRequestId(headers.get(name))
    if (value) {
      return value
    }
  }
  return undefined
}

function normalizeProviderRequestId(value: string | null): string | undefined {
  const normalized = toSafeErrorMessage(value?.trim() ?? '').slice(0, 160)
  return normalized || undefined
}

function formatRequestIdSuffix(requestId: string | undefined): string {
  return requestId ? `; request id ${requestId}` : ''
}

function formatTransportCause(error: unknown): string {
  if (error instanceof Error) {
    return toSafeErrorMessage(`${error.name}: ${error.message}`)
  }
  return toSafeErrorMessage(error)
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
    return [errorRecord.code, errorRecord.message].filter((part): part is string => typeof part === 'string' && part.length > 0).join(' ')
  }

  return [record.code, record.message].filter((part): part is string => typeof part === 'string' && part.length > 0).join(' ')
}

function parseModelJsonContent(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch (directParseError) {
    const fencedJson = extractFencedJson(content)
    if (fencedJson) {
      return JSON.parse(fencedJson)
    }

    const jsonObject = extractFirstJsonObject(content)
    if (jsonObject) {
      return JSON.parse(jsonObject)
    }
    throw directParseError
  }
}

function extractFencedJson(content: string): string | undefined {
  const match = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return match?.[1]?.trim()
}

function extractFirstJsonObject(content: string): string | undefined {
  const start = content.indexOf('{')
  if (start < 0) {
    return undefined
  }

  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < content.length; index += 1) {
    const char = content[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = inString
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) {
      continue
    }
    if (char === '{') {
      depth += 1
    }
    if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return content.slice(start, index + 1)
      }
    }
  }

  return undefined
}
