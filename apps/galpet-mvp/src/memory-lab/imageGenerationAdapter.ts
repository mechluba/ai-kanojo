import { toSafeErrorMessage } from '../domain/errorText'

export const memoryLabImageApiPrefix = '/__memory_lab_image'

export type MemoryLabImageConfig = {
  apiKey: string
  endpoint: string
  model: string
  referenceImageUrl: string
  responseFormat: 'url' | 'b64_json'
  size: string
  watermark: boolean
  sequentialImageGeneration: 'disabled' | 'auto'
  textPrompt: string
  imagePrompt: string
}

export type GenerateSelfieInput = {
  messageId: string
  scene: string
  prompt: string
}

export type ImageGenerationResult = {
  provider: string
  status: 'ready' | 'failed' | 'skipped'
  requestId?: string
  imageUrl?: string
  b64Json?: string
  prompt?: string
  durationMs?: number
  error?: string
}

export type TracedImageCall = {
  id: string
  kind: 'image_generation'
  request: {
    messageId: string
    scene: string
    prompt: string
    referenceImageUrl?: string
    model: string
    endpoint: string
  }
  response?: ImageGenerationResult
  error?: string
  provider?: string
  requestId?: string
  status: 'ok' | 'error' | 'failed' | 'skipped'
  startedAt: string
  finishedAt: string
  durationMs: number
}

export type ImageGenerationAdapter = {
  generateSelfie(input: GenerateSelfieInput): Promise<ImageGenerationResult>
}

export const defaultMemoryLabImageConfig: MemoryLabImageConfig = {
  apiKey: '',
  endpoint: 'https://ark.cn-beijing.volces.com/api/v3/images/generations',
  model: 'doubao-seedream-5-0-260128',
  referenceImageUrl: '/memory-lab/nakojo-persona.png',
  responseFormat: 'url',
  size: '2K',
  watermark: true,
  sequentialImageGeneration: 'disabled',
  textPrompt: '星际穿越，黑洞，黑洞里冲出一辆快支离破碎的复古列车，抢视觉冲击力，电影大片，末日既视感，动感，对比色，oc渲染，光线追踪，动态模糊，景深，超现实主义，深蓝，画面通过细腻的丰富的色彩层次塑造主体与场景，质感真实，暗黑风背景的光影效果营造出氛围，整体兼具艺术幻想感，夸张的广角透视效果，耀光，反射，极致的光影，强引力，吞噬',
  imagePrompt: '参考人设图，根据下方上下文生成这位棕发少女发给用户的一张近景自拍/照片。保持发型、发饰、黑色外套、蓝色领带和整体二次元角色特征一致；场景、动作、表情、道具必须从上下文推断，不要凭空固定为某个地点。画面像她自己用手机拍下并发给用户，构图自然，不要出现多余人物。',
}

export class MemoryLabImageGenerationAdapter implements ImageGenerationAdapter {
  private readonly config: MemoryLabImageConfig
  private readonly fetcher: typeof fetch

  constructor(options: { config: MemoryLabImageConfig; fetcher?: typeof fetch }) {
    this.config = normalizeMemoryLabImageConfig(options.config)
    this.fetcher = options.fetcher ?? getDefaultFetcher()
  }

  async generateSelfie(input: GenerateSelfieInput): Promise<ImageGenerationResult> {
    if (!this.config.apiKey.trim()) {
      return {
        provider: 'volcengine-ark',
        status: 'skipped',
        error: 'Memory Lab image config missing: API Key',
      }
    }

    try {
      const response = await this.fetcher(`${memoryLabImageApiPrefix}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageConfig: this.config,
          messageId: input.messageId,
          scene: input.scene,
          prompt: input.prompt,
        }),
      })
      if (!response.ok) {
        return {
          provider: 'volcengine-ark',
          status: 'failed',
          error: `Memory Lab image request failed with status ${response.status}: ${await readImageError(response)}`,
        }
      }
      return sanitizeImageResult(await response.json() as ImageGenerationResult)
    } catch (error) {
      return {
        provider: 'volcengine-ark',
        status: 'failed',
        error: toSafeErrorMessage(error),
      }
    }
  }
}

export class NullImageGenerationAdapter implements ImageGenerationAdapter {
  async generateSelfie(input: GenerateSelfieInput): Promise<ImageGenerationResult> {
    void input
    return {
      provider: 'null-image',
      status: 'skipped',
      error: '未配置真实图片生成',
    }
  }
}

export class TracingImageGenerationAdapter implements ImageGenerationAdapter {
  private readonly delegate: ImageGenerationAdapter
  private readonly config: MemoryLabImageConfig
  private readonly calls: TracedImageCall[] = []

  constructor(delegate: ImageGenerationAdapter, config: MemoryLabImageConfig) {
    this.delegate = delegate
    this.config = normalizeMemoryLabImageConfig(config)
  }

  listCalls(): TracedImageCall[] {
    return structuredClone(this.calls)
  }

  async generateSelfie(input: GenerateSelfieInput): Promise<ImageGenerationResult> {
    const start = readTraceClock()
    const startedAt = new Date().toISOString()
    try {
      const response = await this.delegate.generateSelfie(input)
      this.calls.push({
        id: `image_call_${this.calls.length + 1}`,
        kind: 'image_generation',
        request: {
          messageId: input.messageId,
          scene: input.scene,
          prompt: input.prompt,
          referenceImageUrl: this.config.referenceImageUrl,
          model: this.config.model,
          endpoint: this.config.endpoint,
        },
        response,
        provider: response.provider,
        requestId: response.requestId,
        status: response.status === 'ready' ? 'ok' : response.status,
        error: response.error,
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: getElapsedTraceMs(start),
      })
      return response
    } catch (error) {
      this.calls.push({
        id: `image_call_${this.calls.length + 1}`,
        kind: 'image_generation',
        request: {
          messageId: input.messageId,
          scene: input.scene,
          prompt: input.prompt,
          referenceImageUrl: this.config.referenceImageUrl,
          model: this.config.model,
          endpoint: this.config.endpoint,
        },
        status: 'error',
        error: toSafeErrorMessage(error),
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: getElapsedTraceMs(start),
      })
      throw error
    }
  }
}

export function normalizeMemoryLabImageConfig(config: Partial<MemoryLabImageConfig>): MemoryLabImageConfig {
  return {
    apiKey: config.apiKey?.trim() ?? '',
    endpoint: (config.endpoint?.trim() || defaultMemoryLabImageConfig.endpoint).replace(/\/+$/, ''),
    model: config.model?.trim() || defaultMemoryLabImageConfig.model,
    referenceImageUrl: config.referenceImageUrl?.trim() || defaultMemoryLabImageConfig.referenceImageUrl,
    responseFormat: config.responseFormat === 'b64_json' ? 'b64_json' : 'url',
    size: config.size?.trim() || defaultMemoryLabImageConfig.size,
    watermark: config.watermark ?? defaultMemoryLabImageConfig.watermark,
    sequentialImageGeneration: config.sequentialImageGeneration === 'auto' ? 'auto' : 'disabled',
    textPrompt: config.textPrompt?.trim() || defaultMemoryLabImageConfig.textPrompt,
    imagePrompt: config.imagePrompt?.trim() || defaultMemoryLabImageConfig.imagePrompt,
  }
}

function sanitizeImageResult(result: ImageGenerationResult): ImageGenerationResult {
  return {
    provider: result.provider || 'volcengine-ark',
    status: result.status,
    requestId: result.requestId,
    imageUrl: result.imageUrl,
    b64Json: result.b64Json,
    prompt: result.prompt,
    durationMs: result.durationMs,
    error: result.error,
  }
}

async function readImageError(response: Response): Promise<string> {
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
  return response.statusText || `Image request failed with status ${response.status}`
}

function getDefaultFetcher(): typeof fetch {
  return globalThis.fetch.bind(globalThis) as typeof fetch
}

function readTraceClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function getElapsedTraceMs(start: number): number {
  return Math.max(0, Math.round(readTraceClock() - start))
}
