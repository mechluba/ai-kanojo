import { DeepSeekClient } from '../ai/DeepSeekClient'
import { toSafeErrorMessage } from '../domain/errorText'
import { VolcengineHttpTTSAdapter } from '../presentation/VolcengineHttpTTSAdapter'
import { getAIProviderLabel, getDefaultAIBaseUrl } from '../runtime/localRuntimeConfig'
import type { ProductSettingsDraft } from './productSettings'

export type ProductConnectionCheckStatus = 'idle' | 'checking' | 'ok' | 'missing' | 'error'
export type ProductConnectionCheckSection = 'ai' | 'tts' | 'live2d'

export type ProductConnectionCheckView = {
  status: ProductConnectionCheckStatus
  detail: string
}

type ProductConnectionCheckDependencies = {
  fetcher?: typeof fetch
  createRequestId?: () => string
}

export function idleProductConnectionCheck(): ProductConnectionCheckView {
  return {
    status: 'idle',
    detail: '未测试',
  }
}

export async function checkProductAIConnection(
  draft: ProductSettingsDraft,
  dependencies: ProductConnectionCheckDependencies = {},
): Promise<ProductConnectionCheckView> {
  const apiKey = draft.aiApiKey.trim()
  const model = draft.aiModel.trim()
  const baseUrl = draft.aiBaseUrl.trim()
  const provider = draft.aiProvider

  if (!apiKey) {
    return { status: 'missing', detail: '请先填写 AI API Key' }
  }
  if (!model) {
    return { status: 'missing', detail: '请先填写 AI Model' }
  }
  if (provider === 'custom' && !baseUrl) {
    return { status: 'missing', detail: '请先填写 AI Base URL' }
  }

  try {
    const client = new DeepSeekClient({
      apiKey,
      model,
      baseUrl: baseUrl || getDefaultAIBaseUrl(provider),
      providerLabel: getAIProviderLabel(provider),
      fetcher: dependencies.fetcher,
      maxRetries: 0,
      timeoutMs: 15_000,
    })
    await client.generateReply({
      systemPrompt:
        'You are a GalPet runtime connection checker. Return JSON only and match the requested schema exactly.',
      messages: [
        {
          role: 'user',
          content:
            'Return {"text":"ok","emotion":"smile","voiceStyle":"soft","motionHint":"idle","relationshipDeltaSuggestion":{},"memoryCandidateHints":[]}.',
        },
      ],
    })
    return { status: 'ok', detail: 'AI 连接可用' }
  } catch (error) {
    return { status: 'error', detail: toSafeErrorMessage(error) }
  }
}

export async function checkProductTTSConnection(
  draft: ProductSettingsDraft,
  dependencies: ProductConnectionCheckDependencies = {},
): Promise<ProductConnectionCheckView> {
  const appId = draft.ttsAppId.trim()
  const token = draft.ttsToken.trim()
  const voiceType = draft.ttsVoiceType.trim()
  const cluster = draft.ttsCluster.trim()
  const endpoint = draft.ttsEndpoint.trim()

  if (!appId || !token || !voiceType) {
    return { status: 'missing', detail: '请先填写完整 TTS App ID、Token 和 Voice Type' }
  }

  try {
    const adapter = new VolcengineHttpTTSAdapter({
      appId,
      token,
      voiceType,
      cluster,
      endpoint: endpoint || undefined,
      fetcher: dependencies.fetcher,
      createRequestId: dependencies.createRequestId,
      maxRetries: 0,
      timeoutMs: 15_000,
    })
    const result = await adapter.synthesize({
      messageId: 'product_settings_tts_probe',
      text: '你好，连接测试。',
      voiceStyle: 'probe',
    })
    if (result.status === 'ready') {
      return { status: 'ok', detail: 'TTS 连接可用' }
    }

    return { status: 'error', detail: result.error ? toSafeErrorMessage(result.error) : 'TTS did not return audio' }
  } catch (error) {
    return { status: 'error', detail: toSafeErrorMessage(error) }
  }
}

export async function checkProductLive2DAssetConnection(
  draft: ProductSettingsDraft,
  dependencies: ProductConnectionCheckDependencies = {},
): Promise<ProductConnectionCheckView> {
  const modelUrl = draft.live2dModelUrl.trim()
  if (!modelUrl) {
    return { status: 'missing', detail: '请先填写 Live2D Model URL' }
  }
  const cubismCoreUrl = draft.live2dCubismCoreUrl.trim()
  if (!cubismCoreUrl) {
    return { status: 'missing', detail: '请先填写 Live2D Cubism Core URL' }
  }

  try {
    const fetcher = dependencies.fetcher ?? fetch
    const coreResponse = await fetcher(cubismCoreUrl)
    if (!coreResponse.ok) {
      return { status: 'error', detail: `Live2D Cubism Core 获取失败：${coreResponse.status}` }
    }
    if (!isLive2DCubismCoreResponse(await coreResponse.text())) {
      return { status: 'error', detail: 'Live2D Cubism Core 内容不可用' }
    }

    const response = await fetcher(modelUrl)
    if (!response.ok) {
      return { status: 'error', detail: `Live2D model3.json 获取失败：${response.status}` }
    }

    const model = await response.json()
    const moc = getLive2DMocReference(model)
    if (!moc) {
      return { status: 'error', detail: 'Live2D model3.json 缺少 FileReferences.Moc' }
    }

    const referencedAssets = collectLive2DReferencedAssets(model, modelUrl)
    for (const assetUrl of referencedAssets) {
      const assetResponse = await fetcher(assetUrl)
      if (!assetResponse.ok) {
        return { status: 'error', detail: `Live2D 引用资源不可用：${maskLive2DAssetUrl()} (${assetResponse.status})` }
      }
    }

    return { status: 'ok', detail: 'Live2D 模型资产可用' }
  } catch (error) {
    return { status: 'error', detail: toSafeLive2DAssetError(error) }
  }
}

function getLive2DFileReferences(model: unknown): Record<string, unknown> | undefined {
  if (!model || typeof model !== 'object') {
    return undefined
  }
  const fileReferences = (model as { FileReferences?: unknown }).FileReferences
  if (!fileReferences || typeof fileReferences !== 'object') {
    return undefined
  }
  return fileReferences as Record<string, unknown>
}

function isLive2DCubismCoreResponse(text: string): boolean {
  return text.includes('Live2DCubismCore')
}

function getLive2DMocReference(model: unknown): string | undefined {
  const fileReferences = getLive2DFileReferences(model)
  if (!fileReferences) {
    return undefined
  }
  const moc = (fileReferences as { Moc?: unknown }).Moc
  return typeof moc === 'string' && moc.trim().length > 0 ? moc : undefined
}

function collectLive2DReferencedAssets(model: unknown, modelUrl: string): string[] {
  const fileReferences = getLive2DFileReferences(model)
  if (!fileReferences) {
    return []
  }

  const references = [
    ...collectStringReference(fileReferences.Moc),
    ...collectStringReferences(fileReferences.Textures),
    ...collectStringReference(fileReferences.Physics),
    ...collectStringReference(fileReferences.Pose),
    ...collectStringReference(fileReferences.DisplayInfo),
    ...collectExpressionReferences(fileReferences.Expressions),
    ...collectMotionReferences(fileReferences.Motions),
  ]

  return [...new Set(references.map((reference) => resolveLive2DAssetUrl(modelUrl, reference)))]
}

function collectStringReference(value: unknown): string[] {
  return typeof value === 'string' && value.trim().length > 0 ? [value.trim()] : []
}

function collectStringReferences(value: unknown): string[] {
  return Array.isArray(value) ? value.flatMap((item) => collectStringReference(item)) : []
}

function collectExpressionReferences(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return []
    }
    return collectStringReference((item as { File?: unknown }).File)
  })
}

function collectMotionReferences(value: unknown): string[] {
  if (!value || typeof value !== 'object') {
    return []
  }

  return Object.values(value).flatMap((group) => {
    if (!Array.isArray(group)) {
      return []
    }
    return group.flatMap((item) => {
      if (!item || typeof item !== 'object') {
        return []
      }
      return collectStringReference((item as { File?: unknown }).File)
    })
  })
}

function resolveLive2DAssetUrl(modelUrl: string, reference: string): string {
  const resolved = new URL(reference, toLive2DAssetResolutionBase(modelUrl))
  if (resolved.origin === localLive2DAssetResolutionOrigin) {
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  }
  return resolved.toString()
}

const localLive2DAssetResolutionOrigin = 'https://galpet.local'

function toLive2DAssetResolutionBase(modelUrl: string): string {
  const cleanModelUrl = modelUrl.trim()
  if (/^[a-z][a-z0-9+.-]*:/i.test(cleanModelUrl)) {
    return cleanModelUrl
  }
  if (cleanModelUrl.startsWith('/')) {
    return `${localLive2DAssetResolutionOrigin}${cleanModelUrl}`
  }
  return `${localLive2DAssetResolutionOrigin}/${cleanModelUrl}`
}

function maskLive2DAssetUrl(): string {
  return '[asset-url]'
}

function toSafeLive2DAssetError(error: unknown): string {
  return toSafeErrorMessage(error)
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, maskLive2DAssetUrl())
    .replace(/(?:^|\s)(?:\/?[A-Za-z0-9_.-]+)+\/[A-Za-z0-9_.-]+\.(?:model3\.json|moc3|png|jpg|jpeg|webp|motion3\.json|exp3\.json|js)\b/gi, ` ${maskLive2DAssetUrl()}`)
    .replace(/\s+/g, ' ')
    .trim()
}
