import { act } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory as FakeIDBFactory, IDBKeyRange as FakeIDBKeyRange } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../../src/App'
import type { HerDayEvent, Memory } from '../../src/domain/types'
import { loadRuntimeConfig, saveLocalRuntimeConfig } from '../../src/runtime/localRuntimeConfig'
import { DexieStorageAdapter } from '../../src/storage/DexieStorageAdapter'

describe('GalPet app shell', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    localStorage.clear()
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('renders a real core-loop surface with explicit no-key status and development mock actions', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '开发 tick' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)
    expect(screen.getAllByText(/event_contact_desire/)).toHaveLength(3)
    expect(screen.getByText('why now').parentElement).toHaveTextContent(
      'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
    )
    expect(
      within(screen.getByText('why now').parentElement!).getAllByText(
        'contactDesire - interruptionRisk + relationshipBoost - cooldownPenalty - ignoredPenalty',
      ),
    ).toHaveLength(1)
    expect(screen.getByText('score factors').parentElement).toHaveTextContent('desire 0.86')

    await user.click(screen.getByRole('button', { name: '打开主动会话' }))
    expect(await screen.findAllByText(/我刚走到河边/)).toHaveLength(2)
    expect(screen.getByRole('button', { name: '陪她聊聊' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '发布动态' }))
    expect(await screen.findByText(/晚风把云吹得很慢/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '发布动态' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: '喜欢这条动态' }))
    expect(await screen.findByText(/你刚刚点了喜欢/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await within(screen.getByLabelText('Conversation')).findByText(/这句我收下了/)).toBeInTheDocument()
    expect(screen.getByText(/voice: skipped/)).toBeInTheDocument()
    expect(screen.getByText(/未配置真实 TTS/)).toBeInTheDocument()
  })

  it('shows her AI-planned day events as the source of proactive contact', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('Her day')).toHaveTextContent('等待 AI 日程')

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    const herDayPanel = await screen.findByLabelText('Her day')
    expect(within(herDayPanel).getByText('傍晚散步')).toBeInTheDocument()
    expect(within(herDayPanel).getByText(/active \/ gentle/)).toBeInTheDocument()
    expect(within(herDayPanel).getByText(/16:00Z-19:00Z/)).toBeInTheDocument()
    expect(within(herDayPanel).getByText(/contact 0.86 \/ risk 0.18/)).toBeInTheDocument()
    expect(within(herDayPanel).getByText(/media note：傍晚路边的一小段记录/)).toBeInTheDocument()
  })

  it('lets the user dismiss a day event from Her day and removes proactive/feed actions for it', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    const herDayPanel = await screen.findByLabelText('Her day')
    expect(within(herDayPanel).getByText(/active \/ gentle/)).toBeInTheDocument()
    expect(screen.getByLabelText('App 内通知')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '发布动态' })).not.toBeDisabled()

    await user.click(within(herDayPanel).getByRole('button', { name: '忽略这件事' }))

    await waitFor(() => {
      expect(within(herDayPanel).getByText(/dismissed \/ gentle/)).toBeInTheDocument()
    })
    expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '发布动态' })).toBeDisabled()
    expect(screen.getByLabelText('Proactive status')).not.toHaveTextContent('可主动联系')

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    await waitFor(() => {
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
    })
    expect(within(herDayPanel).getByText(/dismissed \/ gentle/)).toBeInTheDocument()
    expect(screen.getByText('reason').parentElement).toHaveTextContent('no_eligible_events')
  })

  it('ends the active proactive session when its day event is dismissed', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开通知' }))

    expect(screen.getByLabelText('Composer context')).toHaveTextContent('正在回复主动会话：傍晚散步')

    const herDayPanel = await screen.findByLabelText('Her day')
    await user.click(within(herDayPanel).getByRole('button', { name: '忽略这件事' }))

    await waitFor(() => {
      expect(screen.getByLabelText('Proactive sessions')).toHaveTextContent('ended')
    })
    expect(screen.getByLabelText('Composer context')).toHaveTextContent('普通聊天')
    expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '陪她聊聊' })).toBeDisabled()
  })

  it('shows day event memory anchors and removes them when the memory is forgotten', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.memories.save(makeMemory({
        id: 'mem_sleep',
        summary: '用户最近说自己睡眠很浅',
      }))
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_anchor_sleep',
        title: '午后补觉',
        summary: '她午后想安静一点。',
        memoryAnchors: ['mem_sleep'],
      }))
      storage.close()
      const user = userEvent.setup()

      render(<App />)

      const herDayPanel = await screen.findByLabelText('Her day')
      await within(herDayPanel).findByText('午后补觉')
      expect(within(herDayPanel).getByText('记忆来源：用户最近说自己睡眠很浅')).toBeInTheDocument()

      const memoryPanel = await screen.findByLabelText('Memory')
      await user.click(within(memoryPanel).getByRole('button', { name: '忘记这条记忆' }))

      await waitFor(() => {
        expect(within(herDayPanel).queryByText('记忆来源：用户最近说自己睡眠很浅')).not.toBeInTheDocument()
      })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('shows the proactive decision status as product state', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('Proactive status')).toHaveTextContent('等待主动评估')

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    const proactiveStatus = screen.getByLabelText('Proactive status')
    expect(await within(proactiveStatus).findByText('可主动联系：傍晚散步')).toBeInTheDocument()
    expect(within(proactiveStatus).getByText('reason candidate_ready')).toBeInTheDocument()
    expect(within(proactiveStatus).getByText('score 0.58 / risk 0.18')).toBeInTheDocument()
    expect(within(proactiveStatus).getByText(/contact desire 0.86/)).toBeInTheDocument()
  })

  it('shows runtime evidence for core loop paths that actually ran', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('Runtime evidence')).toHaveTextContent('day planning waiting')

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开主动会话' }))
    await user.click(screen.getByRole('button', { name: '发布动态' }))
    await user.click(screen.getByRole('button', { name: '喜欢这条动态' }))
    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const evidence = screen.getByLabelText('Runtime evidence')
    expect(within(evidence).getByText(/day planning ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/proactive teaser ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/proactive session ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/feed post ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/feed backflow ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/reply ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/memory extraction ok \/ \d+ ms/)).toBeInTheDocument()
    expect(within(evidence).getByText(/presentation recorded [1-9]/)).toBeInTheDocument()
    expect(within(evidence).getByText('voice skipped / null')).toBeInTheDocument()
  })

  it('shows AI-generated media on feed posts', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '发布动态' }))

    const feed = screen.getByLabelText('Feed')
    expect(await within(feed).findByText(/晚风把云吹得很慢/)).toBeInTheDocument()
    expect(within(feed).getByText('media text：傍晚散步的记录')).toBeInTheDocument()
  })

  it('publishes a feed post from the selected day event instead of the first publishable event', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const eventPayload = request.messages.find((message) => message.content.includes('"event"'))?.content ?? ''
      const selectedEvent = JSON.parse(eventPayload) as { event: HerDayEvent }
      return deepSeekJsonResponse({
        text: `${selectedEvent.event.title}的动态。`,
        media: [{ kind: 'text', description: `${selectedEvent.event.id} 的记录` }],
      })
    })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_walk_first',
        title: '傍晚散步',
        summary: '她先散步。',
        timeWindow: {
          start: '2026-06-09T16:00:00.000Z',
          end: '2026-06-09T19:00:00.000Z',
        },
      }))
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_library_second',
        title: '图书馆整理',
        summary: '她后来在图书馆整理笔记。',
        timeWindow: {
          start: '2026-06-09T20:00:00.000Z',
          end: '2026-06-09T21:00:00.000Z',
        },
      }))
      storage.close()
      const user = userEvent.setup()

      render(<App />)

      const libraryEvent = (await screen.findByText('图书馆整理')).closest('article')
      expect(libraryEvent).not.toBeNull()

      await user.click(within(libraryEvent!).getByRole('button', { name: '发布这件事的动态' }))

      const feed = screen.getByLabelText('Feed')
      expect(await within(feed).findByText('图书馆整理的动态。')).toBeInTheDocument()
      expect(within(feed).queryByText('傍晚散步的动态。')).not.toBeInTheDocument()
      expect(within(feed).getByText('media text：event_library_second 的记录')).toBeInTheDocument()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('shows voice and live2d presentation state on proactive session openings', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开主动会话' }))

    const sessionPanel = screen.getByLabelText('Proactive sessions')
    const opening = await within(sessionPanel).findByText(/我刚走到河边/)
    const openingCard = opening.closest('article')
    expect(openingCard).not.toBeNull()
    expect(within(openingCard!).getByText('语音：skipped / null')).toBeInTheDocument()
    expect(within(openingCard!).getByText('动作：smile / idle')).toBeInTheDocument()
    expect(within(openingCard!).getByText('口型：fallback')).toBeInTheDocument()
  })

  it('shows relationship state after real interactions update it', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('Relationship')).toHaveTextContent('等待互动建立关系')

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const relationshipPanel = await screen.findByLabelText('Relationship')
    expect(within(relationshipPanel).getByText('stranger')).toBeInTheDocument()
    expect(within(relationshipPanel).getByText('affection 11')).toBeInTheDocument()
    expect(within(relationshipPanel).getByText('trust 9')).toBeInTheDocument()
    expect(within(relationshipPanel).getByText('familiarity 0')).toBeInTheDocument()
    expect(within(relationshipPanel).getByText('mood calm')).toBeInTheDocument()
  })

  it('shows voice and live2d presentation state on heroine messages', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const reply = await within(screen.getByLabelText('Conversation')).findByText(/听起来你今天有点累/)
    const messageCard = reply.closest('article')
    expect(messageCard).not.toBeNull()
    expect(within(messageCard!).getByText('语音：skipped / null')).toBeInTheDocument()
    expect(within(messageCard!).getByText('动作：concerned / idle')).toBeInTheDocument()
    expect(within(messageCard!).getByText('口型：fallback')).toBeInTheDocument()
  })

  it('shows extracted long-term memories with evidence messages', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const memoryPanel = await screen.findByLabelText('Memory')
    expect(within(memoryPanel).getByText('用户最近提到自己有点累')).toBeInTheDocument()
    expect(within(memoryPanel).getByText(/fact/)).toBeInTheDocument()
    expect(within(memoryPanel).getByText(/confidence 0.72/)).toBeInTheDocument()
    expect(within(memoryPanel).getByText(/证据 1/)).toBeInTheDocument()
    expect(within(memoryPanel).getByText(/你：今天有点累/)).toBeInTheDocument()
    expect(within(memoryPanel).queryByText(/海子姐：听起来你今天有点累/)).not.toBeInTheDocument()
  })

  it('lets the user forget an extracted long-term memory without deleting the source conversation', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const memoryPanel = await screen.findByLabelText('Memory')
    expect(within(memoryPanel).getByText('用户最近提到自己有点累')).toBeInTheDocument()

    await user.click(within(memoryPanel).getByRole('button', { name: '忘记这条记忆' }))

    await waitFor(() => {
      expect(within(memoryPanel).queryByText('用户最近提到自己有点累')).not.toBeInTheDocument()
    })
    expect(within(memoryPanel).getByText(/还没有稳定记忆/)).toBeInTheDocument()
    expect(within(screen.getByLabelText('Conversation')).getByText('今天有点累')).toBeInTheDocument()
    expect(
      within(screen.getByLabelText('Conversation')).getByText(/听起来你今天有点累/),
    ).toBeInTheDocument()
  })

  it('shows memory references on conversation messages linked to extracted memories', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const conversation = screen.getByLabelText('Conversation')
    expect(await within(conversation).findByText(/听起来你今天有点累/)).toBeInTheDocument()
    expect(
      within(conversation).getByText('相关记忆：用户最近提到自己有点累'),
    ).toBeInTheDocument()
  })

  it('saves browser-local runtime config with masked status and can clear it back to development mock', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'local-ai-key')
    await user.type(screen.getByLabelText('AI Model'), 'deepseek-v4-flash')
    await user.type(screen.getByLabelText('TTS App ID'), 'app-local')
    await user.type(screen.getByLabelText('TTS Token'), 'tts-local-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'voice-local')
    fireEvent.change(screen.getByLabelText('女主名字'), { target: { value: '小海' } })
    fireEvent.change(screen.getByLabelText('人格摘要'), { target: { value: '住在手机里的长期陪伴女主。' } })
    fireEvent.change(screen.getByLabelText('说话风格'), { target: { value: '自然、短句、像熟人。' } })
    await user.click(screen.getByRole('button', { name: '保存本地配置' }))

    expect(await screen.findByText(/本地 AI 配置/)).toBeInTheDocument()
    expect(screen.getByText(/loca...-key/)).toBeInTheDocument()
    expect(screen.getByText(/本地 TTS 配置/)).toBeInTheDocument()
    expect(screen.getByText(/tts-...3456/)).toBeInTheDocument()
    expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('小海')
    expect(loadRuntimeConfig({}).persona).toEqual({
      name: '小海',
      profile: '住在手机里的长期陪伴女主。',
      speakingStyle: '自然、短句、像熟人。',
    })

    await user.click(screen.getByRole('button', { name: '清除本地配置' }))

    expect(await screen.findByText(/未配置真实 AI/)).toBeInTheDocument()
    expect(screen.getByText(/voice: skipped/)).toBeInTheDocument()
    expect(screen.getByText(/未配置真实 TTS/)).toBeInTheDocument()
    expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('海子姐')
  })

  it('shows a secret-free runtime summary for real-provider smoke checks', () => {
    saveLocalRuntimeConfig({
      ai: {
        provider: 'ark',
        apiKey: 'unit-test-ai-secret-value-abcdefghijklmnopqrstuvwxyz',
        model: 'doubao-real-smoke-model',
        baseUrl: 'https://ark-local.example.test/api/v3',
      },
      tts: {
        appId: 'unit-test-app-id-secret',
        token: 'unit-test-tts-token-secret-abcdefghijklmnopqrstuvwxyz',
        voiceType: 'unit-test-voice-secret',
        cluster: 'volcano_icl',
        endpoint: 'https://tts-local.example.test/api/v1/tts',
      },
      proactive: {
        quietHours: { enabled: true, startHour: 21, endHour: 7 },
      },
      persona: {
        name: '海子姐',
        profile: '住在手机里的 AI galgame 女主。',
        speakingStyle: '自然、亲近、克制地调侃。',
      },
    })

    render(<App />)

    const summary = screen.getByLabelText('Runtime summary')
    expect(summary).toHaveTextContent('AI')
    expect(summary).toHaveTextContent('Ark / doubao-real-smoke-model / 本地')
    expect(summary).toHaveTextContent('https://ark-local.example.test/api/v3')
    expect(summary).toHaveTextContent('TTS')
    expect(summary).toHaveTextContent('ready / 本地 / volcano_icl')
    expect(summary).toHaveTextContent('https://tts-local.example.test/api/v1/tts')
    expect(summary).toHaveTextContent('静默时段')
    expect(summary).toHaveTextContent('21:00-07:00')
    expect(summary).toHaveTextContent('人格')
    expect(summary).toHaveTextContent('海子姐 / 本地')
    expect(summary).not.toHaveTextContent('unit-test-ai-secret-value-abcdefghijklmnopqrstuvwxyz')
    expect(summary).not.toHaveTextContent('unit-test-tts-token-secret-abcdefghijklmnopqrstuvwxyz')
    expect(summary).not.toHaveTextContent('unit-test-app-id-secret')
    expect(summary).not.toHaveTextContent('unit-test-voice-secret')
  })

  it('prevents runtime config switches while a product action is in flight', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveReply!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveReply = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({ memories: [] }))
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '运行中不要切配置')
    await user.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '发送' })).toBeDisabled()
    })
    expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '清除本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '测试 AI 连接' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '测试 TTS 连接' })).toBeDisabled()

    await act(async () => {
      resolveReply(
        deepSeekJsonResponse({
          text: '等我说完再切配置。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(await screen.findByText('等我说完再切配置。')).toBeInTheDocument()
  })

  it('does not save a runtime config switch from the same event that starts a product action', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveReply!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveReply = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({ memories: [] }))
    })
    const user = userEvent.setup()

    render(<App />)

    fireEvent.change(screen.getByLabelText('AI Model'), { target: { value: 'mutated-during-send-model' } })
    await user.type(screen.getByLabelText('输入消息'), '发送时不要保存草稿')

    await act(async () => {
      screen.getByRole('button', { name: '发送' }).click()
      screen.getByRole('button', { name: '保存本地配置' }).click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(loadRuntimeConfig({}).ai.model).toBe('deepseek-v4-flash')

    await act(async () => {
      resolveReply(
        deepSeekJsonResponse({
          text: '先说完再保存。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
  })

  it('does not start an AI connection check from the same event that starts a product action', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveReply!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveReply = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({ memories: [] }))
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '发送时不要测 AI 连接')

    await act(async () => {
      screen.getByRole('button', { name: '发送' }).click()
      screen.getByRole('button', { name: '测试 AI 连接' }).click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveReply(
        deepSeekJsonResponse({
          text: '先说完再测连接。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
  })

  it('does not start a TTS connection check from the same event that starts a product action', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveReply!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveReply = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({ memories: [] }))
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '发送时不要测 TTS 连接')

    await act(async () => {
      screen.getByRole('button', { name: '发送' }).click()
      screen.getByRole('button', { name: '测试 TTS 连接' }).click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveReply(
        deepSeekJsonResponse({
          text: '先说完再测语音。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
  })

  it('does not start a second chat reply request from a same-event double click', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveReply!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveReply = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({ memories: [] }))
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '同一瞬间别发两遍')

    const sendButton = screen.getByRole('button', { name: '发送' })
    await act(async () => {
      sendButton.click()
      sendButton.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveReply(
        deepSeekJsonResponse({
          text: '我只回你一次。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(await screen.findByText('我只回你一次。')).toBeInTheDocument()
  })

  it('masks all sensitive provider credential fields in the settings form', () => {
    render(<App />)

    expect(screen.getByLabelText('AI API Key')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('TTS App ID')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('TTS Token')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('TTS Voice Type')).toHaveAttribute('type', 'password')
  })

  it('shows the normalized DeepSeek default model in the settings draft after save', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.clear(screen.getByLabelText('AI Model'))
    await user.click(screen.getByRole('button', { name: '保存本地配置' }))

    expect(await screen.findByText(/本地 AI 配置（DeepSeek）/)).toBeInTheDocument()
    expect(screen.getByLabelText('AI Model')).toHaveValue('deepseek-v4-flash')
  })

  it('surfaces corrupted browser-local runtime config instead of silently falling back', () => {
    localStorage.setItem('galpet.runtimeConfig.v1', '{not-json')

    render(<App />)

    expect(screen.getByRole('status')).toHaveTextContent('本地运行配置已损坏，已回退到安全默认配置')
    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
  })

  it('surfaces invalid AI provider env config and does not treat the AI key as usable', () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'deepsek')
    vi.stubEnv('VITE_AI_API_KEY', 'unit-test-env-key-abcdefghijklmnopqrstuvwxyz')
    vi.stubEnv('VITE_AI_MODEL', 'unit-test-model')

    render(<App />)

    expect(screen.getByRole('status')).toHaveTextContent('AI Provider 环境变量无效，已忽略这组 AI 环境配置')
    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
  })

  it('surfaces invalid browser-local AI provider config while keeping other local settings', () => {
    localStorage.setItem(
      'galpet.runtimeConfig.v1',
      JSON.stringify({
        ai: {
          provider: 'deepsek',
          apiKey: 'unit-test-local-key-abcdefghijklmnopqrstuvwxyz',
          model: 'unit-test-local-model',
        },
        tts: {
          appId: 'local-app-id',
          token: 'local-tts-token-123456',
          voiceType: 'local-voice-id',
          cluster: 'volcano_icl',
        },
        proactive: {
          quietHours: { enabled: true, startHour: 21, endHour: 6 },
        },
      }),
    )

    render(<App />)

    expect(screen.getByRole('status')).toHaveTextContent('本地 AI Provider 配置无效，已忽略这组本地 AI 凭据')
    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
    expect(screen.getByText(/本地 TTS 配置/)).toBeInTheDocument()
    expect(screen.getByText(/loca...3456/)).toBeInTheDocument()
  })

  it('expires connection checks after saving normalized runtime config', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.clear(screen.getByLabelText('AI Model'))
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))
    expect(await screen.findByText('请先填写 AI Model')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '保存本地配置' }))

    expect(screen.getByLabelText('AI Model')).toHaveValue('deepseek-v4-flash')
    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('AI check').parentElement).toHaveTextContent('未测试')
    expect(checks.getByText('TTS check').parentElement).toHaveTextContent('未测试')
  })

  it('clears the inherited DeepSeek default model when switching the draft provider to Ark', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('AI Model')).toHaveValue('deepseek-v4-flash')

    await user.selectOptions(screen.getByLabelText('AI Provider'), 'ark')

    expect(screen.getByLabelText('AI Model')).toHaveValue('')
    expect(screen.getByLabelText('AI Base URL')).toHaveAttribute(
      'placeholder',
      'https://ark.cn-beijing.volces.com/api/v3',
    )
  })

  it('does not test an Ark draft connection by falling back to the DeepSeek runtime model', async () => {
    globalThis.fetch = vi.fn(async () =>
      deepSeekJsonResponse({
        text: 'should not be requested',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'idle',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.selectOptions(screen.getByLabelText('AI Provider'), 'ark')
    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-arkey')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))

    expect(await screen.findByText('请先填写 AI Model')).toBeInTheDocument()
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('does not test a Custom draft connection by falling back to the DeepSeek default endpoint', async () => {
    globalThis.fetch = vi.fn(async () =>
      deepSeekJsonResponse({
        text: 'should not be requested',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'idle',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.selectOptions(screen.getByLabelText('AI Provider'), 'custom')
    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-custom-key')
    await user.type(screen.getByLabelText('AI Model'), 'custom-model')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))

    expect(await screen.findByText('请先填写 AI Base URL')).toBeInTheDocument()
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('checks the draft AI connection without saving or exposing the key', async () => {
    const requestedUrls: string[] = []
    const requestHeaders: HeadersInit[] = []
    globalThis.fetch = vi.fn(async (input, init) => {
      requestedUrls.push(String(input))
      requestHeaders.push(init?.headers ?? {})
      return deepSeekJsonResponse({
        text: 'AI connection ok',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'draft-key')
    await user.clear(screen.getByLabelText('AI Base URL'))
    await user.type(screen.getByLabelText('AI Base URL'), 'https://ai-check.example.test/api')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))

    expect(await screen.findByText('AI 连接可用')).toBeInTheDocument()
    expect(requestedUrls[0]).toBe('https://ai-check.example.test/api/chat/completions')
    expect(requestHeaders[0]).toMatchObject({ Authorization: 'Bearer draft-key' })
    expect(screen.queryByText(/draft-key/)).not.toBeInTheDocument()
    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
  })

  it('does not start a second AI connection request from a same-event double click', async () => {
    let resolveFetch!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')

    const testAIConnection = screen.getByRole('button', { name: '测试 AI 连接' })
    act(() => {
      testAIConnection.click()
      testAIConnection.click()
    })

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFetch(
        deepSeekJsonResponse({
          text: 'AI connection ok',
          emotion: 'smile',
          voiceStyle: 'soft_talk',
          motionHint: 'idle',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(await screen.findByText('AI 连接可用')).toBeInTheDocument()
  })

  it('prevents local product reset while an AI connection check is in flight', async () => {
    let resolveFetch!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))
    expect(await screen.findByText('AI 连接测试中')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重置本地状态' })).toBeDisabled()

    act(() => {
      screen.getByRole('button', { name: '重置本地状态' }).click()
    })

    expect(screen.getAllByText(/傍晚散步/)).toHaveLength(6)

    await act(async () => {
      resolveFetch(
        deepSeekJsonResponse({
          text: 'AI connection ok',
          emotion: 'smile',
          voiceStyle: 'soft_talk',
          motionHint: 'idle',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  })

  it('expires a successful AI connection check when the AI draft changes', async () => {
    globalThis.fetch = vi.fn(async () =>
      deepSeekJsonResponse({
        text: 'AI connection ok',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))
    expect(await screen.findByText('AI 连接可用')).toBeInTheDocument()

    await user.type(screen.getByLabelText('AI Model'), '-edited')

    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('AI check').parentElement).toHaveTextContent('未测试')
  })

  it('ignores a stale in-flight AI connection result after the AI draft changes', async () => {
    let resolveFetch!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))
    expect(await screen.findByText('AI 连接测试中')).toBeInTheDocument()
    await user.type(screen.getByLabelText('输入消息'), '检测中不要并发发消息')
    expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '清除本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '发送' })).toBeDisabled()

    await user.type(screen.getByLabelText('AI Model'), '-edited')
    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('AI check').parentElement).toHaveTextContent('未测试')
    expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '清除本地配置' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '发送' })).toBeDisabled()

    await act(async () => {
      resolveFetch(
        deepSeekJsonResponse({
          text: 'AI connection ok',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(checks.getByText('AI check').parentElement).toHaveTextContent('未测试')
    expect(screen.queryByText('AI 连接可用')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存本地配置' })).not.toBeDisabled()
  })

  it('checks the draft TTS connection without playing audio or saving the token', async () => {
    const requestedUrls: string[] = []
    const requestBodies: unknown[] = []
    globalThis.fetch = vi.fn(async (input, init) => {
      requestedUrls.push(String(input))
      requestBodies.push(JSON.parse(String(init?.body)))
      return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('TTS App ID'), 'draft-app')
    await user.type(screen.getByLabelText('TTS Token'), 'draft-tts-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'draft-voice')
    await user.clear(screen.getByLabelText('TTS Cluster'))
    await user.type(screen.getByLabelText('TTS Cluster'), 'draft-cluster')
    await user.clear(screen.getByLabelText('TTS Endpoint'))
    await user.type(screen.getByLabelText('TTS Endpoint'), 'https://tts-check.example.test/api/v1/tts')
    await user.click(screen.getByRole('button', { name: '测试 TTS 连接' }))

    expect(await screen.findByText('TTS 连接可用')).toBeInTheDocument()
    expect(requestedUrls[0]).toBe('https://tts-check.example.test/api/v1/tts')
    expect(requestBodies[0]).toMatchObject({
      app: { appid: 'draft-app', token: 'draft-tts-token-123456', cluster: 'draft-cluster' },
      audio: { voice_type: 'draft-voice', encoding: 'mp3' },
      request: { text: '你好，连接测试。', operation: 'query' },
    })
    expect(screen.queryByText(/draft-tts-token-123456/)).not.toBeInTheDocument()
    expect(screen.getByText(/voice: skipped/)).toBeInTheDocument()
  })

  it('does not start a second TTS connection request from a same-event double click', async () => {
    let resolveFetch!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('TTS App ID'), 'draft-app')
    await user.type(screen.getByLabelText('TTS Token'), 'draft-tts-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'draft-voice')

    const testTTSConnection = screen.getByRole('button', { name: '测试 TTS 连接' })
    act(() => {
      testTTSConnection.click()
      testTTSConnection.click()
    })

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(await screen.findByText('TTS 连接可用')).toBeInTheDocument()
  })

  it('expires a successful TTS connection check when the TTS draft changes', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('TTS App ID'), 'draft-app')
    await user.type(screen.getByLabelText('TTS Token'), 'draft-tts-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'draft-voice')
    await user.click(screen.getByRole('button', { name: '测试 TTS 连接' }))
    expect(await screen.findByText('TTS 连接可用')).toBeInTheDocument()

    await user.type(screen.getByLabelText('TTS Voice Type'), '-edited')

    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('TTS check').parentElement).toHaveTextContent('未测试')
  })

  it('ignores a stale in-flight TTS connection result after the TTS draft changes', async () => {
    let resolveFetch!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('TTS App ID'), 'draft-app')
    await user.type(screen.getByLabelText('TTS Token'), 'draft-tts-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'draft-voice')
    await user.click(screen.getByRole('button', { name: '测试 TTS 连接' }))
    expect(await screen.findByText('TTS 连接测试中')).toBeInTheDocument()

    await user.type(screen.getByLabelText('TTS Voice Type'), '-edited')
    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('TTS check').parentElement).toHaveTextContent('未测试')

    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(checks.getByText('TTS check').parentElement).toHaveTextContent('未测试')
    expect(screen.queryByText('TTS 连接可用')).not.toBeInTheDocument()
  })

  it('expires successful connection checks when local runtime config is cleared', async () => {
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return deepSeekJsonResponse({
        text: 'AI connection ok',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('AI API Key'), 'unit-test-ai-key')
    await user.click(screen.getByRole('button', { name: '测试 AI 连接' }))
    expect(await screen.findByText('AI 连接可用')).toBeInTheDocument()

    await user.type(screen.getByLabelText('TTS App ID'), 'draft-app')
    await user.type(screen.getByLabelText('TTS Token'), 'draft-tts-token-123456')
    await user.type(screen.getByLabelText('TTS Voice Type'), 'draft-voice')
    await user.click(screen.getByRole('button', { name: '测试 TTS 连接' }))
    expect(await screen.findByText('TTS 连接可用')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '清除本地配置' }))

    const checks = within(screen.getByLabelText('Connection checks'))
    expect(checks.getByText('AI check').parentElement).toHaveTextContent('未测试')
    expect(checks.getByText('TTS check').parentElement).toHaveTextContent('未测试')
  })

  it('labels AI and TTS status from their own config source when env only controls proactive settings', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'local-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'app-local',
        token: 'tts-local-token-123456',
        voiceType: 'voice-local',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    vi.stubEnv('VITE_GALPET_QUIET_HOURS_ENABLED', 'true')
    vi.stubEnv('VITE_GALPET_QUIET_HOURS_START', '1')
    vi.stubEnv('VITE_GALPET_QUIET_HOURS_END', '5')

    render(<App />)

    expect(screen.getByText(/本地 AI 配置/)).toBeInTheDocument()
    expect(screen.getByText(/loca...-key/)).toBeInTheDocument()
    expect(screen.getByText(/本地 TTS 配置/)).toBeInTheDocument()
    expect(screen.getByText(/tts-...3456/)).toBeInTheDocument()
  })

  it('shows recent PromptLog history instead of only the latest AI call', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    const promptLogs = await screen.findByLabelText('Prompt logs')
    expect(promptLogs).toHaveTextContent('day_planning ok')
    expect(promptLogs).toHaveTextContent('proactive_teaser ok')
  })

  it('keeps the chat visible and surfaces debug error when the configured real AI endpoint fails', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'overloaded' }), { status: 503 }))
    const user = userEvent.setup()

    render(<App />)

    expect(screen.getByText(/本地 AI 配置/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('输入消息'), '你还在吗？')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const conversation = within(screen.getByLabelText('Conversation'))
    expect(await conversation.findByText(/连接有点不稳/)).toBeInTheDocument()
    expect(screen.getByText('prompt').parentElement).toHaveTextContent('reply error')
  })

  it('uses the configured AI base URL for real reply requests', async () => {
    const requestedUrls: string[] = []
    saveLocalRuntimeConfig({
      ai: {
        apiKey: 'unit-test-ai-key',
        model: 'deepseek-v4-flash',
        baseUrl: 'https://ai-gateway.example.test/api',
      },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (input) => {
      requestedUrls.push(String(input))
      return deepSeekJsonResponse({
        text: '我会从你配置的模型入口回来。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '检查模型入口')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/配置的模型入口/)).toBeInTheDocument()
    expect(requestedUrls[0]).toBe('https://ai-gateway.example.test/api/chat/completions')
  })

  it('uses Ark provider defaults for OpenAI-compatible real reply requests', async () => {
    const requestedUrls: string[] = []
    const requestBodies: unknown[] = []
    saveLocalRuntimeConfig({
      ai: {
        provider: 'ark',
        apiKey: 'unit-test-arkey-local-key-1234567890',
        model: 'doubao-local-model',
        baseUrl: '',
      },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (input, init) => {
      requestedUrls.push(String(input))
      requestBodies.push(JSON.parse(String(init?.body)))
      return deepSeekJsonResponse({
        text: '我会从 Ark 模型入口回来。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    expect(screen.getByText(/本地 AI 配置（Ark）/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('输入消息'), '检查 Ark 模型入口')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText('我会从 Ark 模型入口回来。')).toBeInTheDocument()
    expect(requestedUrls[0]).toBe('https://ark.cn-beijing.volces.com/api/v3/chat/completions')
    expect(requestBodies[0]).toMatchObject({ model: 'doubao-local-model' })
  })

  it('keeps the reply visible and surfaces debug voice error when TTS fails', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(JSON.stringify({ error: 'tts overloaded' }), { status: 503 })
      }

      return deepSeekJsonResponse({
        text: '语音暂时坏了，我先把文字发给你。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 1 },
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '你还在吗？')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/语音暂时坏了/)).toBeInTheDocument()
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('idle / failed')
    expect(screen.getByText('voice error').parentElement).toHaveTextContent(
      'Volcengine TTS request failed with status 503',
    )
  })

  it('shows current Live2D state returning to idle after successful TTS playback ends', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      window.setTimeout(() => {
        this.dispatchEvent(new Event('ended'))
      }, 0)
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '我把这句话说给你听。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 1 },
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '你念给我听')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/我把这句话说给你听/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / idle')
    })
    await waitFor(() => {
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent('ended')
    })
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
    expect(playSpy).toHaveBeenCalled()
  })

  it('lets the user replay a ready heroine voice from the message bubble and drives Live2D again', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let playCount = 0
    let finishReplay: (() => void) | undefined
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      playCount += 1
      if (playCount === 1) {
        window.setTimeout(() => {
          this.dispatchEvent(new Event('ended'))
        }, 0)
      } else {
        finishReplay = () => this.dispatchEvent(new Event('ended'))
      }
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '这句语音可以重新听。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 1 },
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '再说一次')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const reply = await screen.findByText('这句语音可以重新听。')
    const messageCard = reply.closest('article')
    expect(messageCard).not.toBeNull()
    await waitFor(() => {
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent('ended')
    })

    await user.click(within(messageCard!).getByRole('button', { name: '重播语音' }))

    await waitFor(() => {
      expect(playSpy).toHaveBeenCalledTimes(2)
    })
    expect(screen.getByText('audio playback').parentElement).toHaveTextContent('playing')
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('soft_talk / audio')

    act(() => {
      finishReplay?.()
    })
    await waitFor(() => {
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent('ended')
    })
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
  })

  it('lets the user synthesize voice for an old skipped heroine presentation after TTS is configured', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let finishSpeech: (() => void) | undefined
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      finishSpeech = () => this.dispatchEvent(new Event('ended'))
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '不应该为了补语音重新调用 AI。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_old_skipped_voice',
        role: 'heroine',
        source: 'chat',
        text: '旧回复后来也该有声音。',
        createdAt: '2026-06-09T10:01:00.000Z',
        presentationId: 'presentation_old_skipped_voice',
      })
      await storage.replyPresentations.save({
        id: 'presentation_old_skipped_voice',
        messageId: 'msg_old_skipped_voice',
        text: '旧回复后来也该有声音。',
        voice: { provider: 'null', status: 'skipped' },
        live2d: {
          expression: 'smile',
          enterMotion: 'smile_in',
          speakingMotion: 'soft_talk',
          exitMotion: 'idle',
        },
      })
      storage.close()
      const user = userEvent.setup()

      render(<App />)

      const reply = await screen.findByText('旧回复后来也该有声音。')
      const messageCard = reply.closest('article')
      expect(messageCard).not.toBeNull()
      expect(within(messageCard!).getByText('语音：skipped / null')).toBeInTheDocument()

      await user.click(within(messageCard!).getByRole('button', { name: '补生成语音' }))

      await waitFor(() => {
        expect(playSpy).toHaveBeenCalledTimes(1)
      })
      await waitFor(() => {
        expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
      })
      expect(screen.getByText('live2d current').parentElement).toHaveTextContent('soft_talk / audio')
      const updatedMessageCard = screen.getByText('旧回复后来也该有声音。').closest('article')
      expect(updatedMessageCard).not.toBeNull()
      expect(within(updatedMessageCard!).getByText(/语音：ready \/ volcengine-http/)).toBeInTheDocument()
      expect(within(updatedMessageCard!).getByRole('button', { name: '重播语音' })).toBeInTheDocument()

      act(() => {
        finishSpeech?.()
      })
      await waitFor(() => {
        expect(screen.getByText('audio playback').parentElement).toHaveTextContent('ended')
      })
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('ignores stale playback completion after local product state is reset', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let dispatchPlaybackEnded: (() => void) | undefined
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      dispatchPlaybackEnded = () => this.dispatchEvent(new Event('ended'))
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '这句语音还没播完。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '先播放再重置')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText('这句语音还没播完。')).toBeInTheDocument()
    expect(screen.getByText('audio playback').parentElement).toHaveTextContent('playing')

    await user.click(screen.getByRole('button', { name: '重置本地状态' }))
    await waitFor(() => {
      expect(screen.queryByText('这句语音还没播完。')).not.toBeInTheDocument()
    })
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('none')

    await act(async () => {
      dispatchPlaybackEnded?.()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('presentation').parentElement).toHaveTextContent('none')
    expect(screen.queryByText('audio playback')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent(/^海子姐idle$/)
  })

  it('does not let playback completion from an old runtime mutate persisted state after config switches', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let dispatchPlaybackEnded: (() => void) | undefined
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      dispatchPlaybackEnded = () => this.dispatchEvent(new Event('ended'))
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '配置切换前开始播放。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    try {
      render(<App />)

      await user.type(screen.getByLabelText('输入消息'), '开始播放后切配置')
      await user.click(screen.getByRole('button', { name: '发送' }))

      expect(await screen.findByText('配置切换前开始播放。')).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByText('audio playback').parentElement).toHaveTextContent('playing')
      })

      await user.click(screen.getByRole('button', { name: '清除本地配置' }))
      expect(await screen.findByText(/未配置真实 AI/)).toBeInTheDocument()
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / idle')

      await act(async () => {
        dispatchPlaybackEnded?.()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / idle')
      const storage = new DexieStorageAdapter()
      try {
        const [presentation] = await storage.replyPresentations.list()
        expect(presentation?.voice.playback?.status).toBe('playing')
      } finally {
        storage.close()
      }
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('revokes synthesized audio object URLs when the app unmounts', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    const createObjectURL = vi.fn(() => 'blob:galpet-test/audio-1')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      window.setTimeout(() => {
        this.dispatchEvent(new Event('ended'))
      }, 0)
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '这句语音会在退出时释放。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    try {
      const { unmount } = render(<App />)

      await user.type(screen.getByLabelText('输入消息'), '测试退出释放音频')
      await user.click(screen.getByRole('button', { name: '发送' }))

      expect(await screen.findByText('这句语音会在退出时释放。')).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByText('audio playback').parentElement).toHaveTextContent('ended')
      })

      unmount()

      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:galpet-test/audio-1')
    } finally {
      Object.defineProperty(URL, 'createObjectURL', { value: originalCreateObjectURL, configurable: true })
      Object.defineProperty(URL, 'revokeObjectURL', { value: originalRevokeObjectURL, configurable: true })
    }
  })

  it('ignores playback completion after the app unmounts', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let dispatchPlaybackEnded: (() => void) | undefined
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      dispatchPlaybackEnded = () => this.dispatchEvent(new Event('ended'))
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: { duration: '300' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return deepSeekJsonResponse({
        text: '退出后旧播放结束也不应该写回。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: {},
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    try {
      const { unmount } = render(<App />)

      await user.type(screen.getByLabelText('输入消息'), '退出前先播放')
      await user.click(screen.getByRole('button', { name: '发送' }))

      expect(await screen.findByText('退出后旧播放结束也不应该写回。')).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByText('audio playback').parentElement).toHaveTextContent('playing')
      })

      unmount()

      await act(async () => {
        dispatchPlaybackEnded?.()
        await Promise.resolve()
        await Promise.resolve()
      })

      const storage = new DexieStorageAdapter()
      try {
        const [presentation] = await storage.replyPresentations.list()
        expect(presentation?.voice.playback?.status).toBe('playing')
      } finally {
        storage.close()
      }
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('surfaces audio playback ending failures after playback starts', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
      window.setTimeout(() => {
        this.dispatchEvent(new Event('error'))
      }, 0)
      return Promise.resolve()
    })
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return deepSeekJsonResponse({
        text: '声音播到一半如果坏掉，也要告诉你发生了什么。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 1 },
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '播放过程中失败会怎样？')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/声音播到一半/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent(
        'failed Error: Audio playback failed before ending',
      )
    })
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
    expect(playSpy).toHaveBeenCalled()
  })

  it('surfaces blocked audio playback separately from ready TTS synthesis', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: {
        appId: 'unit-test-tts-app',
        token: 'unit-test-tts-token',
        voiceType: 'unit-test-voice',
        cluster: 'volcano_icl',
      },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(
      new DOMException('autoplay blocked', 'NotAllowedError'),
    )
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('openspeech')) {
        return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return deepSeekJsonResponse({
        text: '我已经合成好了，但浏览器没有让声音自动播。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 1 },
        memoryCandidateHints: [],
      })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '你现在能播声音吗？')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/浏览器没有让声音自动播/)).toBeInTheDocument()
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
    expect(screen.getByText('audio playback').parentElement).toHaveTextContent('blocked autoplay blocked')
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
    expect(playSpy).toHaveBeenCalled()
  })

  it('surfaces proactive session generation errors after the user opens a notification', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const systemPrompt = request.messages[0]?.content ?? ''
      if (systemPrompt.includes('Generate her day')) {
        return deepSeekJsonResponse({
          events: [
            {
              id: 'event_open_fail',
              title: '夜里散步',
              summary: '她夜里散步时想和用户说话。',
              timeWindow: {
                start: '2000-01-01T00:00:00.000Z',
                end: '2100-01-01T00:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.9,
              interruptionRisk: 0.1,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        })
      }

      if (systemPrompt.includes('Generate one short proactive teaser')) {
        return deepSeekJsonResponse({
          teaser: '刚刚路过一条安静的小路。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        })
      }

      return new Response(JSON.stringify({ error: 'session overloaded' }), { status: 400 })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开通知' }))

    await waitFor(() => {
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('proactive_session error')
    })
    expect(screen.getByText('error').parentElement).toHaveTextContent('DeepSeek request failed with status 400')
    expect(screen.getByLabelText('App 内通知')).toHaveTextContent('shown')
  })

  it('surfaces feed post generation errors and keeps the event publishable', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const systemPrompt = request.messages[0]?.content ?? ''
      if (systemPrompt.includes('Generate her day')) {
        return deepSeekJsonResponse({
          events: [activeWalkEvent()],
        })
      }

      if (systemPrompt.includes('Generate one short proactive teaser')) {
        return deepSeekJsonResponse({
          teaser: '刚刚路过一条安静的小路。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        })
      }

      return new Response(JSON.stringify({ error: 'feed post overloaded' }), { status: 500 })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(screen.getByRole('button', { name: '发布动态' }))

    await waitFor(() => {
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('feed_post error')
    })
    expect(screen.getByText('error').parentElement).toHaveTextContent('DeepSeek request failed with status 500')
    expect(screen.getByRole('button', { name: '发布动态' })).toBeEnabled()
    expect(screen.queryByText(/晚风把云吹得很慢/)).not.toBeInTheDocument()
  })

  it('does not enable feed publishing for a future planned day event', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const systemPrompt = request.messages[0]?.content ?? ''
      if (systemPrompt.includes('Generate her day')) {
        return deepSeekJsonResponse({
          events: [
            {
              ...activeWalkEvent(),
              id: 'event_future_exam',
              title: '晚间小测',
              summary: '她很久之后才会去参加小测。',
              timeWindow: {
                start: '2100-01-01T00:00:00.000Z',
                end: '2100-01-01T01:00:00.000Z',
              },
              status: 'planned',
            },
          ],
        })
      }

      throw new Error('feed publishing should not be requested for a future planned event')
    })
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    await waitFor(() => {
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('day_planning ok')
    })
    expect(screen.getByRole('button', { name: '发布动态' })).toBeDisabled()
  })

  it('surfaces feed backflow errors and keeps the backflow retryable after the like is saved', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const systemPrompt = request.messages[0]?.content ?? ''
      if (systemPrompt.includes('Generate her day')) {
        return deepSeekJsonResponse({
          events: [activeWalkEvent()],
        })
      }

      if (systemPrompt.includes('Generate one short proactive teaser')) {
        return deepSeekJsonResponse({
          teaser: '刚刚路过一条安静的小路。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        })
      }

      if (systemPrompt.includes('Generate one feed post')) {
        return deepSeekJsonResponse({
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        })
      }

      return new Response(JSON.stringify({ error: 'feed backflow overloaded' }), { status: 502 })
    })
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(screen.getByRole('button', { name: '发布动态' }))
    await screen.findByText(/晚风把云吹得很慢/)
    await user.click(screen.getByRole('button', { name: '喜欢这条动态' }))

    await waitFor(() => {
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('feed_backflow error')
    })
    expect(screen.getByText('error').parentElement).toHaveTextContent('DeepSeek request failed with status 502')
    expect(screen.getByRole('button', { name: '重试回应' })).toBeEnabled()
    expect(screen.queryByText(/你刚刚点了喜欢/)).not.toBeInTheDocument()
  })

  it('resets local product state without changing runtime configuration', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)
    expect(screen.getByText('prompt').parentElement).toHaveTextContent('ok')

    await user.click(screen.getByRole('button', { name: '重置本地状态' }))

    await waitFor(() => {
      expect(screen.queryByText(/傍晚散步/)).not.toBeInTheDocument()
    })
    expect(screen.getByText(/等待 AI 日程和主动引擎判断/)).toBeInTheDocument()
    expect(screen.getByText('prompt').parentElement).toHaveTextContent('none')
    expect(screen.getByText(/未配置真实 AI/)).toBeInTheDocument()
  })

  it('resets the current Live2D fallback state when local product state is reset', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await within(screen.getByLabelText('Conversation')).findByText(/慢慢待一会儿/)).toBeInTheDocument()
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('idle / skipped')
    expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('concerned / idle')

    await user.click(screen.getByRole('button', { name: '重置本地状态' }))

    await waitFor(() => {
      expect(screen.queryByText(/慢慢待一会儿/)).not.toBeInTheDocument()
    })
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('none')
    expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle')
    expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent(/^海子姐idle$/)
  })

  it('restores persisted product state from IndexedDB when the app reloads', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const user = userEvent.setup()
      const firstRender = render(<App />)

      await user.click(screen.getByRole('button', { name: '开发 tick' }))
      expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)

      firstRender.unmount()
      render(<App />)

      expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('ok')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores persisted conversation messages in chronological order', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_1_newer',
        role: 'heroine',
        source: 'chat',
        text: '后发生的回复',
        createdAt: '2026-06-09T10:01:00.000Z',
      })
      await storage.messages.save({
        id: 'msg_2_older',
        role: 'user',
        source: 'chat',
        text: '先发生的消息',
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const conversation = screen.getByLabelText('Conversation')
      await within(conversation).findByText('先发生的消息')
      expect(conversation.textContent?.indexOf('先发生的消息')).toBeLessThan(
        conversation.textContent?.indexOf('后发生的回复'),
      )
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores persisted feed posts with the newest post first', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.feedPosts.save({
        id: 'post_1_older',
        eventId: 'event_feed_older',
        text: '旧动态',
        media: [],
        liked: false,
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      await storage.feedPosts.save({
        id: 'post_2_newer',
        eventId: 'event_feed_newer',
        text: '新动态',
        media: [],
        liked: false,
        createdAt: '2026-06-09T10:01:00.000Z',
      })
      storage.close()

      render(<App />)

      const feed = screen.getByLabelText('Feed')
      await within(feed).findByText('新动态')
      expect(feed.textContent?.indexOf('新动态')).toBeLessThan(feed.textContent?.indexOf('旧动态'))
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('disables feed backflow on restored posts whose day event is missing', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.feedPosts.save({
        id: 'post_missing_event',
        eventId: 'event_missing_for_feed',
        text: '一条恢复出来的旧动态',
        media: [],
        liked: false,
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const feed = screen.getByLabelText('Feed')
      await within(feed).findByText('一条恢复出来的旧动态')
      expect(within(feed).getByText('event_missing_for_feed')).toBeInTheDocument()
      expect(within(feed).getByRole('button', { name: '喜欢这条动态' })).toBeDisabled()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('disables feed backflow on restored posts whose day event was dismissed', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_dismissed_for_feed',
        title: '已经取消的散步',
        status: 'dismissed',
      }))
      await storage.feedPosts.save({
        id: 'post_dismissed_event',
        eventId: 'event_dismissed_for_feed',
        text: '一条背后事件已取消的旧动态',
        media: [],
        liked: false,
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const feed = screen.getByLabelText('Feed')
      await within(feed).findByText('一条背后事件已取消的旧动态')
      expect(within(feed).getByText('已经取消的散步')).toBeInTheDocument()
      expect(within(feed).getByRole('button', { name: '喜欢这条动态' })).toBeDisabled()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores actionable proactive candidates before already opened candidates', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_opened',
        title: '已经打开的旧事件',
      }))
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_waiting',
        title: '还在等待打开的新入口',
      }))
      await storage.proactiveCandidates.save({
        id: 'candidate_1_opened',
        eventId: 'event_opened',
        score: 0.95,
        reason: 'event_contact_desire',
        risk: 0.1,
        teaser: '已经打开过的主动消息。',
        status: 'opened',
        createdAt: '2026-06-09T10:01:00.000Z',
      })
      await storage.proactiveCandidates.save({
        id: 'candidate_2_waiting',
        eventId: 'event_waiting',
        score: 0.7,
        reason: 'event_contact_desire',
        risk: 0.1,
        teaser: '还在等你打开的主动消息。',
        status: 'shown',
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const candidates = screen.getByLabelText('Proactive candidates')
      await within(candidates).findByText('还在等待打开的新入口')
      expect(candidates.textContent?.indexOf('还在等待打开的新入口')).toBeLessThan(
        candidates.textContent?.indexOf('已经打开的旧事件'),
      )
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('disables restored proactive candidate actions when the day event is terminal', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_restored_dismissed',
        title: '已经忽略的旧事件',
        status: 'dismissed',
      }))
      await storage.proactiveCandidates.save({
        id: 'candidate_restored_stale',
        eventId: 'event_restored_dismissed',
        score: 0.7,
        reason: 'event_contact_desire',
        risk: 0.1,
        teaser: '这是一条恢复出来的旧通知。',
        status: 'shown',
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const candidates = screen.getByLabelText('Proactive candidates')
      await within(candidates).findByText('已经忽略的旧事件')
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
      expect(within(candidates).getByRole('button', { name: '打开主动会话' })).toBeDisabled()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores openable proactive candidates before stale terminal candidates', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_restored_active',
        title: '还能打开的新事件',
      }))
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_restored_terminal',
        title: '已经结束的旧事件',
        status: 'dismissed',
      }))
      await storage.proactiveCandidates.save({
        id: 'candidate_restored_stale_newer',
        eventId: 'event_restored_terminal',
        score: 0.9,
        reason: 'event_contact_desire',
        risk: 0.1,
        teaser: '这条旧通知时间更新。',
        status: 'shown',
        createdAt: '2026-06-09T10:05:00.000Z',
      })
      await storage.proactiveCandidates.save({
        id: 'candidate_restored_openable_older',
        eventId: 'event_restored_active',
        score: 0.7,
        reason: 'event_contact_desire',
        risk: 0.1,
        teaser: '这条新通知可以打开。',
        status: 'shown',
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      const candidates = screen.getByLabelText('Proactive candidates')
      await within(candidates).findByText('还能打开的新事件')
      const candidateCards = candidates.querySelectorAll('article.candidate')
      expect(candidateCards[0]).toHaveTextContent('还能打开的新事件')
      expect(candidateCards[1]).toHaveTextContent('已经结束的旧事件')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores active proactive sessions before ended sessions', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_ended',
        title: '已经结束的会话事件',
      }))
      await storage.herDayEvents.save(activeWalkEvent({
        id: 'event_active',
        title: '正在继续的会话事件',
      }))
      await storage.proactiveSessions.save({
        id: 'session_1_ended',
        candidateId: 'candidate_ended',
        eventId: 'event_ended',
        status: 'ended',
        endedAt: '2026-06-09T10:02:00.000Z',
        openingMessages: [{ id: 'msg_ended', role: 'heroine', source: 'proactive', text: '旧会话', createdAt: '2026-06-09T10:00:00.000Z' }],
        choices: [],
        media: [],
        expressionHints: [],
        voiceStyleHints: [],
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      await storage.proactiveSessions.save({
        id: 'session_2_active',
        candidateId: 'candidate_active',
        eventId: 'event_active',
        status: 'active',
        openingMessages: [{ id: 'msg_active', role: 'heroine', source: 'proactive', text: '新会话', createdAt: '2026-06-09T10:01:00.000Z' }],
        choices: [],
        media: [],
        expressionHints: [],
        voiceStyleHints: [],
        createdAt: '2026-06-09T10:01:00.000Z',
      })
      storage.close()

      render(<App />)

      const sessions = screen.getByLabelText('Proactive sessions')
      await within(sessions).findByText('正在继续的会话事件')
      expect(sessions.textContent?.indexOf('正在继续的会话事件')).toBeLessThan(
        sessions.textContent?.indexOf('已经结束的会话事件'),
      )
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores the current presentation from the newest presented message', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_1_newer',
        role: 'heroine',
        source: 'chat',
        text: '新的回复',
        createdAt: '2026-06-09T10:01:00.000Z',
        presentationId: 'presentation_1_newer',
      })
      await storage.messages.save({
        id: 'msg_2_older',
        role: 'heroine',
        source: 'chat',
        text: '旧的回复',
        createdAt: '2026-06-09T10:00:00.000Z',
        presentationId: 'presentation_2_older',
      })
      await storage.replyPresentations.save({
        id: 'presentation_1_newer',
        messageId: 'msg_1_newer',
        text: '新的回复',
        voice: { provider: 'test-tts', status: 'ready', requestId: 'req-ui-restore-1' },
        live2d: {
          expression: 'smile',
          enterMotion: 'smile_in',
          speakingMotion: 'soft_talk',
          exitMotion: 'idle',
        },
      })
      await storage.replyPresentations.save({
        id: 'presentation_2_older',
        messageId: 'msg_2_older',
        text: '旧的回复',
        voice: { provider: 'test-tts', status: 'skipped' },
        live2d: {
          expression: 'sad',
          enterMotion: 'sad_in',
          speakingMotion: 'shy_talk',
          exitMotion: 'idle',
        },
      })
      storage.close()

      render(<App />)

      await screen.findByText('新的回复')
      expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
      expect(screen.getByLabelText('Runtime evidence')).toHaveTextContent('voice ready / test-tts / req req-ui-restore-1')
      expect(screen.getByText('新的回复').closest('article')).toHaveTextContent(
        '语音：ready / test-tts / req req-ui-restore-1',
      )
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / soft_talk')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('maps restored unsafe presentation motion to a local Live2D fallback motion', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_unsafe_motion_restore',
        role: 'heroine',
        source: 'chat',
        text: '旧状态里有不可信动作。',
        createdAt: '2026-06-09T10:01:00.000Z',
        presentationId: 'presentation_unsafe_motion_restore',
      })
      await storage.replyPresentations.save({
        id: 'presentation_unsafe_motion_restore',
        messageId: 'msg_unsafe_motion_restore',
        text: '旧状态里有不可信动作。',
        voice: { provider: 'test-tts', status: 'ready' },
        live2d: {
          expression: 'smile',
          enterMotion: 'smile_in',
          speakingMotion: '../untrusted-motion.motion3.json',
          exitMotion: 'idle',
        },
      })
      storage.close()

      render(<App />)

      await screen.findByText('旧状态里有不可信动作。')
      expect(screen.getByText('presentation').parentElement).toHaveTextContent('../untrusted-motion.motion3.json / ready')
      expect(screen.getByText('live2d current').parentElement).toHaveTextContent('soft_talk / audio')
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / soft_talk')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores a blocked playback presentation without re-entering speaking Live2D state', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_blocked_restore',
        role: 'heroine',
        source: 'chat',
        text: '声音被拦住了。',
        createdAt: '2026-06-09T10:01:00.000Z',
        presentationId: 'presentation_blocked_restore',
      })
      await storage.replyPresentations.save({
        id: 'presentation_blocked_restore',
        messageId: 'msg_blocked_restore',
        text: '声音被拦住了。',
        voice: {
          provider: 'test-tts',
          status: 'ready',
          playback: { status: 'blocked', error: 'autoplay blocked' },
        },
        live2d: {
          expression: 'smile',
          enterMotion: 'smile_in',
          speakingMotion: 'soft_talk',
          exitMotion: 'idle',
        },
      })
      storage.close()

      render(<App />)

      await screen.findByText('声音被拦住了。')
      expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent('blocked autoplay blocked')
      expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / idle')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('treats restored playing playback as stale instead of resuming speaking Live2D state', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.messages.save({
        id: 'msg_playing_restore',
        role: 'heroine',
        source: 'chat',
        text: '刚才那句已经播过了。',
        createdAt: '2026-06-09T10:02:00.000Z',
        presentationId: 'presentation_playing_restore',
      })
      await storage.replyPresentations.save({
        id: 'presentation_playing_restore',
        messageId: 'msg_playing_restore',
        text: '刚才那句已经播过了。',
        voice: {
          provider: 'test-tts',
          status: 'ready',
          playback: { status: 'playing' },
        },
        live2d: {
          expression: 'smile',
          enterMotion: 'smile_in',
          speakingMotion: 'soft_talk',
          exitMotion: 'idle',
        },
      })
      storage.close()

      render(<App />)

      await screen.findByText('刚才那句已经播过了。')
      expect(screen.getByText('presentation').parentElement).toHaveTextContent('soft_talk / ready')
      expect(screen.getByText('audio playback').parentElement).toHaveTextContent('playing')
      expect(screen.getByText('live2d current').parentElement).toHaveTextContent('idle / fallback')
      expect(screen.getByLabelText('Live2D fallback stage')).toHaveTextContent('smile / idle')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores the latest prompt log in the debug panel by timestamp', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.promptLogs.save({
        id: 'prompt_1_newer',
        kind: 'reply',
        request: {},
        status: 'ok',
        startedAt: '2026-06-09T10:01:00.000Z',
      })
      await storage.promptLogs.save({
        id: 'prompt_2_older',
        kind: 'day_planning',
        request: {},
        status: 'error',
        error: 'older prompt error',
        startedAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      await waitFor(() => {
        expect(screen.getByText('prompt').parentElement).toHaveTextContent('reply ok')
      })
      expect(screen.queryByText('error')).not.toBeInTheDocument()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('shows structured provider request ids from restored prompt logs', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.promptLogs.save({
        id: 'prompt_request_id',
        kind: 'reply',
        request: {},
        status: 'error',
        error: 'provider failed',
        requestId: 'request_restore_123',
        durationMs: 123,
        startedAt: '2026-06-09T10:02:00.000Z',
      })
      storage.close()

      render(<App />)

      await waitFor(() => {
        expect(screen.getByText('request id').parentElement).toHaveTextContent('request_restore_123')
      })
      expect(screen.getByLabelText('Prompt logs')).toHaveTextContent('req request_restore_123')
      expect(screen.getByLabelText('Prompt logs')).toHaveTextContent('123 ms')
      expect(screen.getByLabelText('Runtime evidence')).toHaveTextContent('reply error / req request_restore_123 / 123 ms')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores the latest proactive decision in the debug panel by timestamp', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.proactiveDecisionLogs.save({
        id: 'decision_1_newer',
        reason: 'quiet_hours',
        candidateIds: [],
        diagnostics: {
          reason: 'quiet_hours',
          summary: 'newer quiet hours decision',
          eventCount: 2,
          eligibleEventCount: 2,
          quietHoursBlocked: true,
          recentCandidateCount: 0,
          recentIgnoredCount: 0,
        },
        createdAt: '2026-06-09T10:01:00.000Z',
      })
      await storage.proactiveDecisionLogs.save({
        id: 'decision_2_older',
        reason: 'no_day_events',
        candidateIds: [],
        diagnostics: {
          reason: 'no_day_events',
          summary: 'older no day events decision',
          eventCount: 0,
          eligibleEventCount: 0,
          quietHoursBlocked: false,
          recentCandidateCount: 0,
          recentIgnoredCount: 0,
        },
        createdAt: '2026-06-09T10:00:00.000Z',
      })
      storage.close()

      render(<App />)

      await waitFor(() => {
        expect(screen.getByText('reason').parentElement).toHaveTextContent('quiet_hours')
      })
      expect(screen.getByText('why now').parentElement).toHaveTextContent('newer quiet hours decision')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('restores proactive decision diagnostics from IndexedDB when no notification was shown', async () => {
    saveLocalRuntimeConfig({
      ai: { apiKey: '', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: true, startHour: 0, endHour: 23 } },
    })
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const user = userEvent.setup()
      const firstRender = render(<App />)

      await user.click(screen.getByRole('button', { name: '开发 tick' }))
      await waitFor(() => {
        expect(screen.getByText('why now').parentElement).toHaveTextContent('quiet hours blocked proactive contact')
      })
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()

      firstRender.unmount()
      render(<App />)

      await waitFor(() => {
        expect(screen.getByText('reason').parentElement).toHaveTextContent('quiet_hours')
      })
      expect(screen.getByText('why now').parentElement).toHaveTextContent('quiet hours blocked proactive contact')
      expect(screen.getByText('score factors').parentElement).toHaveTextContent('events')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('does not run the proactive scheduler automatically in no-key development mock mode', async () => {
    vi.useFakeTimers()
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })
    try {
      render(<App />)

      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(screen.getByLabelText('Her day')).toHaveTextContent('等待 AI 日程')
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('runs the proactive scheduler automatically after startup delay with real AI config', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    globalThis.fetch = vi.fn(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const systemPrompt = request.messages[0]?.content ?? ''
      if (systemPrompt.includes('Generate her day')) {
        return deepSeekJsonResponse({
          events: [activeWalkEvent({ title: '自动日程散步' })],
        })
      }

      if (systemPrompt.includes('Generate one short proactive teaser')) {
        return deepSeekJsonResponse({
          teaser: '自动调度觉得现在可以轻轻说一句。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        })
      }

      throw new Error('unexpected automatic scheduler request')
    })
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })
    try {
      render(<App />)

      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('scheduled')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(screen.getAllByText(/自动日程散步/).length).toBeGreaterThan(0)
      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('ran startup')
      expect(screen.getByText('why now').parentElement).toHaveTextContent('contactDesire')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('does not start an automatic scheduler AI request while a connection check is in flight', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolveConnectionCheck!: (response: Response) => void
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveConnectionCheck = resolve
        }),
    )
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      render(<App />)

      act(() => {
        screen.getByRole('button', { name: '测试 AI 连接' }).click()
      })
      expect(screen.getByText('AI 连接测试中')).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('skipped busy')

      await act(async () => {
        resolveConnectionCheck(
          deepSeekJsonResponse({
            text: 'AI connection ok',
            emotion: 'smile',
            voiceStyle: 'soft',
            motionHint: 'soft_talk',
            relationshipDeltaSuggestion: {},
            memoryCandidateHints: [],
          }),
        )
        await Promise.resolve()
        await Promise.resolve()
      })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('prevents runtime config switches while an automatic scheduler tick is in flight', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolvePlanning!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolvePlanning = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({
        teaser: '调度结束。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      }))
    })
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      render(<App />)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
      })

      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()
      expect(screen.getByRole('button', { name: '清除本地配置' })).toBeDisabled()

      await act(async () => {
        resolvePlanning(deepSeekJsonResponse({ events: [] }))
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(screen.getByRole('button', { name: '保存本地配置' })).not.toBeDisabled()
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('keeps local product reset available when the scheduler reuses a completed day pool', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return Promise.resolve(deepSeekJsonResponse({ events: [] }))
      }
      if (requestCount === 2) {
        return Promise.resolve(deepSeekJsonResponse({
          teaser: '手动 tick 结束。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }))
      }
      return Promise.resolve(deepSeekJsonResponse({
        teaser: '调度结束。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      }))
    })
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      render(<App />)

      await act(async () => {
        screen.getByRole('button', { name: '开发 tick' }).click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(screen.getByText('prompt').parentElement).toHaveTextContent('day_planning ok')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15 * 60 * 1000)
        await Promise.resolve()
      })

      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: '重置本地状态' })).not.toBeDisabled()

    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('prevents foreground chat while an automatic scheduler tick is in flight', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolvePlanning!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolvePlanning = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({
        teaser: '调度结束。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      }))
    })
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      render(<App />)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
      })

      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
      fireEvent.change(screen.getByLabelText('输入消息'), { target: { value: '调度中不要并发聊天' } })
      expect(screen.getByLabelText('输入消息')).toHaveValue('调度中不要并发聊天')

      const sendButton = screen.getByRole('button', { name: '发送' })
      expect(sendButton).toBeDisabled()

      act(() => {
        sendButton.click()
      })

      expect(globalThis.fetch).toHaveBeenCalledTimes(1)

      await act(async () => {
        resolvePlanning(deepSeekJsonResponse({ events: [] }))
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('re-enables runtime config switches after pausing during an in-flight scheduler tick', async () => {
    vi.useFakeTimers()
    saveLocalRuntimeConfig({
      ai: { apiKey: 'unit-test-ai-key', model: 'deepseek-v4-flash' },
      tts: { appId: '', token: '', voiceType: '', cluster: 'volcano_icl' },
      proactive: { quietHours: { enabled: false, startHour: 22, endHour: 7 } },
    })
    let resolvePlanning!: (response: Response) => void
    let requestCount = 0
    globalThis.fetch = vi.fn(() => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolvePlanning = resolve
        })
      }
      return Promise.resolve(deepSeekJsonResponse({
        teaser: '调度结束。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      }))
    })
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      render(<App />)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await Promise.resolve()
      })

      expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()

      act(() => {
        screen.getByRole('button', { name: '暂停自动调度' }).click()
      })

      expect(screen.getByRole('button', { name: '保存本地配置' })).toBeDisabled()

      await act(async () => {
        resolvePlanning(deepSeekJsonResponse({ events: [] }))
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(screen.getByRole('button', { name: '保存本地配置' })).not.toBeDisabled()
      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('keeps automatic scheduler paused after a manual development tick in no-key mode', async () => {
    const originalIndexedDB = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })

    try {
      const user = userEvent.setup()
      render(<App />)

      await user.click(screen.getByRole('button', { name: '开发 tick' }))
      expect(await screen.findAllByText(/傍晚散步/)).toHaveLength(6)
      expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
    }
  })

  it('keeps automatic scheduler paused after restoring proactive decisions in no-key mode', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.proactiveDecisionLogs.save({
        id: 'decision_restore_scheduler_cooldown',
        reason: 'no_day_events',
        candidateIds: [],
        diagnostics: {
          reason: 'no_day_events',
          summary: 'no day events available for proactive contact',
          eventCount: 0,
          eligibleEventCount: 0,
          quietHoursBlocked: false,
          recentCandidateCount: 0,
          recentIgnoredCount: 0,
        },
        createdAt: '2026-06-09T16:55:00.000Z',
      })
      storage.close()

      render(<App />)

      await waitFor(() => {
        expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')
      })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('keeps automatic scheduler paused after local product state is reset in no-key mode', async () => {
    const originalIndexedDB = globalThis.indexedDB
    const originalIDBKeyRange = globalThis.IDBKeyRange
    Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true })
    Object.defineProperty(globalThis, 'IDBKeyRange', { value: FakeIDBKeyRange, configurable: true })

    try {
      const storage = new DexieStorageAdapter()
      await storage.proactiveDecisionLogs.save({
        id: 'decision_reset_scheduler_cooldown',
        reason: 'no_day_events',
        candidateIds: [],
        diagnostics: {
          reason: 'no_day_events',
          summary: 'no day events available for proactive contact',
          eventCount: 0,
          eligibleEventCount: 0,
          quietHoursBlocked: false,
          recentCandidateCount: 0,
          recentIgnoredCount: 0,
        },
        createdAt: '2026-06-09T16:55:00.000Z',
      })
      storage.close()
      const user = userEvent.setup()

      render(<App />)
      await waitFor(() => {
        expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')
      })

      await user.click(screen.getByRole('button', { name: '重置本地状态' }))

      await waitFor(() => {
        expect(screen.getByText('scheduler').parentElement).toHaveTextContent('paused development mock')
      })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIndexedDB, configurable: true })
      Object.defineProperty(globalThis, 'IDBKeyRange', { value: originalIDBKeyRange, configurable: true })
    }
  })

  it('saves quiet-hours settings and blocks proactive contact during that window', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByLabelText('启用静默时段'))
    await user.clear(screen.getByLabelText('静默开始小时'))
    await user.type(screen.getByLabelText('静默开始小时'), '0')
    await user.clear(screen.getByLabelText('静默结束小时'))
    await user.type(screen.getByLabelText('静默结束小时'), '23')
    await user.click(screen.getByRole('button', { name: '保存本地配置' }))

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    expect(await screen.findByText('why now')).toBeInTheDocument()
    expect(screen.getByText('why now').parentElement).toHaveTextContent('quiet hours blocked proactive contact')
    expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
  })

  it('surfaces shown proactive candidates as an in-app notification that opens the proactive session', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    const notification = await screen.findByLabelText('App 内通知')
    expect(notification).toHaveTextContent('海子姐')
    expect(notification).toHaveTextContent('傍晚有点想和你说说话')
    expect(notification).toHaveTextContent('傍晚散步')
    expect(notification).toHaveTextContent('event_contact_desire')

    await user.click(screen.getByRole('button', { name: '打开通知' }))

    expect(await screen.findAllByText(/我刚走到河边/)).toHaveLength(2)
    expect(screen.getByRole('button', { name: '陪她聊聊' })).toBeInTheDocument()
    expect(screen.getByText('presentation').parentElement).toHaveTextContent('idle / skipped')
    const sessions = within(screen.getByLabelText('Proactive sessions'))
    expect(sessions.getByText('一段傍晚散步笔记')).toBeInTheDocument()

    await user.click(sessions.getByRole('button', { name: '打开媒体：一段傍晚散步笔记' }))
    const mediaPreview = await screen.findByLabelText('媒体预览')
    expect(mediaPreview).toHaveTextContent('一段傍晚散步笔记')
    expect(mediaPreview).toHaveTextContent('text')

    await user.click(within(mediaPreview).getByRole('button', { name: '关闭媒体' }))
    await waitFor(() => {
      expect(screen.queryByLabelText('媒体预览')).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: '陪她聊聊' }))
    const conversation = within(screen.getByLabelText('Conversation'))
    expect(await conversation.findByText('陪她聊聊')).toBeInTheDocument()
    expect(await conversation.findByText(/慢慢待一会儿/)).toBeInTheDocument()
    await waitFor(() => {
      expect(sessions.getByRole('button', { name: '陪她聊聊' })).toBeDisabled()
    })
    expect(screen.getByText('relationship').parentElement).toHaveTextContent('affection 11, trust 9')
    expect(notification).toHaveTextContent('opened')
  })

  it('lets the user dismiss an in-app notification and suppresses that event on the next tick', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    const notification = await screen.findByLabelText('App 内通知')

    await user.click(within(notification).getByRole('button', { name: '忽略通知' }))

    await waitFor(() => {
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: '开发 tick' }))

    await waitFor(() => {
      expect(screen.queryByLabelText('App 内通知')).not.toBeInTheDocument()
    })
    expect(screen.getByText('reason').parentElement).toHaveTextContent('recently_dismissed_event')
    expect(screen.getByText('why now').parentElement).toHaveTextContent(
      'recently dismissed event blocked proactive contact',
    )
  })

  it('keeps free text inside the opened proactive session context', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开通知' }))

    await user.type(screen.getByLabelText('输入消息'), '我想自己回一句')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const conversation = within(screen.getByLabelText('Conversation'))
    expect(await conversation.findByText('我想自己回一句')).toBeInTheDocument()
    expect(await conversation.findByText(/这句我收下了/)).toBeInTheDocument()
    expect(screen.getByText('relationship').parentElement).toHaveTextContent('affection 12, trust 10')
  })

  it('shows which context the composer will send into', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByLabelText('Composer context')).toHaveTextContent('普通聊天')

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开通知' }))

    expect(screen.getByLabelText('Composer context')).toHaveTextContent('正在回复主动会话：傍晚散步')

    await user.click(screen.getByRole('button', { name: '结束主动会话' }))
    expect(screen.getByLabelText('Proactive sessions')).toHaveTextContent('ended')
    expect(screen.getByLabelText('Composer context')).toHaveTextContent('普通聊天')
  })

  it('returns the composer to ordinary chat after ending the proactive session', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '开发 tick' }))
    await user.click(await screen.findByRole('button', { name: '打开通知' }))

    await user.click(screen.getByRole('button', { name: '结束主动会话' }))
    expect(screen.getByLabelText('Proactive sessions')).toHaveTextContent('ended')

    await user.type(screen.getByLabelText('输入消息'), '今天有点累')
    await user.click(screen.getByRole('button', { name: '发送' }))

    const conversation = within(screen.getByLabelText('Conversation'))
    expect(await conversation.findByText('今天有点累')).toBeInTheDocument()
    expect(await conversation.findByText(/慢慢待一会儿/)).toBeInTheDocument()
  })
})

function deepSeekJsonResponse(payload: unknown): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(payload) } }],
    }),
    { status: 200 },
  )
}

function activeWalkEvent(overrides: Partial<HerDayEvent> = {}): HerDayEvent {
  return {
    id: 'event_walk_1',
    title: '夜里散步',
    summary: '她夜里散步时想和用户说话。',
    timeWindow: {
      start: '2000-01-01T00:00:00.000Z',
      end: '2100-01-01T00:00:00.000Z',
    },
    mood: 'gentle',
    tags: ['walk'],
    contactDesire: 0.9,
    interruptionRisk: 0.1,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
    ...overrides,
  }
}

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: 'mem_1',
    kind: 'fact',
    summary: '用户最近提到一件事',
    evidenceMessageIds: [],
    confidence: 0.8,
    createdAt: '2026-06-09T09:00:00.000Z',
    ...overrides,
  }
}
