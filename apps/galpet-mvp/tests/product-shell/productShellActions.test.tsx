import { act } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FeedPost, Memory, RelationshipState } from '../../src/domain/types'
import ProductShell from '../../src/product-shell/ProductShell'
import { loadProductSnapshot } from '../../src/product-shell/productSnapshot'

const productRuntimeMock = vi.hoisted(() => {
  const state = {
    runtime: undefined as unknown,
    createProductShellRuntime: vi.fn(() => state.runtime),
  }
  return state
})

const pixiLive2DMock = vi.hoisted(() => ({
  createPixiLive2DController: vi.fn(),
}))

const live2DPixelEvidenceMock = vi.hoisted(() => ({
  assertCanvasHasVisiblePixels: vi.fn(),
}))

vi.mock('../../src/product-shell/productRuntime', () => ({
  createProductShellRuntime: productRuntimeMock.createProductShellRuntime,
}))

vi.mock('../../src/live2d/PixiLive2DController', () => ({
  createPixiLive2DController: pixiLive2DMock.createPixiLive2DController,
}))

vi.mock('../../src/live2d/live2DSmokeEvidence', () => ({
  assertCanvasHasVisiblePixels: live2DPixelEvidenceMock.assertCanvasHasVisiblePixels,
}))

describe('Product Shell product action guards', () => {
  beforeEach(() => {
    productRuntimeMock.createProductShellRuntime.mockImplementation(() => productRuntimeMock.runtime)
    pixiLive2DMock.createPixiLive2DController.mockReset()
    live2DPixelEvidenceMock.assertCanvasHasVisiblePixels.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('does not show the conversation as online before real AI is configured', () => {
    productRuntimeMock.runtime = createUnconfiguredRuntimeMock()

    render(<ProductShell />)

    const conversation = screen.getByLabelText('conversation')
    expect(within(conversation).getByText('需要真实 AI 配置')).toBeInTheDocument()
    expect(within(conversation).queryByText('online')).not.toBeInTheDocument()
  })

  it('does not show the conversation as online before real AI output is evidenced', () => {
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    const conversation = screen.getByLabelText('conversation')
    expect(within(conversation).getByText('等待 AI 实跑')).toBeInTheDocument()
    expect(within(conversation).queryByText('online')).not.toBeInTheDocument()
  })

  it('does not show the character stage as starting up before real AI is configured', () => {
    productRuntimeMock.runtime = createUnconfiguredRuntimeMock()

    render(<ProductShell />)

    const stage = screen.getByLabelText('character stage')
    expect(within(stage).getByText('AI 未配置')).toBeInTheDocument()
    expect(within(stage).queryByText('启动中')).not.toBeInTheDocument()
  })

  it('does not show proactive and day panels as merely empty before real AI is configured', () => {
    productRuntimeMock.runtime = createUnconfiguredRuntimeMock()

    render(<ProductShell />)

    const proactive = screen.getByLabelText('proactive prompt')
    const herDay = screen.getByLabelText('her day')
    expect(within(proactive).getByText('需要真实 AI 配置后检查主动联系')).toBeInTheDocument()
    expect(within(proactive).queryByText('暂无主动消息')).not.toBeInTheDocument()
    expect(within(herDay).getByText('需要真实 AI 配置后同步她今天')).toBeInTheDocument()
    expect(within(herDay).queryByText('暂无日程')).not.toBeInTheDocument()
  })

  it('does not show provider and model as ready in the settings summary before real AI is configured', () => {
    const runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })
    productRuntimeMock.runtime = {
      ...runtime,
      brain: undefined,
      aiMode: 'unconfigured',
      summary: {
        ...runtime.summary,
        ai: {
          configured: false,
          provider: 'deepseek',
          providerLabel: 'DeepSeek',
          source: 'none',
          model: 'deepseek-v4',
          baseUrl: '',
        },
      },
    }

    render(<ProductShell />)

    const settings = screen.getByLabelText('runtime settings')
    expect(within(settings).getAllByText('未配置').length).toBeGreaterThanOrEqual(1)
    expect(within(settings).getByText('待配置')).toBeInTheDocument()
    expect(within(settings).queryByText('DeepSeek')).not.toBeInTheDocument()
    expect(within(settings).queryByText('deepseek-v4')).not.toBeInTheDocument()
  })

  it('shows whether real TTS is configured in the collapsed settings summary', () => {
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    const settings = screen.getByLabelText('runtime settings')
    expect(within(settings).getByText('TTS')).toBeInTheDocument()
    expect(within(settings).getAllByText('未配置').length).toBeGreaterThanOrEqual(1)
  })

  it('shows whether a real Live2D model asset is configured in the collapsed settings summary', () => {
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    const settings = screen.getByLabelText('runtime settings')
    expect(within(settings).getByText('Live2D').parentElement).toHaveTextContent('未配置')
  })

  it('does not show the presentation voice state as idle before real TTS is configured', () => {
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    const presentationState = screen.getByLabelText('presentation state')
    expect(within(presentationState).getByText('未配置真实 TTS')).toBeInTheDocument()
    expect(within(presentationState).queryAllByText('idle')).toHaveLength(0)
  })

  it('labels the character stage Live2D renderer as fallback before a real model renderer exists', () => {
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    const stage = screen.getByLabelText('character stage')
    expect(within(stage).getByText('fallback（未接真实 Live2D）')).toBeInTheDocument()
  })

  it('mounts and attaches a real Live2D renderer when a model URL is configured', async () => {
    const rendererController = { perform: vi.fn(), destroy: vi.fn() }
    const detach = vi.fn()
    const attach = vi.fn(() => detach)
    pixiLive2DMock.createPixiLive2DController.mockResolvedValue(rendererController)
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage: vi.fn(),
      live2dModelUrl: '/live2d/haizi/haizi.model3.json',
      live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      live2d: { attach },
    })

    render(<ProductShell />)

    await waitFor(() => {
      expect(pixiLive2DMock.createPixiLive2DController).toHaveBeenCalledWith(
        expect.objectContaining({
          modelUrl: '/live2d/haizi/haizi.model3.json',
          canvas: expect.any(HTMLCanvasElement),
        }),
      )
    })
    await waitFor(() => {
      expect(attach).toHaveBeenCalledWith(rendererController)
    })
    expect(within(screen.getByLabelText('character stage')).getAllByText('真实 Live2D').length).toBeGreaterThanOrEqual(1)
    expect(within(screen.getByLabelText('runtime evidence')).getByText('live2d renderer real renderer visible pixels verified')).toBeInTheDocument()
  })

  it('does not mark Live2D as real when the renderer mounts but the canvas is blank', async () => {
    const rendererController = { perform: vi.fn(), destroy: vi.fn() }
    const attach = vi.fn(() => vi.fn())
    pixiLive2DMock.createPixiLive2DController.mockResolvedValue(rendererController)
    live2DPixelEvidenceMock.assertCanvasHasVisiblePixels.mockImplementation(() => {
      throw new Error('Live2D smoke rendered a blank canvas: 0/100 visible pixels')
    })
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage: vi.fn(),
      live2dModelUrl: '/live2d/haizi/haizi.model3.json',
      live2dCubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      live2d: { attach },
    })

    render(<ProductShell />)

    await waitFor(() => {
      expect(within(screen.getByLabelText('character stage')).getByText('fallback（Live2D 加载失败）')).toBeInTheDocument()
    })
    expect(attach).not.toHaveBeenCalled()
    expect(rendererController.destroy).toHaveBeenCalled()
    expect(within(screen.getByLabelText('runtime evidence')).getByText(/live2d renderer renderer failed: Error: Live2D smoke rendered a blank canvas/)).toBeInTheDocument()
  })

  it('shows a safe Live2D renderer failure reason when a configured model cannot mount', async () => {
    pixiLive2DMock.createPixiLive2DController.mockRejectedValue(
      new Error('Cubism Core runtime was not installed from https://assets.example.test/haizi/model.model3.json'),
    )
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage: vi.fn(),
      live2dModelUrl: 'https://assets.example.test/haizi/model.model3.json',
      live2dCubismCoreUrl: 'https://assets.example.test/live2dcubismcore.min.js',
    })

    render(<ProductShell />)

    await waitFor(() => {
      expect(within(screen.getByLabelText('character stage')).getByText('fallback（Live2D 加载失败）')).toBeInTheDocument()
    })
    const runtimeEvidence = screen.getByLabelText('runtime evidence')
    expect(within(runtimeEvidence).getByText(/live2d renderer renderer failed: Error: Cubism Core runtime was not installed from \[asset-url\]/)).toBeInTheDocument()
    expect(within(runtimeEvidence).queryByText(/assets\\.example\\.test/)).not.toBeInTheDocument()
  })

  it('checks the configured Live2D model asset from product settings', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/live2d/live2dcubismcore.min.js') {
        return new Response('window.Live2DCubismCore = {};', { status: 200 })
      }
      return new Response(JSON.stringify({ Version: 3, FileReferences: { Moc: 'haizi.moc3' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    vi.stubGlobal('fetch', fetcher)
    productRuntimeMock.runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })

    render(<ProductShell />)

    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    fireEvent.change(screen.getByLabelText('Live2D Model URL'), {
      target: { value: '/live2d/haizi/haizi.model3.json' },
    })
    fireEvent.change(screen.getByLabelText('Live2D Cubism Core URL'), {
      target: { value: '/live2d/live2dcubismcore.min.js' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '测试 Live2D 模型' }))
      await Promise.resolve()
    })

    const checks = screen.getByLabelText('Connection checks')
    expect(within(checks).getByText('Live2D check').parentElement).toHaveTextContent('Live2D 模型资产可用')
    expect(fetcher).toHaveBeenCalledWith('/live2d/haizi/haizi.model3.json')
  })

  it('does not submit two user messages from a same-event double click', async () => {
    let resolveReply!: () => void
    const receiveUserMessage = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveReply = resolve
        }),
    )
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage,
    })

    render(<ProductShell />)

    fireEvent.change(screen.getByLabelText('message'), {
      target: { value: '同一个按钮事件里不要发两次' },
    })
    const sendButton = screen.getByRole('button', { name: '发送' })
    expect(sendButton).toBeEnabled()

    act(() => {
      sendButton.click()
      sendButton.click()
    })

    expect(receiveUserMessage).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveReply()
      await Promise.resolve()
    })
  })

  it('shows waiting status when the passive action decision chooses wait', async () => {
    const receiveUserMessage = vi.fn(async () => ({
      id: 'msg_wait_user',
      role: 'user',
      source: 'chat',
      text: '我想说一件事，但是...',
      createdAt: '2026-06-10T08:00:00.000Z',
    }))
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage,
      storage: {
        actionDecisionLogs: createListStore([
          {
            id: 'action_wait_1',
            phase: 'passive_reply',
            action: 'wait',
            toolName: 'wait',
            reason: '用户消息还没说完。',
            targetIds: ['msg_wait_user'],
            arguments: { seconds: 20 },
            factors: [],
            createdAt: '2026-06-10T08:00:00.000Z',
          },
        ]),
      },
    })

    render(<ProductShell />)

    fireEvent.change(screen.getByLabelText('message'), {
      target: { value: '我想说一件事，但是...' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => {
      expect(receiveUserMessage).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(screen.getByLabelText('character stage')).toHaveTextContent('等待补充')
    })
    expect(screen.getByLabelText('character stage')).not.toHaveTextContent('已回复')
  })

  it('shows an image action status when the passive action decision chooses send_image', async () => {
    const receiveUserMessage = vi.fn(async () => ({
      id: 'msg_image_user',
      role: 'user',
      source: 'chat',
      text: '可以发一张自拍给我吗？',
      createdAt: '2026-06-10T08:00:00.000Z',
    }))
    productRuntimeMock.runtime = createRuntimeMock({
      receiveUserMessage,
      storage: {
        actionDecisionLogs: createListStore([
          {
            id: 'action_image_1',
            phase: 'passive_reply',
            action: 'send_image',
            toolName: 'generate_image',
            reason: '用户请求图片。',
            targetIds: ['msg_image_user'],
            arguments: { intent: 'selfie' },
            factors: [],
            createdAt: '2026-06-10T08:00:00.000Z',
          },
        ]),
      },
    })

    render(<ProductShell />)

    fireEvent.change(screen.getByLabelText('message'), {
      target: { value: '可以发一张自拍给我吗？' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => {
      expect(receiveUserMessage).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(screen.getByLabelText('character stage')).toHaveTextContent('图片动作待处理')
    })
    expect(screen.getByLabelText('character stage')).not.toHaveTextContent('等待补充')
  })

  it('loads feed posts, memories, and relationship state into separate product snapshot fields', async () => {
    const feedPost: FeedPost = {
      id: 'feed_1',
      eventId: 'event_1',
      text: '今天路过书店，突然想到你。',
      media: [],
      liked: false,
      createdAt: '2026-06-10T10:00:00.000Z',
    }
    const memory: Memory = {
      id: 'memory_1',
      kind: 'preference',
      summary: '用户喜欢雨天的书店',
      evidenceMessageIds: ['msg_1'],
      confidence: 0.8,
      createdAt: '2026-06-10T09:00:00.000Z',
    }
    const relationship: RelationshipState = {
      stage: 'friend',
      affection: 36,
      trust: 28,
      familiarity: 14,
      mood: 'bright',
      updatedAt: '2026-06-10T09:30:00.000Z',
    }
    const actionDecision = {
      id: 'action_decision_1',
      phase: 'passive_reply',
      action: 'reply_text',
      toolName: 'reply',
      reason: '用户给出了可回应内容。',
      targetIds: [],
      arguments: {},
      factors: [],
      createdAt: '2026-06-10T09:45:00.000Z',
    }
    const runtime = createRuntimeMock({
      receiveUserMessage: vi.fn(),
      storage: {
        feedPosts: createListStore([feedPost]),
        memories: createListStore([memory]),
        actionDecisionLogs: createListStore([actionDecision]),
        relationship: { get: vi.fn(async () => relationship) },
      },
    })

    await expect(loadProductSnapshot(runtime)).resolves.toMatchObject({
      feedPosts: [{ id: 'feed_1' }],
      memories: [{ id: 'memory_1' }],
      actionDecisionLogs: [{ id: 'action_decision_1' }],
      relationship: { stage: 'friend' },
    })
  })
})

function createRuntimeMock(overrides: {
  receiveUserMessage: ReturnType<typeof vi.fn>
  storage?: Partial<ReturnType<typeof createDefaultStorageMock>>
  live2d?: unknown
  live2dModelUrl?: string
  live2dCubismCoreUrl?: string
}) {
  const persona = {
    name: '海子姐',
    profile: '住在手机里。',
    speakingStyle: '自然。',
  }
  const quietHours = { enabled: false, startHour: 22, endHour: 7 }
  const storage = { ...createDefaultStorageMock(), ...overrides.storage }
  const live2dModelUrl = overrides.live2dModelUrl ?? ''
  const live2dCubismCoreUrl = overrides.live2dCubismCoreUrl ?? ''

  return {
    config: {
      source: 'local',
      sources: {
        ai: 'local',
        tts: 'none',
        proactive: 'none',
        persona: 'none',
        live2d: live2dModelUrl || live2dCubismCoreUrl ? 'local' : 'none',
      },
      warnings: [],
      ai: { provider: 'deepseek', apiKey: 'unit-ai-token', model: 'unit-model', baseUrl: '' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl', endpoint: '' },
      proactive: { quietHours },
      persona,
      live2d: { modelUrl: live2dModelUrl, cubismCoreUrl: live2dCubismCoreUrl },
    },
    summary: {
      ai: {
        configured: true,
        provider: 'deepseek',
        providerLabel: 'DeepSeek',
        source: 'local',
        model: 'unit-model',
        baseUrl: '',
      },
      tts: { configured: false, source: 'none', cluster: 'volcano_icl', endpoint: '' },
      proactive: { source: 'none', quietHours },
      persona: { source: 'none', name: persona.name },
      live2d: {
        configured: Boolean(live2dModelUrl && live2dCubismCoreUrl),
        source: live2dModelUrl || live2dCubismCoreUrl ? 'local' : 'none',
        modelUrl: live2dModelUrl,
        cubismCoreUrl: live2dCubismCoreUrl,
      },
      warningCodes: [],
    },
    brain: {
      receiveUserMessage: overrides.receiveUserMessage,
    },
    storage,
    audioStore: {},
    audioPlayer: {},
    platform: {
      selectInAppPrompt: vi.fn(() => undefined),
    },
    scheduler: {
      runDue: vi.fn(async () => ({ status: 'skipped', reason: 'cooldown' })),
    },
    live2d: overrides.live2d ?? { attach: vi.fn(() => vi.fn()) },
    presentation: undefined,
    aiMode: 'real',
    ttsMode: 'skipped',
    close: vi.fn(),
  }
}

function createUnconfiguredRuntimeMock() {
  const runtime = createRuntimeMock({ receiveUserMessage: vi.fn() })
  return {
    ...runtime,
    brain: undefined,
    aiMode: 'unconfigured',
    summary: {
      ...runtime.summary,
      ai: {
        configured: false,
        provider: 'deepseek',
        providerLabel: '未配置',
        source: 'none',
        model: '',
        baseUrl: '',
      },
    },
  }
}

function createDefaultStorageMock() {
  return {
    messages: createListStore(),
    herDayEvents: createListStore(),
    proactiveCandidates: createListStore(),
    proactiveSessions: createListStore(),
    proactiveDecisionLogs: createListStore(),
    actionDecisionLogs: createListStore(),
    replyPresentations: createListStore(),
    promptLogs: createListStore(),
    feedPosts: createListStore(),
    memories: createListStore(),
    relationship: { get: vi.fn(async () => undefined) },
  }
}

function createListStore(items: unknown[] = []) {
  return {
    list: vi.fn(async () => items),
    get: vi.fn(async () => undefined),
    save: vi.fn(async () => undefined),
    clear: vi.fn(async () => undefined),
  }
}
