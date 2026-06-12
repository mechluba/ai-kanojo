import { describe, expect, it, vi } from 'vitest'

import {
  checkProductAIConnection,
  checkProductLive2DAssetConnection,
  checkProductTTSConnection,
  idleProductConnectionCheck,
  type ProductConnectionCheckView,
} from '../../src/product-shell/productConnectionChecks'
import type { ProductSettingsDraft } from '../../src/product-shell/productSettings'

describe('Product Shell connection checks', () => {
  it('starts from an idle check view', () => {
    expect(idleProductConnectionCheck()).toEqual({
      status: 'idle',
      detail: '未测试',
    } satisfies ProductConnectionCheckView)
  })

  it('checks the draft Ark AI connection without saving runtime config', async () => {
    const requests: Array<{ url: string; headers: HeadersInit | undefined; body: unknown }> = []
    const aiKey = 'unit-ai-token-for-product-check'
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        headers: init?.headers,
        body: JSON.parse(String(init?.body)),
      })
      return aiJsonResponse({
        text: 'ok',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'idle',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })

    const result = await checkProductAIConnection(
      createDraft({
        aiProvider: 'ark',
        aiApiKey: aiKey,
        aiModel: 'doubao-product-check',
        aiBaseUrl: '',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'ok', detail: 'AI 连接可用' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(requests[0]).toMatchObject({
      url: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
      body: { model: 'doubao-product-check', stream: false },
    })
    expect(requests[0]?.headers).toMatchObject({ Authorization: `Bearer ${aiKey}` })
  })

  it('does not call AI when the custom draft is missing a base URL', async () => {
    const fetcher = vi.fn()

    const result = await checkProductAIConnection(
      createDraft({
        aiProvider: 'custom',
        aiApiKey: 'unit-ai-token',
        aiModel: 'custom-model',
        aiBaseUrl: '',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'missing', detail: '请先填写 AI Base URL' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('checks the draft TTS connection through the Volcengine HTTP adapter', async () => {
    const requests: Array<{ url: string; body: unknown }> = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body)),
      })
      return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    const result = await checkProductTTSConnection(
      createDraft({
        ttsAppId: 'unit-app',
        ttsToken: 'unit-tts-token',
        ttsVoiceType: 'unit-voice',
        ttsCluster: 'unit-cluster',
        ttsEndpoint: 'https://tts-check.example.test/api/v1/tts',
      }),
      { fetcher, createRequestId: () => 'product-tts-probe' },
    )

    expect(result).toEqual({ status: 'ok', detail: 'TTS 连接可用' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(requests[0]).toMatchObject({
      url: 'https://tts-check.example.test/api/v1/tts',
      body: {
        app: { appid: 'unit-app', token: 'unit-tts-token', cluster: 'unit-cluster' },
        audio: { voice_type: 'unit-voice', encoding: 'mp3' },
        request: { reqid: 'product-tts-probe', text: '你好，连接测试。', operation: 'query' },
      },
    })
  })

  it('does not call TTS when required draft credentials are missing', async () => {
    const fetcher = vi.fn()

    const result = await checkProductTTSConnection(createDraft({ ttsAppId: '', ttsToken: 'unit-token', ttsVoiceType: '' }), {
      fetcher,
    })

    expect(result).toEqual({ status: 'missing', detail: '请先填写完整 TTS App ID、Token 和 Voice Type' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('reports TTS network exceptions without using Live2D asset redaction wording', async () => {
    const endpoint = 'https://tts-check.example.test/api/v1/tts'
    const fetcher = vi.fn()

    const result = await checkProductTTSConnection(
      createDraft({
        ttsAppId: 'unit-app',
        ttsToken: 'unit-tts-token',
        ttsVoiceType: 'unit-voice',
        ttsEndpoint: endpoint,
      }),
      {
        fetcher,
        createRequestId: () => {
          throw new Error(`Failed to prepare ${endpoint}`)
        },
      },
    )

    expect(result).toEqual({
      status: 'error',
      detail: `Error: Failed to prepare ${endpoint}`,
    })
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.detail).not.toContain('[asset-url]')
  })

  it('checks that the draft Live2D model3.json asset is reachable and has a Cubism moc reference', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/haizi/haizi.model3.json') {
        return new Response(
          JSON.stringify({
            Version: 3,
            FileReferences: {
              Moc: 'haizi.moc3',
              Textures: ['textures/texture_00.png'],
              Expressions: [{ Name: 'smile', File: 'expressions/smile.exp3.json' }],
              Motions: {
                idle: [{ File: 'motions/idle.motion3.json' }],
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('window.Live2DCubismCore = {};', { status: 200 })
      }

      return new Response('asset', { status: 200 })
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: '/live2d/haizi/haizi.model3.json',
        live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'ok', detail: 'Live2D 模型资产可用' })
    expect(fetcher).toHaveBeenNthCalledWith(1, '/live2d/live2dcubismcore.min.js')
    expect(fetcher).toHaveBeenNthCalledWith(2, '/live2d/haizi/haizi.model3.json')
    expect(fetcher).toHaveBeenCalledWith('/live2d/haizi/haizi.moc3')
    expect(fetcher).toHaveBeenCalledWith('/live2d/haizi/textures/texture_00.png')
    expect(fetcher).toHaveBeenCalledWith('/live2d/haizi/expressions/smile.exp3.json')
    expect(fetcher).toHaveBeenCalledWith('/live2d/haizi/motions/idle.motion3.json')
  })

  it('normalizes relative Live2D asset references against the model URL before checking them', async () => {
    const reachableAssets = new Set([
      '/live2d/live2dcubismcore.min.js',
      '/live2d/packs/haizi/runtime/haizi.model3.json?cache=unit#model',
      '/live2d/packs/haizi/runtime/haizi.moc3',
      '/live2d/packs/haizi/textures/texture_00.png?version=1#tex',
      '/live2d/packs/haizi/motions/idle.motion3.json',
    ])
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('window.Live2DCubismCore = {};', { status: 200 })
      }
      if (url === '/live2d/packs/haizi/runtime/haizi.model3.json?cache=unit#model') {
        return new Response(
          JSON.stringify({
            Version: 3,
            FileReferences: {
              Moc: 'haizi.moc3',
              Textures: ['../textures/texture_00.png?version=1#tex'],
              Motions: {
                idle: [{ File: '../motions/idle.motion3.json' }],
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('asset', { status: reachableAssets.has(url) ? 200 : 404 })
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: '/live2d/packs/haizi/runtime/haizi.model3.json?cache=unit#model',
        live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'ok', detail: 'Live2D 模型资产可用' })
    expect(fetcher).toHaveBeenCalledWith('/live2d/packs/haizi/runtime/haizi.moc3')
    expect(fetcher).toHaveBeenCalledWith('/live2d/packs/haizi/textures/texture_00.png?version=1#tex')
    expect(fetcher).toHaveBeenCalledWith('/live2d/packs/haizi/motions/idle.motion3.json')
  })

  it('rejects a Live2D model asset when a referenced texture is not reachable without exposing the asset URL', async () => {
    const missingAssetUrl = 'https://assets.example.test/live2d/haizi/textures/missing.png?signature=unit-secret'
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('window.Live2DCubismCore = {};', { status: 200 })
      }
      if (url.endsWith('.model3.json')) {
        return new Response(
          JSON.stringify({
            Version: 3,
            FileReferences: {
              Moc: 'haizi.moc3',
              Textures: [missingAssetUrl],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url === missingAssetUrl) {
        return new Response('missing', { status: 404 })
      }
      return new Response('asset', { status: 200 })
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: '/live2d/haizi/haizi.model3.json',
        live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      }),
      { fetcher },
    )

    expect(result).toEqual({
      status: 'error',
      detail: 'Live2D 引用资源不可用：[asset-url] (404)',
    })
    expect(fetcher).toHaveBeenCalledWith(missingAssetUrl)
    expect(result.detail).not.toContain('assets.example.test')
    expect(result.detail).not.toContain('unit-secret')
  })

  it('redacts Live2D asset URLs from network exceptions during asset checks', async () => {
    const signedCoreUrl = 'https://assets.example.test/live2d/live2dcubismcore.min.js?signature=unit-secret'
    const fetcher = vi.fn(async () => {
      throw new Error(`Failed to fetch ${signedCoreUrl}`)
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: 'https://assets.example.test/live2d/haizi/haizi.model3.json?signature=unit-model-secret',
        live2dCubismCoreUrl: signedCoreUrl,
      }),
      { fetcher },
    )

    expect(result).toEqual({
      status: 'error',
      detail: 'Error: Failed to fetch [asset-url]',
    })
    expect(fetcher).toHaveBeenCalledWith(signedCoreUrl)
    expect(result.detail).not.toContain('assets.example.test')
    expect(result.detail).not.toContain('unit-secret')
    expect(result.detail).not.toContain('unit-model-secret')
  })

  it('rejects a Live2D Cubism Core URL that returns a non-core document', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('<html>login page</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      }
      if (url === '/live2d/haizi/haizi.model3.json') {
        return new Response(
          JSON.stringify({
            Version: 3,
            FileReferences: {
              Moc: 'haizi.moc3',
              Textures: ['textures/texture_00.png'],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('asset', { status: 200 })
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: '/live2d/haizi/haizi.model3.json',
        live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'error', detail: 'Live2D Cubism Core 内容不可用' })
  })

  it('does not fetch Live2D assets when the model URL is missing', async () => {
    const fetcher = vi.fn()

    const result = await checkProductLive2DAssetConnection(createDraft({ live2dModelUrl: '  ' }), { fetcher })

    expect(result).toEqual({ status: 'missing', detail: '请先填写 Live2D Model URL' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('does not fetch Live2D assets when the Cubism Core URL is missing', async () => {
    const fetcher = vi.fn()

    const result = await checkProductLive2DAssetConnection(createDraft({ live2dModelUrl: '/live2d/haizi/haizi.model3.json' }), { fetcher })

    expect(result).toEqual({ status: 'missing', detail: '请先填写 Live2D Cubism Core URL' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('rejects a Live2D model asset without a Cubism moc reference', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('window.Live2DCubismCore = {};', { status: 200 })
      }
      return new Response(JSON.stringify({ Version: 3, FileReferences: { Textures: ['textures/texture_00.png'] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    const result = await checkProductLive2DAssetConnection(
      createDraft({
        live2dModelUrl: '/live2d/broken.model3.json',
        live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      }),
      { fetcher },
    )

    expect(result).toEqual({ status: 'error', detail: 'Live2D model3.json 缺少 FileReferences.Moc' })
  })
})

function createDraft(overrides: Partial<ProductSettingsDraft>): ProductSettingsDraft {
  return {
    aiProvider: 'deepseek',
    aiApiKey: 'unit-ai-token',
    aiModel: 'deepseek-unit',
    aiBaseUrl: '',
    ttsAppId: '',
    ttsToken: '',
    ttsVoiceType: '',
    ttsCluster: 'volcano_icl',
    ttsEndpoint: '',
    quietHoursEnabled: false,
    quietHoursStart: '22',
    quietHoursEnd: '7',
    heroineName: '海子姐',
    heroineProfile: '住在手机里。',
    heroineSpeakingStyle: '自然。',
    live2dModelUrl: '',
    live2dCubismCoreUrl: '',
    ...overrides,
  }
}

function aiJsonResponse(payload: unknown): Response {
  return new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify(payload),
          },
        },
      ],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}
