import { describe, expect, it, vi } from 'vitest'

import type { AIClient } from '../../src/ai/AIClient'
import { DeepSeekClient } from '../../src/ai/DeepSeekClient'
import { LocalBrain } from '../../src/brain/LocalBrain'
import { FallbackLive2DController } from '../../src/live2d/FallbackLive2DController'
import { NullTTSAdapter } from '../../src/presentation/NullTTSAdapter'
import { PresentationOrchestrator } from '../../src/presentation/PresentationOrchestrator'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

describe('LocalBrain core loop', () => {
  it('receives a user message, calls AI for reply, extracts memories, saves prompt logs, and updates relationship through policy', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        return {
          text: '那今天就别太勉强自己，我在这里陪你慢一点。',
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 4, trust: 9 },
          memoryCandidateHints: [],
        }
      },
      async extractMemories(input) {
        expect(input.systemPrompt).toContain('Extract durable user memories')
        expect(input.messages.map((message) => message.content).join('\n')).toContain('今天有点累')
        return {
          memories: [
            {
              kind: 'fact',
              summary: '用户今天说自己有点累',
              confidence: 0.86,
            },
          ],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const reply = await brain.receiveUserMessage({
      text: '今天有点累',
      now: '2026-06-09T08:00:00.000Z',
    })

    expect(reply.text).toContain('慢一点')
    const messages = await storage.messages.list()
    const userMessage = messages.find((message) => message.role === 'user' && message.source === 'chat')
    expect(messages).toHaveLength(2)
    expect(await storage.memories.list()).toMatchObject([{ summary: '用户今天说自己有点累' }])
    expect(await storage.replyPresentations.list()).toMatchObject([
      { messageId: reply.id, voice: { provider: 'null', status: 'skipped' } },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([
      {
        kind: 'reply',
        status: 'ok',
        request: expect.objectContaining({ source: 'chat', userMessageId: userMessage?.id }),
      },
      { kind: 'memory_extraction', status: 'ok' },
    ])
    expect(await storage.relationship.get()).toMatchObject({
      affection: 14,
      trust: 11,
      stage: 'stranger',
    })
  })

  it('extracts new memories only from the current user evidence instead of reply or scenario context', async () => {
    const storage = new InMemoryStorageAdapter()
    let extractionPayload = ''
    const ai: AIClient = {
      async generateReply() {
        return {
          text: '那先不要追着大家跑。你可以先停一下，我陪你把脚边这一小步看清楚。',
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }
      },
      async extractMemories(input) {
        extractionPayload = input.messages.map((message) => message.content).join('\n')
        return {
          memories: [
            {
              kind: 'fact',
              summary: '用户明天有重要的面试',
              confidence: 0.9,
            },
          ],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.receiveUserMessage({
      text: '感觉大家都在往前走，只有我一直停在原地。',
      now: '2026-06-10T08:00:00.000Z',
    })

    expect(extractionPayload).toContain('感觉大家都在往前走，只有我一直停在原地。')
    expect(extractionPayload).not.toContain('先不要追着大家跑')
    expect(extractionPayload).not.toContain('明天面试')
    expect(await storage.memories.list()).toEqual([])
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'reply', status: 'ok' },
      {
        kind: 'memory_extraction',
        status: 'ok',
        request: {
          evidenceMessageIds: [expect.stringMatching(/^msg_/)],
        },
      },
    ])
  })

  it('records real elapsed durations on reply and memory extraction prompt logs', async () => {
    const originalPerformance = globalThis.performance
    const now = vi.fn()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(137)
      .mockReturnValueOnce(200)
      .mockReturnValueOnce(263)
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: { now },
    })

    try {
      const storage = new InMemoryStorageAdapter()
      const ai: AIClient = {
        async generateReply() {
          return {
            text: '我听到了。',
            emotion: 'smile',
            voiceStyle: 'soft',
            motionHint: 'soft_talk',
            relationshipDeltaSuggestion: {},
            memoryCandidateHints: [],
          }
        },
        async extractMemories() {
          return { memories: [] }
        },
        async planHerDay() {
          return { events: [] }
        },
        async generateProactiveTeaser() {
          throw new Error('not needed')
        },
        async generateProactiveSession() {
          throw new Error('not needed')
        },
        async generateFeedPost() {
          throw new Error('not needed')
        },
        async generateFeedBackflow() {
          throw new Error('not needed')
        },
      }
      const brain = new LocalBrain({ storage, ai })

      await brain.receiveUserMessage({
        text: '今天有点累',
        now: '2026-06-09T08:00:00.000Z',
      })

      expect(await storage.promptLogs.list()).toMatchObject([
        { kind: 'reply', status: 'ok', durationMs: 37 },
        { kind: 'memory_extraction', status: 'ok', durationMs: 63 },
      ])
    } finally {
      Object.defineProperty(globalThis, 'performance', {
        configurable: true,
        value: originalPerformance,
      })
    }
  })

  it('rejects blank ordinary chat input before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.receiveUserMessage({
        text: ' \n\t ',
        now: '2026-06-09T08:01:00.000Z',
      }),
    ).rejects.toThrow('Message text cannot be empty')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.relationship.get()).toBeUndefined()
  })

  it('forgets a memory through the core brain and removes every local reference without calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let aiCalls = 0
    const ai: AIClient = {
      async generateReply() {
        aiCalls += 1
        throw new Error('not needed')
      },
      async planHerDay() {
        aiCalls += 1
        throw new Error('not needed')
      },
      async generateProactiveTeaser() {
        aiCalls += 1
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        aiCalls += 1
        throw new Error('not needed')
      },
      async generateFeedPost() {
        aiCalls += 1
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        aiCalls += 1
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await storage.memories.save({
      id: 'mem_sleep',
      kind: 'habit',
      summary: '用户睡前喜欢听雨声',
      evidenceMessageIds: ['msg_user', 'msg_reply'],
      confidence: 0.82,
      createdAt: '2026-06-09T08:00:00.000Z',
    })
    await storage.memories.save({
      id: 'mem_coffee',
      kind: 'preference',
      summary: '用户喜欢浅烘咖啡',
      evidenceMessageIds: ['msg_other'],
      confidence: 0.7,
      createdAt: '2026-06-09T08:05:00.000Z',
    })
    await storage.messages.save({
      id: 'msg_user',
      role: 'user',
      source: 'chat',
      text: '睡前想听雨声',
      createdAt: '2026-06-09T08:01:00.000Z',
      relatedMemoryIds: ['mem_sleep', 'mem_coffee'],
    })
    await storage.messages.save({
      id: 'msg_reply',
      role: 'heroine',
      source: 'chat',
      text: '那我陪你把音量调轻一点。',
      createdAt: '2026-06-09T08:02:00.000Z',
      relatedMemoryIds: ['mem_sleep'],
    })
    await storage.herDayEvents.save({
      id: 'event_rain',
      title: '睡前雨声',
      summary: '她晚上想分享一段雨声。',
      timeWindow: {
        start: '2026-06-09T21:00:00.000Z',
        end: '2026-06-09T22:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['sleep'],
      contactDesire: 0.8,
      interruptionRisk: 0.2,
      memoryAnchors: ['mem_sleep', 'mem_coffee'],
      mediaIntents: [],
      status: 'planned',
    })
    await storage.proactiveSessions.save({
      id: 'session_rain',
      candidateId: 'candidate_rain',
      eventId: 'event_rain',
      status: 'active',
      openingMessages: [
        {
          id: 'msg_opening',
          role: 'heroine',
          source: 'proactive',
          text: '我找到一段很轻的雨声。',
          createdAt: '2026-06-09T21:00:00.000Z',
          relatedEventId: 'event_rain',
          relatedMemoryIds: ['mem_sleep', 'mem_coffee'],
        },
      ],
      choices: [],
      media: [],
      expressionHints: [],
      voiceStyleHints: [],
      createdAt: '2026-06-09T21:00:00.000Z',
    })

    await brain.forgetMemory({ memoryId: 'mem_sleep' })

    expect(aiCalls).toBe(0)
    expect(await storage.memories.get('mem_sleep')).toBeUndefined()
    expect(await storage.memories.get('mem_coffee')).toMatchObject({ summary: '用户喜欢浅烘咖啡' })
    expect(await storage.messages.get('msg_user')).toMatchObject({ relatedMemoryIds: ['mem_coffee'] })
    expect(await storage.messages.get('msg_reply')).toMatchObject({ relatedMemoryIds: [] })
    expect(await storage.herDayEvents.get('event_rain')).toMatchObject({ memoryAnchors: ['mem_coffee'] })
    expect(await storage.proactiveSessions.get('session_rain')).toMatchObject({
      openingMessages: [{ relatedMemoryIds: ['mem_coffee'] }],
    })
    expect(await storage.promptLogs.list()).toEqual([])
  })

  it('keeps the chat usable, saves a fallback reply, and records a prompt error when AI reply fails', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('upstream timeout')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const reply = await brain.receiveUserMessage({
      text: '你还在吗？',
      now: '2026-06-09T08:05:00.000Z',
    })

    expect(reply).toMatchObject({
      role: 'heroine',
      source: 'chat',
      text: expect.stringContaining('连接'),
    })
    expect(await storage.messages.list()).toHaveLength(2)
    expect(await storage.memories.list()).toHaveLength(0)
    expect(await storage.replyPresentations.list()).toMatchObject([
      { messageId: reply.id, voice: { provider: 'null', status: 'skipped' } },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'reply', status: 'error', error: expect.stringContaining('upstream timeout') },
    ])
  })

  it('keeps provider request ids in prompt logs when real reply AI HTTP calls fail', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai = new DeepSeekClient({
      apiKey: 'unit-test-key',
      providerLabel: 'Ark',
      maxRetries: 0,
      fetcher: async () =>
        new Response(JSON.stringify({ error: { message: 'model not found' } }), {
          status: 400,
          headers: {
            'content-type': 'application/json',
            'x-request-id': 'request_core_123',
          },
        }),
    })
    const brain = new LocalBrain({ storage, ai })

    await brain.receiveUserMessage({
      text: '你还在吗？',
      now: '2026-06-09T08:05:00.000Z',
    })

    expect(await storage.promptLogs.list()).toMatchObject([
      {
        kind: 'reply',
        status: 'error',
        requestId: 'request_core_123',
        error: expect.stringContaining('request id request_core_123'),
      },
    ])
  })

  it('keeps the reply visible and logs memory extraction errors when extraction fails', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        return {
          text: '那今天就别太勉强自己。',
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async extractMemories() {
        throw new Error('memory extractor overloaded')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const reply = await brain.receiveUserMessage({
      text: '今天有点累',
      now: '2026-06-09T08:20:00.000Z',
    })

    expect(reply.text).toContain('别太勉强')
    expect(await storage.messages.list()).toHaveLength(2)
    expect(await storage.memories.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'reply', status: 'ok' },
      {
        kind: 'memory_extraction',
        status: 'error',
        error: expect.stringContaining('memory extractor overloaded'),
      },
    ])
  })

  it('merges repeated extracted memories instead of creating duplicate long-term memory rows', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.memories.save({
      id: 'mem_existing_rain',
      kind: 'preference',
      summary: '用户喜欢雨天散步',
      evidenceMessageIds: ['msg_old_rain'],
      confidence: 0.62,
      createdAt: '2026-06-08T20:00:00.000Z',
    })
    const ai: AIClient = {
      async generateReply() {
        return {
          text: '雨天散步这件事，我记得很清楚。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { trust: 1 },
          memoryCandidateHints: [],
        }
      },
      async extractMemories() {
        return {
          memories: [
            {
              kind: 'preference',
              summary: '用户喜欢雨天散步',
              confidence: 0.91,
            },
          ],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const reply = await brain.receiveUserMessage({
      text: '我还是喜欢雨天散步。',
      now: '2026-06-09T08:30:00.000Z',
    })
    const userEvidenceIds = (await storage.messages.list())
      .filter((message) => message.role === 'user')
      .map((message) => message.id)

    expect(await storage.memories.list()).toEqual([
      expect.objectContaining({
        id: 'mem_existing_rain',
        kind: 'preference',
        summary: '用户喜欢雨天散步',
        confidence: 0.91,
        evidenceMessageIds: ['msg_old_rain', ...userEvidenceIds],
        lastUsedAt: '2026-06-09T08:30:00.000Z',
      }),
    ])
    expect(reply.relatedMemoryIds).toEqual(['mem_existing_rain'])
  })

  it('passes long-term memories and her current day events into ordinary reply context', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.memories.save({
      id: 'mem_sleep',
      kind: 'habit',
      summary: '用户最近睡得很晚，早上容易没精神',
      evidenceMessageIds: ['msg_old'],
      confidence: 0.76,
      createdAt: '2026-06-08T23:10:00.000Z',
    })
    await storage.herDayEvents.save({
      id: 'event_library_1',
      title: '午后图书馆',
      summary: '她今天午后会在图书馆整理笔记。',
      timeWindow: {
        start: '2026-06-09T13:00:00.000Z',
        end: '2026-06-09T15:00:00.000Z',
      },
      mood: 'focused',
      tags: ['study'],
      contactDesire: 0.4,
      interruptionRisk: 0.35,
      memoryAnchors: ['mem_sleep'],
      mediaIntents: [{ kind: 'note', description: '一页整理好的笔记' }],
      status: 'active',
    })

    let replyContext = ''
    const ai: AIClient = {
      async generateReply(input) {
        replyContext = input.messages.map((message) => message.content).join('\n')
        return {
          text: '我记得你昨晚又睡得有点晚，先慢慢醒过来。',
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { trust: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.receiveUserMessage({
      text: '早上有点没精神',
      now: '2026-06-09T08:05:00.000Z',
    })

    expect(replyContext).toContain('用户最近睡得很晚')
    expect(replyContext).toContain('午后图书馆')
    expect(replyContext).toContain('2026-06-09T08:05:00.000Z')
    expect(replyContext).toContain('relationship')
  })

  it('passes explicit JSON output contracts to the model for reply and day planning calls', async () => {
    const storage = new InMemoryStorageAdapter()
    const prompts: string[] = []
    const ai: AIClient = {
      async generateReply(input) {
        prompts.push(input.systemPrompt)
        return {
          text: '我会按格式好好说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }
      },
      async planHerDay(input) {
        prompts.push(input.systemPrompt)
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.receiveUserMessage({
      text: '测试一下',
      now: '2026-06-09T09:00:00.000Z',
    })
    await brain.tick({ now: '2026-06-09T09:05:00.000Z' })

    expect(prompts[0]).toContain('"relationshipDeltaSuggestion":{"affection":0,"trust":0,"familiarity":0}')
    expect(prompts[0]).toContain('"emotion":"neutral|smile|shy|concerned|sad|playful"')
    expect(prompts[1]).toContain('"events"')
    expect(prompts[1]).toContain('"contactDesire":0.8')
  })

  it('plans her day with memory and recent conversation context instead of an empty route prompt', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.messages.save({
      id: 'msg_recent_user',
      role: 'user',
      source: 'chat',
      text: '我焦虑的时候会想吃点甜的',
      createdAt: '2026-06-09T08:30:00.000Z',
    })
    await storage.messages.save({
      id: 'msg_recent_heroine',
      role: 'heroine',
      source: 'chat',
      text: '那我以后会记得，别让你一个人硬扛。',
      createdAt: '2026-06-09T08:31:00.000Z',
    })
    await storage.memories.save({
      id: 'mem_stress_sweets',
      kind: 'preference',
      summary: '用户焦虑时喜欢甜食',
      evidenceMessageIds: ['msg_recent_user'],
      confidence: 0.82,
      createdAt: '2026-06-09T08:32:00.000Z',
    })

    let planningContext = ''
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay(input) {
        planningContext = input.messages.map((message) => message.content).join('\n')
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.tick({ now: '2026-06-09T09:05:00.000Z' })

    expect(planningContext).toContain('用户焦虑时喜欢甜食')
    expect(planningContext).toContain('我焦虑的时候会想吃点甜的')
    expect(planningContext).toContain('relationship')
  })

  it('plans her day with AI and lets ProactiveEngine create candidates from arbitrary events', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_1',
              title: '傍晚散步',
              summary: '她想在傍晚出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.9,
              interruptionRisk: 0.15,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '傍晚有点想和你说说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    const storedDayEvents = await storage.herDayEvents.list()
    expect(storedDayEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'event_walk_1' }),
    ]))
    expect(storedDayEvents[0]?.timeWindow.start).toBe('2026-06-09T00:00:00.000Z')
    expect(storedDayEvents.at(-1)?.timeWindow.end).toBe('2026-06-10T00:00:00.000Z')
    expect(await storage.proactiveCandidates.list()).toMatchObject([
      {
        eventId: 'event_walk_1',
        reason: 'event_contact_desire',
        teaser: '傍晚有点想和你说说话。',
        status: 'shown',
      },
    ])
    expect(result.bestCandidate?.eventId).toBe('event_walk_1')
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'day_planning', status: 'ok' },
      { kind: 'proactive_teaser', status: 'ok' },
    ])
  })

  it('does not log a shown proactive teaser action when teaser generation fails', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_1',
              title: '傍晚散步',
              summary: '她想在傍晚出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.9,
              interruptionRisk: 0.15,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('proactive teaser model overloaded')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result.reason).toBe('candidate_ready')
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_walk_1',
      status: 'candidate',
    })
    expect(await storage.proactiveCandidates.list()).toMatchObject([
      {
        eventId: 'event_walk_1',
        status: 'candidate',
      },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'day_planning', status: 'ok' },
      {
        kind: 'proactive_teaser',
        status: 'error',
        error: expect.stringContaining('proactive teaser model overloaded'),
      },
    ])
    expect(await storage.actionDecisionLogs.list()).toMatchObject([
      {
        phase: 'proactive_tick',
        action: 'no_action',
        toolName: 'no_action',
        reason: '主动候选还没有可展示提示，未向用户展示。',
      },
    ])
  })

  it('does not log a new proactive teaser action when a later tick reuses an already opened candidate', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_walk_opened',
      eventId: 'event_walk_opened',
      score: 0.9,
      reason: 'event_contact_desire',
      risk: 0.1,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:50:00.000Z',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_opened',
              title: '傍晚散步',
              summary: '她想在傍晚出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 1,
              interruptionRisk: 0,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('should reuse opened candidate teaser, not generate a new one')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result.bestCandidate).toMatchObject({
      id: 'candidate_walk_opened',
      eventId: 'event_walk_opened',
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
    })
    expect(await storage.actionDecisionLogs.list()).toMatchObject([
      {
        phase: 'proactive_tick',
        action: 'no_action',
        toolName: 'no_action',
        reason: '主动候选已经打开，未重复展示主动提示。',
      },
    ])
  })

  it('filters AI day planning events to the current planning day before saving and proactive evaluation', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_today_walk',
              title: '当天傍晚散步',
              summary: '她今天傍晚想出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.9,
              interruptionRisk: 0.15,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
            {
              id: 'event_tomorrow_walk',
              title: '明天傍晚散步',
              summary: '这件事属于明天，不能污染今天的主动池。',
              timeWindow: {
                start: '2026-06-10T16:30:00.000Z',
                end: '2026-06-10T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.95,
              interruptionRisk: 0.05,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
            {
              id: 'event_yesterday_walk',
              title: '昨天傍晚散步',
              summary: '这件事属于昨天，不能重新混进今天。',
              timeWindow: {
                start: '2026-06-08T16:30:00.000Z',
                end: '2026-06-08T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.95,
              interruptionRisk: 0.05,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '今天傍晚有点想和你说说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    const storedEventIds = (await storage.herDayEvents.list()).map((event) => event.id)
    expect(storedEventIds).toContain('event_today_walk')
    expect(storedEventIds).not.toEqual(expect.arrayContaining(['event_yesterday_walk', 'event_tomorrow_walk']))
    expect(result.diagnostics).toMatchObject({
      eventCount: expect.any(Number),
      eligibleEventCount: expect.any(Number),
    })
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_today_walk',
      teaser: '今天傍晚有点想和你说说话。',
      status: 'shown',
    })
    expect(await storage.proactiveCandidates.list()).toMatchObject([
      {
        eventId: 'event_today_walk',
        teaser: '今天傍晚有点想和你说说话。',
        status: 'shown',
      },
    ])
  })

  it('reuses same-day live day events on later ticks instead of asking AI to re-plan every time', async () => {
    const storage = new InMemoryStorageAdapter()
    let planCalls = 0
    let teaserCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        planCalls += 1
        return {
          events: [
            {
              id: 'event_walk_reuse',
              title: '傍晚散步',
              summary: '她傍晚想出去走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.86,
              interruptionRisk: 0.18,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        teaserCalls += 1
        return {
          teaser: '傍晚有点想和你说说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.tick({ now: '2026-06-09T16:55:00.000Z' })
    const second = await brain.tick({ now: '2026-06-09T17:05:00.000Z' })

    expect(planCalls).toBe(1)
    expect(teaserCalls).toBe(1)
    expect(second.bestCandidate).toMatchObject({ eventId: 'event_walk_reuse' })
    expect((await storage.promptLogs.list()).filter((log) => log.kind === 'day_planning')).toHaveLength(1)
    const actionLogs = await storage.actionDecisionLogs.list()
    const teaserShowLogs = actionLogs.filter(
      (log) =>
        log.phase === 'proactive_tick' &&
        log.action === 'show_proactive_teaser' &&
        log.targetIds.includes('event_walk_reuse'),
    )
    expect(teaserShowLogs).toHaveLength(1)
    expect(actionLogs.at(-1)).toMatchObject({
      phase: 'proactive_tick',
      action: 'no_action',
      toolName: 'no_action',
      reason: '主动候选已经展示，未重复展示主动提示。',
    })
    expect(actionLogs.at(-1)?.targetIds).toContain('event_walk_reuse')
  })

  it('lets an upcoming planned day event become a proactive candidate before it starts', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_exam_1',
              title: '晚间小测',
              summary: '她二十五分钟后要去参加小测。',
              timeWindow: {
                start: '2026-06-09T17:20:00.000Z',
                end: '2026-06-09T18:10:00.000Z',
              },
              mood: 'nervous',
              tags: ['exam'],
              contactDesire: 0.84,
              interruptionRisk: 0.18,
              memoryAnchors: ['memory_exam'],
              mediaIntents: [{ kind: 'note', description: '考前最后一页错题' }],
              status: 'planned',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '我等下要去小测了，突然有点想听你说一句加油。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result.reason).toBe('candidate_ready')
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_exam_1',
      why: {
        eventStatus: 'planned',
        eventTitle: '晚间小测',
      },
    })
    expect(await storage.proactiveCandidates.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        eventId: 'event_exam_1',
        teaser: '我等下要去小测了，突然有点想听你说一句加油。',
        status: 'shown',
      }),
    ]))
  })

  it('keeps existing valid day events in the proactive pool when the new AI plan is empty', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_existing_library',
      title: '图书馆自习',
      summary: '她已经计划好这个时间在图书馆整理笔记。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'focused',
      tags: ['study'],
      contactDesire: 0.82,
      interruptionRisk: 0.18,
      memoryAnchors: ['memory_exam'],
      mediaIntents: [{ kind: 'note', description: '一页整理好的笔记' }],
      status: 'active',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '我还在图书馆，突然想问问你那边安静吗。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result.reason).toBe('candidate_ready')
    expect(result.bestCandidate).toMatchObject({
      eventId: 'event_existing_library',
      teaser: '我还在图书馆，突然想问问你那边安静吗。',
      status: 'shown',
    })
    expect(result.diagnostics).toMatchObject({
      eventCount: expect.any(Number),
      eligibleEventCount: expect.any(Number),
    })
  })

  it('blocks proactive contact during configured quiet hours before asking AI for a teaser', async () => {
    const storage = new InMemoryStorageAdapter()
    let teaserCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_night_1',
              title: '夜里想说话',
              summary: '她夜里有点想和用户说话。',
              timeWindow: {
                start: '2026-06-09T15:00:00.000Z',
                end: '2026-06-09T16:30:00.000Z',
              },
              mood: 'gentle',
              tags: ['night'],
              contactDesire: 0.95,
              interruptionRisk: 0.05,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        teaserCalls += 1
        return {
          teaser: '夜里想和你说一句。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({
      storage,
      ai,
      proactivePolicy: { quietHours: { enabled: true, startHour: 22, endHour: 7 } },
    })

    const result = await brain.tick({ now: '2026-06-09T15:30:00.000Z' })

    expect(result.reason).toBe('quiet_hours')
    expect(result.diagnostics).toMatchObject({ quietHoursBlocked: true, eligibleEventCount: 1 })
    expect(teaserCalls).toBe(0)
    expect(await storage.proactiveCandidates.list()).toHaveLength(0)
  })

  it('scores proactive candidates with recent contact and ignored history from storage', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_old',
      eventId: 'event_old',
      score: 0.6,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'shown',
      createdAt: '2026-06-09T08:00:00.000Z',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_recent_shown',
      eventId: 'event_recent_shown',
      score: 0.6,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'shown',
      createdAt: '2026-06-09T16:30:00.000Z',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_recent_dismissed',
      eventId: 'event_recent_dismissed',
      score: 0.6,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'dismissed',
      createdAt: '2026-06-09T16:40:00.000Z',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_1',
              title: '傍晚散步',
              summary: '她想在傍晚出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.86,
              interruptionRisk: 0.1,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '傍晚有点想和你说说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result.diagnostics).toMatchObject({
      recentCandidateCount: 2,
      recentIgnoredCount: 1,
    })
    expect(result.bestCandidate?.why).toMatchObject({
      cooldownPenalty: 0.24,
      ignoredPenalty: 0.18,
    })
  })

  it('dismisses a proactive candidate with action time so later ticks count it as recent ignored history', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_old_shown',
      eventId: 'event_old',
      score: 0.6,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'shown',
      createdAt: '2026-06-09T08:00:00.000Z',
    })
    await storage.herDayEvents.save({
      id: 'event_old',
      title: '午后闲聊',
      summary: '她午后有点想和你说话。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['chat'],
      contactDesire: 0.8,
      interruptionRisk: 0.1,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_1',
              title: '傍晚散步',
              summary: '她想在傍晚出门走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.86,
              interruptionRisk: 0.1,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        return {
          teaser: '傍晚有点想和你说说话。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        }
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const dismissed = await brain.dismissProactiveCandidate({
      candidateId: 'candidate_old_shown',
      now: '2026-06-09T16:40:00.000Z',
    })
    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(dismissed).toMatchObject({
      id: 'candidate_old_shown',
      status: 'dismissed',
      dismissedAt: '2026-06-09T16:40:00.000Z',
    })
    expect(result.diagnostics).toMatchObject({
      recentCandidateCount: 0,
      recentIgnoredCount: 1,
    })
    expect(result.bestCandidate?.why).toMatchObject({
      cooldownPenalty: 0,
      ignoredPenalty: 0.18,
    })
  })

  it('ignores stale dismiss actions after a proactive candidate has already been opened', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_opened',
      eventId: 'event_opened',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:40:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const result = await brain.dismissProactiveCandidate({
      candidateId: 'candidate_opened',
      now: '2026-06-09T16:55:00.000Z',
    })

    expect(result).toMatchObject({
      id: 'candidate_opened',
      status: 'opened',
    })
    expect(result).not.toHaveProperty('dismissedAt')
    expect(await storage.proactiveCandidates.get('candidate_opened')).toMatchObject({
      status: 'opened',
    })
    expect(await storage.proactiveCandidates.get('candidate_opened')).not.toHaveProperty('dismissedAt')
  })

  it('expires stale dismiss actions for shown proactive candidates whose day event is already done', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_done_for_candidate_dismiss',
      title: '傍晚散步',
      summary: '她已经散步回来了。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'done',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_done_for_dismiss',
      eventId: 'event_done_for_candidate_dismiss',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:40:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const result = await brain.dismissProactiveCandidate({
      candidateId: 'candidate_done_for_dismiss',
      now: '2026-06-09T18:30:00.000Z',
    })

    expect(result).toMatchObject({
      id: 'candidate_done_for_dismiss',
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(result).not.toHaveProperty('dismissedAt')
    expect(await storage.proactiveCandidates.get('candidate_done_for_dismiss')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_done_for_dismiss')).not.toHaveProperty('dismissedAt')
  })

  it('expires stale dismiss actions for proactive candidates whose day event is missing', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_missing_event_for_dismiss',
      eventId: 'event_missing_for_candidate_dismiss',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '刚刚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:40:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const result = await brain.dismissProactiveCandidate({
      candidateId: 'candidate_missing_event_for_dismiss',
      now: '2026-06-09T18:30:00.000Z',
    })

    expect(result).toMatchObject({
      id: 'candidate_missing_event_for_dismiss',
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(result).not.toHaveProperty('dismissedAt')
    expect(await storage.proactiveCandidates.get('candidate_missing_event_for_dismiss')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_missing_event_for_dismiss')).not.toHaveProperty('dismissedAt')
  })

  it('keeps the first dismissedAt when duplicate dismiss actions arrive for the same candidate', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_dismissed_once',
      eventId: 'event_dismissed_once',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'dismissed',
      createdAt: '2026-06-09T16:40:00.000Z',
      dismissedAt: '2026-06-09T16:45:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const result = await brain.dismissProactiveCandidate({
      candidateId: 'candidate_dismissed_once',
      now: '2026-06-09T16:55:00.000Z',
    })

    expect(result).toMatchObject({
      id: 'candidate_dismissed_once',
      status: 'dismissed',
      dismissedAt: '2026-06-09T16:45:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_dismissed_once')).toMatchObject({
      status: 'dismissed',
      dismissedAt: '2026-06-09T16:45:00.000Z',
    })
  })

  it('ends active proactive sessions when their day event is dismissed', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_dismiss_active_session',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_dismiss_active_session',
      eventId: 'event_dismiss_active_session',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_dismiss_active_event',
      candidateId: 'candidate_dismiss_active_session',
      eventId: 'event_dismiss_active_session',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    await brain.dismissHerDayEvent({
      eventId: 'event_dismiss_active_session',
      now: '2026-06-09T16:57:00.000Z',
    })

    expect(await storage.herDayEvents.get('event_dismiss_active_session')).toMatchObject({
      status: 'dismissed',
    })
    expect(await storage.proactiveSessions.get('session_dismiss_active_event')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_dismiss_active_session')).toMatchObject({
      status: 'dismissed',
      dismissedAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('keeps a completed day event done when a stale dismiss action arrives while expiring its active proactive state', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_done_stale_dismiss',
      title: '傍晚散步',
      summary: '她已经散步回来了。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'done',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_done_stale_dismiss',
      eventId: 'event_done_stale_dismiss',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_done_stale_dismiss',
      candidateId: 'candidate_done_stale_dismiss',
      eventId: 'event_done_stale_dismiss',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const result = await brain.dismissHerDayEvent({
      eventId: 'event_done_stale_dismiss',
      now: '2026-06-09T18:30:00.000Z',
    })

    expect(result).toMatchObject({
      id: 'event_done_stale_dismiss',
      status: 'done',
    })
    expect(await storage.herDayEvents.get('event_done_stale_dismiss')).toMatchObject({
      status: 'done',
    })
    expect(await storage.proactiveSessions.get('session_done_stale_dismiss')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_done_stale_dismiss')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('does not re-notify from the same event after the user dismisses that event candidate', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_event_walk_1',
      eventId: 'event_walk_1',
      score: 0.78,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'shown',
      createdAt: '2026-06-09T16:40:00.000Z',
    })
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她傍晚想出去走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.95,
      interruptionRisk: 0.05,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_walk_1',
              title: '傍晚散步',
              summary: '她傍晚想出去走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.95,
              interruptionRisk: 0.05,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('should not ask for teaser after same-event dismissal')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    await brain.dismissProactiveCandidate({
      candidateId: 'candidate_event_walk_1',
      now: '2026-06-09T16:45:00.000Z',
    })
    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result).toMatchObject({
      candidates: [],
      reason: 'recently_dismissed_event',
      diagnostics: { summary: 'recently dismissed event blocked proactive contact' },
    })
    expect(await storage.proactiveCandidates.list()).toHaveLength(1)
    expect(await storage.proactiveDecisionLogs.list()).toMatchObject([
      {
        reason: 'recently_dismissed_event',
        candidateIds: [],
      },
    ])
  })

  it('does not re-notify from the same event after the proactive session is completed', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_completed_event_walk',
      eventId: 'event_completed_walk',
      score: 0.78,
      reason: 'event_contact_desire',
      risk: 0.1,
      teaser: '刚刚已经聊过这件事。',
      status: 'completed',
      createdAt: '2026-06-09T16:40:00.000Z',
      completedAt: '2026-06-09T16:50:00.000Z',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_completed_walk',
              title: '傍晚散步',
              summary: '她傍晚想出去走走。',
              timeWindow: {
                start: '2026-06-09T16:30:00.000Z',
                end: '2026-06-09T18:00:00.000Z',
              },
              mood: 'gentle',
              tags: ['walk'],
              contactDesire: 0.95,
              interruptionRisk: 0.05,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'active',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('should not ask for teaser after same-event completion')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result).toMatchObject({
      candidates: [],
      reason: 'recently_completed_event',
      diagnostics: { summary: 'recently completed event blocked proactive contact' },
    })
    expect(await storage.proactiveCandidates.list()).toHaveLength(1)
    expect(await storage.proactiveDecisionLogs.list()).toMatchObject([
      {
        reason: 'recently_completed_event',
        candidateIds: [],
      },
    ])
  })

  it('persists proactive decision diagnostics for candidate-ready and blocked ticks', async () => {
    const readyStorage = new InMemoryStorageAdapter()
    const readyBrain = new LocalBrain({
      storage: readyStorage,
      ai: proactiveDecisionAI(),
    })

    await readyBrain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(await readyStorage.proactiveDecisionLogs.list()).toMatchObject([
      {
        reason: 'candidate_ready',
        candidateIds: ['candidate_event_walk_decision'],
        bestCandidateId: 'candidate_event_walk_decision',
        diagnostics: {
          reason: 'candidate_ready',
          eventCount: expect.any(Number),
          eligibleEventCount: expect.any(Number),
          quietHoursBlocked: false,
        },
        createdAt: '2026-06-09T16:55:00.000Z',
      },
    ])

    const blockedStorage = new InMemoryStorageAdapter()
    const blockedBrain = new LocalBrain({
      storage: blockedStorage,
      ai: proactiveDecisionAI(),
      proactivePolicy: { quietHours: { enabled: true, startHour: 0, endHour: 23 } },
    })

    await blockedBrain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(await blockedStorage.proactiveDecisionLogs.list()).toMatchObject([
      {
        reason: 'quiet_hours',
        candidateIds: [],
        diagnostics: {
          reason: 'quiet_hours',
          eventCount: expect.any(Number),
          eligibleEventCount: expect.any(Number),
          quietHoursBlocked: true,
        },
        createdAt: '2026-06-09T16:55:00.000Z',
      },
    ])
  })

  it('archives ended day events and expires proactive candidates and active sessions before evaluating a new tick', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_old_walk',
      title: '早些时候的散步',
      summary: '她早些时候出门走了走。',
      timeWindow: {
        start: '2026-06-09T08:00:00.000Z',
        end: '2026-06-09T09:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.8,
      interruptionRisk: 0.1,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_old_walk',
      eventId: 'event_old_walk',
      score: 0.7,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'shown',
      createdAt: '2026-06-09T08:30:00.000Z',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_opened_old_walk',
      eventId: 'event_old_walk',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'opened',
      createdAt: '2026-06-09T08:35:00.000Z',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_orphan_opened_old_walk',
      eventId: 'event_old_walk',
      score: 0.74,
      reason: 'event_contact_desire',
      risk: 0.1,
      status: 'opened',
      createdAt: '2026-06-09T08:38:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_opened_old_walk',
      candidateId: 'candidate_opened_old_walk',
      eventId: 'event_old_walk',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T08:36:00.000Z',
    })
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T10:00:00.000Z' })

    expect(result.reason).toBe('no_eligible_events')
    expect(await storage.herDayEvents.get('event_old_walk')).toMatchObject({
      status: 'done',
    })
    expect(await storage.proactiveCandidates.get('candidate_old_walk')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T10:00:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_opened_old_walk')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T10:00:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_orphan_opened_old_walk')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T10:00:00.000Z',
    })
    expect(await storage.proactiveSessions.get('session_opened_old_walk')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T10:00:00.000Z',
    })
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'day_planning', status: 'ok' },
    ])
  })

  it('logs day planning failures and returns an empty proactive result instead of crashing', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        throw new Error('planner service unavailable')
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const brain = new LocalBrain({ storage, ai })

    const result = await brain.tick({ now: '2026-06-09T16:55:00.000Z' })

    expect(result).toMatchObject({
      reason: 'ai_day_planning_failed',
      candidates: [],
    })
    expect(await storage.herDayEvents.list()).toHaveLength(0)
    expect(await storage.proactiveCandidates.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'day_planning', status: 'error', error: expect.stringContaining('planner service unavailable') },
    ])
  })

  it('opens a proactive candidate by asking AI for a session, saving opening messages, and presenting each heroine line', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        return {
          openingMessages: [
            {
              text: '我刚走到河边，风有点凉。',
              emotion: 'smile',
              voiceStyle: 'soft',
              motionHint: 'soft_talk',
            },
          ],
          choices: [{ id: 'choice_1', label: '陪她聊聊', intent: 'warm_reply' }],
          media: [{ kind: 'text', description: '一段散步笔记' }],
          expressionHints: ['smile'],
          voiceStyleHints: ['soft'],
        }
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_1',
      eventId: 'event_walk_1',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const session = await brain.openProactiveCandidate({
      candidateId: 'candidate_1',
      now: '2026-06-09T16:56:00.000Z',
    })

    expect(session).toMatchObject({
      candidateId: 'candidate_1',
      eventId: 'event_walk_1',
      choices: [{ label: '陪她聊聊' }],
    })
    expect(await storage.proactiveCandidates.get('candidate_1')).toMatchObject({ status: 'opened' })
    expect(await storage.messages.list()).toMatchObject([
      {
        role: 'heroine',
        source: 'proactive',
        text: '我刚走到河边，风有点凉。',
        relatedEventId: 'event_walk_1',
      },
    ])
    expect(await storage.replyPresentations.list()).toMatchObject([
      { voice: { provider: 'null', status: 'skipped' } },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([{ kind: 'proactive_session', status: 'ok' }])
  })

  it('reuses an existing active session when an already opened proactive candidate is opened again', async () => {
    const storage = new InMemoryStorageAdapter()
    let sessionCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        sessionCalls += 1
        throw new Error('should not regenerate an opened proactive session')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_reopen',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_reopen',
      eventId: 'event_walk_reopen',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_existing_reopen',
      candidateId: 'candidate_reopen',
      eventId: 'event_walk_reopen',
      status: 'active',
      openingMessages: [
        {
          id: 'msg_existing_opening',
          role: 'heroine',
          source: 'proactive',
          text: '我刚走到河边，风有点凉。',
          createdAt: '2026-06-09T16:56:00.000Z',
          relatedEventId: 'event_walk_reopen',
        },
      ],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    const session = await brain.openProactiveCandidate({
      candidateId: 'candidate_reopen',
      now: '2026-06-09T16:57:00.000Z',
    })

    expect(session.id).toBe('session_existing_reopen')
    expect(sessionCalls).toBe(0)
    expect(await storage.proactiveSessions.list()).toHaveLength(1)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('rejects reopening an active proactive session when its backing day event has become terminal', async () => {
    const storage = new InMemoryStorageAdapter()
    let sessionCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        sessionCalls += 1
        throw new Error('should not regenerate a terminal proactive session')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_reopen_terminal',
      title: '傍晚散步',
      summary: '她已经散步回来了。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'done',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_reopen_terminal',
      eventId: 'event_reopen_terminal',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_reopen_terminal',
      candidateId: 'candidate_reopen_terminal',
      eventId: 'event_reopen_terminal',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.openProactiveCandidate({
        candidateId: 'candidate_reopen_terminal',
        now: '2026-06-09T18:30:00.000Z',
      }),
    ).rejects.toThrow('Proactive candidate event is not openable: candidate_reopen_terminal')

    expect(sessionCalls).toBe(0)
    expect(await storage.proactiveSessions.get('session_reopen_terminal')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_reopen_terminal')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('rejects dismissed and expired proactive candidates before opening a session', async () => {
    for (const status of ['dismissed', 'expired'] as const) {
      const storage = new InMemoryStorageAdapter()
      let sessionCalls = 0
      const ai: AIClient = {
        async generateReply() {
          throw new Error('not needed')
        },
        async planHerDay() {
          return { events: [] }
        },
        async generateProactiveTeaser() {
          throw new Error('not needed')
        },
        async generateProactiveSession() {
          sessionCalls += 1
          return {
            openingMessages: [
              {
                text: '这句话不应该生成。',
                emotion: 'smile',
                voiceStyle: 'soft',
                motionHint: 'soft_talk',
              },
            ],
            choices: [],
            media: [],
            expressionHints: [],
            voiceStyleHints: [],
          }
        },
        async generateFeedPost() {
          throw new Error('not needed')
        },
        async generateFeedBackflow() {
          throw new Error('not needed')
        },
      }
      await storage.herDayEvents.save({
        id: `event_walk_${status}`,
        title: '傍晚散步',
        summary: '她想在傍晚出门走走。',
        timeWindow: {
          start: '2026-06-09T16:30:00.000Z',
          end: '2026-06-09T18:00:00.000Z',
        },
        mood: 'gentle',
        tags: ['walk'],
        contactDesire: 0.9,
        interruptionRisk: 0.15,
        memoryAnchors: [],
        mediaIntents: [],
        status: 'active',
      })
      await storage.proactiveCandidates.save({
        id: `candidate_${status}`,
        eventId: `event_walk_${status}`,
        score: 0.75,
        reason: 'event_contact_desire',
        risk: 0.15,
        teaser: '傍晚有点想和你说说话。',
        status,
        createdAt: '2026-06-09T16:55:00.000Z',
      })
      const brain = new LocalBrain({ storage, ai })

      await expect(
        brain.openProactiveCandidate({
          candidateId: `candidate_${status}`,
          now: '2026-06-09T16:57:00.000Z',
        }),
      ).rejects.toThrow(`Proactive candidate is not openable: candidate_${status}`)

      expect(sessionCalls).toBe(0)
      expect(await storage.proactiveSessions.list()).toHaveLength(0)
      expect(await storage.messages.list()).toHaveLength(0)
      expect(await storage.promptLogs.list()).toHaveLength(0)
    }
  })

  it('rejects stale shown proactive candidates when their day event is terminal', async () => {
    for (const scenario of [
      { eventStatus: 'dismissed', terminalCandidateStatus: 'dismissed', terminalTimeField: 'dismissedAt' },
      { eventStatus: 'done', terminalCandidateStatus: 'expired', terminalTimeField: 'expiredAt' },
    ] as const) {
      const storage = new InMemoryStorageAdapter()
      let sessionCalls = 0
      const ai: AIClient = {
        async generateReply() {
          throw new Error('not needed')
        },
        async planHerDay() {
          return { events: [] }
        },
        async generateProactiveTeaser() {
          throw new Error('not needed')
        },
        async generateProactiveSession() {
          sessionCalls += 1
          return {
            openingMessages: [
              {
                text: '这句话不应该生成。',
                emotion: 'smile',
                voiceStyle: 'soft',
                motionHint: 'soft_talk',
              },
            ],
            choices: [],
            media: [],
            expressionHints: [],
            voiceStyleHints: [],
          }
        },
        async generateFeedPost() {
          throw new Error('not needed')
        },
        async generateFeedBackflow() {
          throw new Error('not needed')
        },
      }
      await storage.herDayEvents.save({
        id: `event_terminal_${scenario.eventStatus}`,
        title: '傍晚散步',
        summary: '她想在傍晚出门走走。',
        timeWindow: {
          start: '2026-06-09T16:30:00.000Z',
          end: '2026-06-09T18:00:00.000Z',
        },
        mood: 'gentle',
        tags: ['walk'],
        contactDesire: 0.9,
        interruptionRisk: 0.15,
        memoryAnchors: [],
        mediaIntents: [],
        status: scenario.eventStatus,
      })
      await storage.proactiveCandidates.save({
        id: `candidate_terminal_${scenario.eventStatus}`,
        eventId: `event_terminal_${scenario.eventStatus}`,
        score: 0.75,
        reason: 'event_contact_desire',
        risk: 0.15,
        teaser: '傍晚有点想和你说说话。',
        status: 'shown',
        createdAt: '2026-06-09T16:55:00.000Z',
      })
      const brain = new LocalBrain({ storage, ai })

      await expect(
        brain.openProactiveCandidate({
          candidateId: `candidate_terminal_${scenario.eventStatus}`,
          now: '2026-06-09T16:57:00.000Z',
        }),
      ).rejects.toThrow(`Proactive candidate event is not openable: candidate_terminal_${scenario.eventStatus}`)

      expect(sessionCalls).toBe(0)
      expect(await storage.proactiveSessions.list()).toHaveLength(0)
      expect(await storage.messages.list()).toHaveLength(0)
      expect(await storage.promptLogs.list()).toHaveLength(0)
      expect(await storage.proactiveCandidates.get(`candidate_terminal_${scenario.eventStatus}`)).toMatchObject({
        status: scenario.terminalCandidateStatus,
        [scenario.terminalTimeField]: '2026-06-09T16:57:00.000Z',
      })
    }
  })

  it('expires stale shown proactive candidates when their day event is missing before opening', async () => {
    const storage = new InMemoryStorageAdapter()
    let sessionCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        sessionCalls += 1
        throw new Error('should not open a missing-event proactive candidate')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.proactiveCandidates.save({
      id: 'candidate_missing_event_open',
      eventId: 'event_missing_for_open',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.openProactiveCandidate({
        candidateId: 'candidate_missing_event_open',
        now: '2026-06-09T16:57:00.000Z',
      }),
    ).rejects.toThrow('Proactive candidate event is not openable: candidate_missing_event_open')

    expect(sessionCalls).toBe(0)
    expect(await storage.proactiveSessions.list()).toHaveLength(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.proactiveCandidates.get('candidate_missing_event_open')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T16:57:00.000Z',
    })
  })

  it('ends active proactive sessions when their day event is missing before reopening', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_missing_event_reopen',
      eventId: 'event_missing_for_reopen',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_missing_event_reopen',
      candidateId: 'candidate_missing_event_reopen',
      eventId: 'event_missing_for_reopen',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    await expect(
      brain.openProactiveCandidate({
        candidateId: 'candidate_missing_event_reopen',
        now: '2026-06-09T16:57:00.000Z',
      }),
    ).rejects.toThrow('Proactive candidate event is not openable: candidate_missing_event_reopen')

    expect(await storage.proactiveSessions.get('session_missing_event_reopen')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_missing_event_reopen')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('logs proactive session generation failures without opening the candidate', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('session model overloaded')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_1',
      eventId: 'event_walk_1',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.openProactiveCandidate({
        candidateId: 'candidate_1',
        now: '2026-06-09T16:56:00.000Z',
      }),
    ).rejects.toThrow('session model overloaded')

    expect(await storage.proactiveCandidates.get('candidate_1')).toMatchObject({ status: 'shown' })
    expect(await storage.proactiveSessions.list()).toHaveLength(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toMatchObject([
      {
        kind: 'proactive_session',
        status: 'error',
        error: expect.stringContaining('session model overloaded'),
      },
    ])
    expect(await storage.actionDecisionLogs.list()).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phase: 'proactive_open',
          action: 'open_proactive_chat',
          toolName: 'open_proactive_chat',
          targetIds: expect.arrayContaining(['candidate_1', 'event_walk_1']),
        }),
      ]),
    )
  })

  it('continues a proactive session choice through user message, AI reply, relationship update, and presentation', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply(input) {
        expect(input.messages.at(-1)).toMatchObject({
          role: 'user',
          content: expect.stringContaining('陪她聊聊'),
        })
        expect(input.messages.some((message) => message.content.includes('warm_reply'))).toBe(true)
        return {
          text: '那你陪我走一小段就好，我会把风声说给你听。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 5, trust: 2, familiarity: 1, mood: 'shy' },
          memoryCandidateHints: [],
        }
      },
      async extractMemories(input) {
        expect(input.systemPrompt).toContain('Extract durable user memories')
        expect(input.messages.map((message) => message.content).join('\n')).toContain('陪她聊聊')
        return {
          memories: [
            {
              kind: 'relationship',
              summary: '用户愿意陪她聊傍晚散步',
              confidence: 0.83,
            },
          ],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveSessions.save({
      id: 'session_1',
      candidateId: 'candidate_1',
      eventId: 'event_walk_1',
      openingMessages: [
        {
          id: 'msg_opening',
          role: 'heroine',
          source: 'proactive',
          text: '我刚走到河边，风有点凉。',
          createdAt: '2026-06-09T16:56:00.000Z',
          relatedEventId: 'event_walk_1',
        },
      ],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [{ kind: 'text', description: '一段散步笔记' }],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    await storage.messages.save({
      id: 'msg_opening',
      role: 'heroine',
      source: 'proactive',
      text: '我刚走到河边，风有点凉。',
      createdAt: '2026-06-09T16:56:00.000Z',
      relatedEventId: 'event_walk_1',
    })
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const reply = await brain.chooseProactiveChoice({
      sessionId: 'session_1',
      choiceId: 'choice_warm',
      now: '2026-06-09T16:57:00.000Z',
    })

    expect(reply).toMatchObject({
      role: 'heroine',
      source: 'proactive',
      text: '那你陪我走一小段就好，我会把风声说给你听。',
      relatedEventId: 'event_walk_1',
    })
    expect(await storage.messages.list()).toMatchObject([
      { role: 'heroine', text: '我刚走到河边，风有点凉。' },
      { role: 'user', source: 'proactive', text: '陪她聊聊', relatedEventId: 'event_walk_1' },
      { role: 'heroine', source: 'proactive', text: '那你陪我走一小段就好，我会把风声说给你听。' },
    ])
    expect(await storage.relationship.get()).toMatchObject({
      affection: 14,
      trust: 10,
      familiarity: 1,
      mood: 'shy',
    })
    expect(await storage.memories.list()).toMatchObject([{ summary: '用户愿意陪她聊傍晚散步' }])
    expect(await storage.replyPresentations.list()).toMatchObject([
      { messageId: reply.id, voice: { provider: 'null', status: 'skipped' } },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'reply', status: 'ok' },
      { kind: 'memory_extraction', status: 'ok' },
    ])
  })

  it('rejects a repeated proactive choice before saving another user message or calling AI again', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '我就当你已经坐到旁边了。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 2 },
          memoryCandidateHints: [],
        }
      },
      async extractMemories() {
        return { memories: [] }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_repeat_choice',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveSessions.save({
      id: 'session_repeat_choice',
      candidateId: 'candidate_1',
      eventId: 'event_walk_repeat_choice',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await brain.chooseProactiveChoice({
      sessionId: 'session_repeat_choice',
      choiceId: 'choice_warm',
      now: '2026-06-09T16:57:00.000Z',
    })

    await expect(
      brain.chooseProactiveChoice({
        sessionId: 'session_repeat_choice',
        choiceId: 'choice_warm',
        now: '2026-06-09T16:58:00.000Z',
      }),
    ).rejects.toThrow('Proactive choice already used: choice_warm')

    expect(replyCalls).toBe(1)
    expect(await storage.messages.list()).toMatchObject([
      { role: 'user', source: 'proactive', text: '陪她聊聊', relatedEventId: 'event_walk_repeat_choice' },
      { role: 'heroine', source: 'proactive', text: '我就当你已经坐到旁边了。' },
    ])
    expect(await storage.proactiveSessions.get('session_repeat_choice')).toMatchObject({
      usedChoiceIds: ['choice_warm'],
    })
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'reply', status: 'ok' },
      { kind: 'memory_extraction', status: 'ok' },
    ])
  })

  it('rejects proactive choices when the session event has been dismissed before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_terminal_choice',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'dismissed',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_terminal_choice',
      eventId: 'event_walk_terminal_choice',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_terminal_choice',
      candidateId: 'candidate_terminal_choice',
      eventId: 'event_walk_terminal_choice',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.chooseProactiveChoice({
        sessionId: 'session_terminal_choice',
        choiceId: 'choice_warm',
        now: '2026-06-09T16:57:00.000Z',
      }),
    ).rejects.toThrow('Proactive session event is not active: session_terminal_choice')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.proactiveSessions.get('session_terminal_choice')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_terminal_choice')).toMatchObject({
      status: 'dismissed',
      dismissedAt: '2026-06-09T16:57:00.000Z',
    })
  })

  it('ends proactive choices when the session event is missing before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.proactiveCandidates.save({
      id: 'candidate_missing_choice',
      eventId: 'event_missing_choice',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_missing_choice',
      candidateId: 'candidate_missing_choice',
      eventId: 'event_missing_choice',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.chooseProactiveChoice({
        sessionId: 'session_missing_choice',
        choiceId: 'choice_warm',
        now: '2026-06-09T16:57:00.000Z',
      }),
    ).rejects.toThrow('Proactive session event is not active: session_missing_choice')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.proactiveSessions.get('session_missing_choice')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_missing_choice')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T16:57:00.000Z',
    })
    expect(await storage.proactiveSessions.get('session_missing_choice')).not.toHaveProperty('usedChoiceIds')
  })

  it('continues proactive free input with the active session event context', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply(input) {
        expect(input.messages.at(-1)).toMatchObject({
          role: 'user',
          content: '我想自己回一句',
        })
        expect(input.messages.some((message) => message.content.includes('proactive_free_input'))).toBe(true)
        expect(input.messages.some((message) => message.content.includes('session_1'))).toBe(true)
        expect(input.messages.some((message) => message.content.includes('event_walk_1'))).toBe(true)
        expect(input.messages.some((message) => message.content.includes('用户怕雨天出门'))).toBe(true)
        return {
          text: '那这句我收下了，感觉像你真的陪在旁边。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 2, trust: 2, familiarity: 1 },
          memoryCandidateHints: ['用户在主动会话里自由回复了她'],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.memories.save({
      id: 'mem_rain',
      kind: 'preference',
      summary: '用户怕雨天出门',
      evidenceMessageIds: [],
      confidence: 0.7,
      createdAt: '2026-06-09T10:00:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_1',
      candidateId: 'candidate_1',
      eventId: 'event_walk_1',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const reply = await brain.receiveProactiveMessage({
      sessionId: 'session_1',
      text: '我想自己回一句',
      now: '2026-06-09T16:58:00.000Z',
    })

    expect(reply).toMatchObject({
      role: 'heroine',
      source: 'proactive',
      text: '那这句我收下了，感觉像你真的陪在旁边。',
      relatedEventId: 'event_walk_1',
    })
    expect(await storage.messages.list()).toMatchObject([
      { role: 'user', source: 'proactive', text: '我想自己回一句', relatedEventId: 'event_walk_1' },
      { role: 'heroine', source: 'proactive', text: '那这句我收下了，感觉像你真的陪在旁边。' },
    ])
    expect(await storage.relationship.get()).toMatchObject({
      affection: 12,
      trust: 10,
      familiarity: 1,
    })
    expect(await storage.memories.list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ summary: '用户怕雨天出门' }),
        expect.objectContaining({ summary: '用户在主动会话里自由回复了她' }),
      ]),
    )
    expect(await storage.replyPresentations.list()).toMatchObject([
      { messageId: reply.id, voice: { provider: 'null', status: 'skipped' } },
    ])
    expect(await storage.promptLogs.list()).toMatchObject([{ kind: 'reply', status: 'ok' }])
    expect(await storage.actionDecisionLogs.list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phase: 'proactive_continue',
          action: 'continue_proactive_chat',
          toolName: 'continue_proactive_chat',
          targetIds: expect.arrayContaining(['session_1', 'event_walk_1']),
        }),
      ]),
    )
  })

  it('rejects proactive free input when the session event is done before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_terminal_free_input',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'done',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_terminal_free_input',
      eventId: 'event_walk_terminal_free_input',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_terminal_free_input',
      candidateId: 'candidate_terminal_free_input',
      eventId: 'event_walk_terminal_free_input',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.receiveProactiveMessage({
        sessionId: 'session_terminal_free_input',
        text: '我想自己回一句',
        now: '2026-06-09T16:58:00.000Z',
      }),
    ).rejects.toThrow('Proactive session event is not active: session_terminal_free_input')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.proactiveSessions.get('session_terminal_free_input')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:58:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_terminal_free_input')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T16:58:00.000Z',
    })
  })

  it('ends proactive free input when the session event is missing before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.proactiveCandidates.save({
      id: 'candidate_missing_free_input',
      eventId: 'event_missing_free_input',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_missing_free_input',
      candidateId: 'candidate_missing_free_input',
      eventId: 'event_missing_free_input',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.receiveProactiveMessage({
        sessionId: 'session_missing_free_input',
        text: '我想自己回一句',
        now: '2026-06-09T16:58:00.000Z',
      }),
    ).rejects.toThrow('Proactive session event is not active: session_missing_free_input')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
    expect(await storage.proactiveSessions.get('session_missing_free_input')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T16:58:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_missing_free_input')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T16:58:00.000Z',
    })
  })

  it('ends a proactive session so later input can return to ordinary chat context', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.proactiveSessions.save({
      id: 'session_1',
      candidateId: 'candidate_1',
      eventId: 'event_walk_1',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    const ended = await brain.endProactiveSession({
      sessionId: 'session_1',
      now: '2026-06-09T17:05:00.000Z',
    })

    expect(ended).toMatchObject({
      id: 'session_1',
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
    })
    expect(await storage.proactiveSessions.get('session_1')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
    })
  })

  it('marks the opened proactive candidate completed when its session ends', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.herDayEvents.save({
      id: 'event_walk_done',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_session_done',
      eventId: 'event_walk_done',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_done',
      candidateId: 'candidate_session_done',
      eventId: 'event_walk_done',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    await brain.endProactiveSession({
      sessionId: 'session_done',
      now: '2026-06-09T17:05:00.000Z',
    })

    expect(await storage.proactiveCandidates.get('candidate_session_done')).toMatchObject({
      status: 'completed',
      completedAt: '2026-06-09T17:05:00.000Z',
    })
  })

  it('terminalizes the opened proactive candidate when its session ends after the day event is terminal', async () => {
    for (const scenario of [
      { eventStatus: 'dismissed', terminalCandidateStatus: 'dismissed', terminalTimeField: 'dismissedAt' },
      { eventStatus: 'done', terminalCandidateStatus: 'expired', terminalTimeField: 'expiredAt' },
    ] as const) {
      const storage = new InMemoryStorageAdapter()
      await storage.herDayEvents.save({
        id: `event_end_terminal_${scenario.eventStatus}`,
        title: '傍晚散步',
        summary: '她已经不在这次散步事件里了。',
        timeWindow: {
          start: '2026-06-09T16:30:00.000Z',
          end: '2026-06-09T18:00:00.000Z',
        },
        mood: 'gentle',
        tags: ['walk'],
        contactDesire: 0.9,
        interruptionRisk: 0.15,
        memoryAnchors: [],
        mediaIntents: [],
        status: scenario.eventStatus,
      })
      await storage.proactiveCandidates.save({
        id: `candidate_end_terminal_${scenario.eventStatus}`,
        eventId: `event_end_terminal_${scenario.eventStatus}`,
        score: 0.72,
        reason: 'event_contact_desire',
        risk: 0.15,
        teaser: '傍晚有点想和你说说话。',
        status: 'opened',
        createdAt: '2026-06-09T16:55:00.000Z',
      })
      await storage.proactiveSessions.save({
        id: `session_end_terminal_${scenario.eventStatus}`,
        candidateId: `candidate_end_terminal_${scenario.eventStatus}`,
        eventId: `event_end_terminal_${scenario.eventStatus}`,
        status: 'active',
        openingMessages: [],
        choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
        media: [],
        expressionHints: ['smile'],
        voiceStyleHints: ['soft'],
        createdAt: '2026-06-09T16:56:00.000Z',
      })
      const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

      const ended = await brain.endProactiveSession({
        sessionId: `session_end_terminal_${scenario.eventStatus}`,
        now: '2026-06-09T18:30:00.000Z',
      })

      expect(ended).toMatchObject({
        status: 'ended',
        endedAt: '2026-06-09T18:30:00.000Z',
      })
      expect(await storage.proactiveCandidates.get(`candidate_end_terminal_${scenario.eventStatus}`)).toMatchObject({
        status: scenario.terminalCandidateStatus,
        [scenario.terminalTimeField]: '2026-06-09T18:30:00.000Z',
      })
      expect(await storage.proactiveCandidates.get(`candidate_end_terminal_${scenario.eventStatus}`)).not.toHaveProperty('completedAt')
    }
  })

  it('expires the opened proactive candidate when its session ends after the day event is missing', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveCandidates.save({
      id: 'candidate_end_missing_event',
      eventId: 'event_end_missing',
      score: 0.72,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'opened',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_end_missing_event',
      candidateId: 'candidate_end_missing_event',
      eventId: 'event_end_missing',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const ended = await brain.endProactiveSession({
      sessionId: 'session_end_missing_event',
      now: '2026-06-09T18:30:00.000Z',
    })

    expect(ended).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_end_missing_event')).toMatchObject({
      status: 'expired',
      expiredAt: '2026-06-09T18:30:00.000Z',
    })
    expect(await storage.proactiveCandidates.get('candidate_end_missing_event')).not.toHaveProperty('completedAt')
  })

  it('rejects completed proactive candidates before opening a new session', async () => {
    const storage = new InMemoryStorageAdapter()
    let sessionCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        sessionCalls += 1
        throw new Error('should not regenerate completed proactive candidate')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_completed',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_completed',
      eventId: 'event_walk_completed',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'completed',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.openProactiveCandidate({
        candidateId: 'candidate_completed',
        now: '2026-06-09T17:06:00.000Z',
      }),
    ).rejects.toThrow('Proactive candidate is not openable: candidate_completed')

    expect(sessionCalls).toBe(0)
    expect(await storage.proactiveSessions.list()).toHaveLength(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('keeps the first endedAt when duplicate end actions arrive for the same proactive session', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.proactiveSessions.save({
      id: 'session_already_ended',
      candidateId: 'candidate_1',
      eventId: 'event_walk_1',
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai: aiNotNeeded() })

    const ended = await brain.endProactiveSession({
      sessionId: 'session_already_ended',
      now: '2026-06-09T17:30:00.000Z',
    })

    expect(ended).toMatchObject({
      id: 'session_already_ended',
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
    })
    expect(await storage.proactiveSessions.get('session_already_ended')).toMatchObject({
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
    })
  })

  it('rejects proactive choice replies after the session has ended before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_ended_choice',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveSessions.save({
      id: 'session_ended_choice',
      candidateId: 'candidate_1',
      eventId: 'event_walk_ended_choice',
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.chooseProactiveChoice({
        sessionId: 'session_ended_choice',
        choiceId: 'choice_warm',
        now: '2026-06-09T17:06:00.000Z',
      }),
    ).rejects.toThrow('Proactive session is ended: session_ended_choice')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('rejects proactive free input after the session has ended before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_ended_free_input',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveSessions.save({
      id: 'session_ended_free_input',
      candidateId: 'candidate_1',
      eventId: 'event_walk_ended_free_input',
      status: 'ended',
      endedAt: '2026-06-09T17:05:00.000Z',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.receiveProactiveMessage({
        sessionId: 'session_ended_free_input',
        text: '我还想继续聊',
        now: '2026-06-09T17:06:00.000Z',
      }),
    ).rejects.toThrow('Proactive session is ended: session_ended_free_input')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('rejects blank proactive free input before saving or calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let replyCalls = 0
    const ai: AIClient = {
      async generateReply() {
        replyCalls += 1
        return {
          text: '这句话不应该生成。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: { affection: 1 },
          memoryCandidateHints: [],
        }
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_blank_free_input',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    await storage.proactiveSessions.save({
      id: 'session_blank_free_input',
      candidateId: 'candidate_1',
      eventId: 'event_walk_blank_free_input',
      status: 'active',
      openingMessages: [],
      choices: [{ id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.receiveProactiveMessage({
        sessionId: 'session_blank_free_input',
        text: ' \n\t ',
        now: '2026-06-09T17:06:00.000Z',
      }),
    ).rejects.toThrow('Message text cannot be empty')

    expect(replyCalls).toBe(0)
    expect(await storage.messages.list()).toHaveLength(0)
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('publishes an AI-generated feed post and creates an AI backflow message when user likes it', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        return {
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        }
      },
      async generateFeedBackflow() {
        return {
          text: '你刚刚点了喜欢，我有点开心。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 2, trust: 1 },
          memoryCandidateHints: [],
        }
      },
      async extractMemories(input) {
        expect(input.systemPrompt).toContain('Extract durable user memories')
        expect(input.messages.map((message) => message.content).join('\n')).toContain('你刚刚点了喜欢')
        return {
          memories: [
            {
              kind: 'relationship',
              summary: '用户喜欢她的散步动态',
              confidence: 0.79,
            },
          ],
        }
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const presentation = new PresentationOrchestrator({
      tts: new NullTTSAdapter(),
      live2d: new FallbackLive2DController(),
    })
    const brain = new LocalBrain({ storage, ai, presentation })

    const post = await brain.publishFeedFromEvent({
      eventId: 'event_walk_1',
      now: '2026-06-09T18:10:00.000Z',
    })
    const backflow = await brain.likeFeedPost({
      feedPostId: post.id,
      now: '2026-06-09T18:11:00.000Z',
    })

    expect(post).toMatchObject({ eventId: 'event_walk_1', text: '晚风把云吹得很慢。', liked: false })
    expect(await storage.feedPosts.get(post.id)).toMatchObject({ liked: true })
    expect(backflow).toMatchObject({
      source: 'feed_backflow',
      text: '你刚刚点了喜欢，我有点开心。',
      relatedEventId: 'event_walk_1',
    })
    expect(await storage.memories.list()).toMatchObject([{ summary: '用户喜欢她的散步动态' }])
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'feed_post', status: 'ok' },
      { kind: 'feed_backflow', status: 'ok' },
      { kind: 'memory_extraction', status: 'ok' },
    ])
  })

  it('publishes at most one feed post per day event and reuses it on repeated publish requests', async () => {
    const storage = new InMemoryStorageAdapter()
    let feedPostCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        feedPostCalls += 1
        return {
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        }
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const brain = new LocalBrain({ storage, ai })

    const firstPost = await brain.publishFeedFromEvent({
      eventId: 'event_walk_1',
      now: '2026-06-09T18:10:00.000Z',
    })
    const secondPost = await brain.publishFeedFromEvent({
      eventId: 'event_walk_1',
      now: '2026-06-09T18:12:00.000Z',
    })

    expect(secondPost.id).toBe(firstPost.id)
    expect(feedPostCalls).toBe(1)
    expect(await storage.feedPosts.list()).toHaveLength(1)
    expect(await storage.herDayEvents.get('event_walk_1')).toMatchObject({
      publishedFeedPostId: firstPost.id,
      feedPublishedAt: '2026-06-09T18:10:00.000Z',
    })
    expect(await storage.promptLogs.list()).toMatchObject([{ kind: 'feed_post', status: 'ok' }])
  })

  it('likes a feed post at most once and reuses the first backflow message on repeated likes', async () => {
    const storage = new InMemoryStorageAdapter()
    let backflowCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        return {
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        }
      },
      async generateFeedBackflow() {
        backflowCalls += 1
        return {
          text: '你刚刚点了喜欢，我有点开心。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 2, trust: 1 },
          memoryCandidateHints: ['用户喜欢她的散步动态'],
        }
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const brain = new LocalBrain({ storage, ai })
    const post = await brain.publishFeedFromEvent({
      eventId: 'event_walk_1',
      now: '2026-06-09T18:10:00.000Z',
    })

    const firstBackflow = await brain.likeFeedPost({
      feedPostId: post.id,
      now: '2026-06-09T18:11:00.000Z',
    })
    const secondBackflow = await brain.likeFeedPost({
      feedPostId: post.id,
      now: '2026-06-09T18:12:00.000Z',
    })

    expect(secondBackflow.id).toBe(firstBackflow.id)
    expect(backflowCalls).toBe(1)
    expect((await storage.messages.list()).filter((message) => message.source === 'feed_backflow')).toHaveLength(1)
    expect(await storage.memories.list()).toMatchObject([
      {
        summary: '用户喜欢她的散步动态',
        evidenceMessageIds: [firstBackflow.id],
      },
    ])
    expect(await storage.feedPosts.get(post.id)).toMatchObject({
      liked: true,
      likedAt: '2026-06-09T18:11:00.000Z',
      backflowMessageId: firstBackflow.id,
    })
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'feed_post', status: 'ok' },
      { kind: 'feed_backflow', status: 'ok' },
    ])
  })

  it('rejects feed backflow for a dismissed backing day event before calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let backflowCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        backflowCalls += 1
        return {
          text: '这条回流不应该生成。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 2, trust: 1 },
          memoryCandidateHints: [],
        }
      },
    }
    await storage.herDayEvents.save({
      id: 'event_dismissed_feed',
      title: '已经取消的散步',
      summary: '用户已经否决了这件事。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'low',
      tags: ['walk'],
      contactDesire: 0.1,
      interruptionRisk: 0.4,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'dismissed',
      publishedFeedPostId: 'post_dismissed_feed',
      feedPublishedAt: '2026-06-09T17:00:00.000Z',
    })
    await storage.feedPosts.save({
      id: 'post_dismissed_feed',
      eventId: 'event_dismissed_feed',
      text: '一条已经失效的旧动态',
      media: [],
      liked: false,
      createdAt: '2026-06-09T17:00:00.000Z',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.likeFeedPost({
        feedPostId: 'post_dismissed_feed',
        now: '2026-06-09T18:11:00.000Z',
      }),
    ).rejects.toThrow('FeedPost backing event is not interactive: event_dismissed_feed')

    expect(backflowCalls).toBe(0)
    expect((await storage.messages.list()).filter((message) => message.source === 'feed_backflow')).toHaveLength(0)
    expect(await storage.feedPosts.get('post_dismissed_feed')).toMatchObject({ liked: false })
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('logs feed post generation failures without publishing the day event', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('feed post model overloaded')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.publishFeedFromEvent({
        eventId: 'event_walk_1',
        now: '2026-06-09T18:10:00.000Z',
      }),
    ).rejects.toThrow('feed post model overloaded')

    expect(await storage.feedPosts.list()).toHaveLength(0)
    expect(await storage.herDayEvents.get('event_walk_1')).not.toHaveProperty('publishedFeedPostId')
    expect(await storage.promptLogs.list()).toMatchObject([
      {
        kind: 'feed_post',
        status: 'error',
        error: expect.stringContaining('feed post model overloaded'),
      },
    ])
  })

  it('rejects feed publishing before a planned day event has started', async () => {
    const storage = new InMemoryStorageAdapter()
    let feedPostCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        feedPostCalls += 1
        return {
          text: '这条动态不应该生成。',
          media: [],
        }
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_future_exam',
      title: '晚间小测',
      summary: '她稍后要去参加小测。',
      timeWindow: {
        start: '2026-06-09T17:20:00.000Z',
        end: '2026-06-09T18:10:00.000Z',
      },
      mood: 'nervous',
      tags: ['exam'],
      contactDesire: 0.84,
      interruptionRisk: 0.18,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'planned',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.publishFeedFromEvent({
        eventId: 'event_future_exam',
        now: '2026-06-09T16:55:00.000Z',
      }),
    ).rejects.toThrow('HerDayEvent is not publishable yet: event_future_exam')

    expect(feedPostCalls).toBe(0)
    expect(await storage.feedPosts.list()).toHaveLength(0)
    expect(await storage.herDayEvents.get('event_future_exam')).not.toHaveProperty('publishedFeedPostId')
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('rejects feed publishing for a dismissed day event before calling AI', async () => {
    const storage = new InMemoryStorageAdapter()
    let feedPostCalls = 0
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        feedPostCalls += 1
        return {
          text: '这条动态不应该生成。',
          media: [],
        }
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_dismissed_walk',
      title: '取消的散步',
      summary: '她取消了这次散步。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'low',
      tags: ['walk'],
      contactDesire: 0.1,
      interruptionRisk: 0.5,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'dismissed',
    })
    const brain = new LocalBrain({ storage, ai })

    await expect(
      brain.publishFeedFromEvent({
        eventId: 'event_dismissed_walk',
        now: '2026-06-09T17:00:00.000Z',
      }),
    ).rejects.toThrow('HerDayEvent is not publishable: event_dismissed_walk')

    expect(feedPostCalls).toBe(0)
    expect(await storage.feedPosts.list()).toHaveLength(0)
    expect(await storage.herDayEvents.get('event_dismissed_walk')).not.toHaveProperty('publishedFeedPostId')
    expect(await storage.promptLogs.list()).toHaveLength(0)
  })

  it('logs feed backflow generation failures without creating a private message', async () => {
    const storage = new InMemoryStorageAdapter()
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return { events: [] }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        return {
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        }
      },
      async generateFeedBackflow() {
        throw new Error('feed backflow model overloaded')
      },
    }
    await storage.herDayEvents.save({
      id: 'event_walk_1',
      title: '傍晚散步',
      summary: '她想在傍晚出门走走。',
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk'],
      contactDesire: 0.9,
      interruptionRisk: 0.15,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    })
    const brain = new LocalBrain({ storage, ai })
    const post = await brain.publishFeedFromEvent({
      eventId: 'event_walk_1',
      now: '2026-06-09T18:10:00.000Z',
    })

    await expect(
      brain.likeFeedPost({
        feedPostId: post.id,
        now: '2026-06-09T18:11:00.000Z',
      }),
    ).rejects.toThrow('feed backflow model overloaded')

    expect((await storage.messages.list()).filter((message) => message.source === 'feed_backflow')).toHaveLength(0)
    expect(await storage.feedPosts.get(post.id)).toMatchObject({
      liked: true,
      likedAt: '2026-06-09T18:11:00.000Z',
    })
    expect(await storage.feedPosts.get(post.id)).not.toHaveProperty('backflowMessageId')
    expect(await storage.promptLogs.list()).toMatchObject([
      { kind: 'feed_post', status: 'ok' },
      {
        kind: 'feed_backflow',
        status: 'error',
        error: expect.stringContaining('feed backflow model overloaded'),
      },
    ])
  })
})

function proactiveDecisionAI(): AIClient {
  return {
    async generateReply() {
      throw new Error('not needed')
    },
    async planHerDay() {
      return {
        events: [
          {
            id: 'event_walk_decision',
            title: '傍晚散步',
            summary: '她傍晚想出去走走。',
            timeWindow: {
              start: '2026-06-09T16:30:00.000Z',
              end: '2026-06-09T18:00:00.000Z',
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
      }
    },
    async generateProactiveTeaser() {
      return {
        teaser: '傍晚有点想和你说说话。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      }
    },
    async generateProactiveSession() {
      throw new Error('not needed')
    },
    async generateFeedPost() {
      throw new Error('not needed')
    },
    async generateFeedBackflow() {
      throw new Error('not needed')
    },
  }
}

function aiNotNeeded(): AIClient {
  return {
    async generateReply() {
      throw new Error('not needed')
    },
    async planHerDay() {
      return { events: [] }
    },
    async generateProactiveTeaser() {
      throw new Error('not needed')
    },
    async generateProactiveSession() {
      throw new Error('not needed')
    },
    async generateFeedPost() {
      throw new Error('not needed')
    },
    async generateFeedBackflow() {
      throw new Error('not needed')
    },
  }
}
