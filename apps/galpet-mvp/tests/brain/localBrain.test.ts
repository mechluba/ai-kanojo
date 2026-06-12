import { describe, expect, it } from 'vitest'

import { MockAIClient } from '../../src/ai/MockAIClient'
import { LocalBrain } from '../../src/brain/LocalBrain'
import { createDefaultRelationshipState, type HerDayEvent, type ProactiveCandidate } from '../../src/domain/types'
import { FallbackLive2DController } from '../../src/live2d/FallbackLive2DController'
import { NullTTSAdapter } from '../../src/presentation/NullTTSAdapter'
import { PresentationOrchestrator } from '../../src/presentation/PresentationOrchestrator'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

describe('LocalBrain', () => {
  it('honors wait action decisions without generating a heroine reply', async () => {
    class ReplyCountingAIClient extends MockAIClient {
      generateReplyCallCount = 0

      override async generateReply(input: Parameters<MockAIClient['generateReply']>[0]) {
        this.generateReplyCallCount += 1
        return super.generateReply(input)
      }
    }

    const storage = new InMemoryStorageAdapter()
    const ai = new ReplyCountingAIClient()
    const brain = new LocalBrain({ storage, ai })
    const now = '2026-06-09T16:56:00.000Z'

    const returned = await brain.receiveUserMessage({ text: '我想说一件事，但是...', now })

    expect(returned).toMatchObject({
      role: 'user',
      source: 'chat',
      text: '我想说一件事，但是...',
    })
    expect(ai.generateReplyCallCount).toBe(0)
    await expect(storage.messages.list()).resolves.toEqual([
      expect.objectContaining({ id: returned.id, role: 'user', source: 'chat' }),
    ])
    await expect(storage.promptLogs.list()).resolves.toEqual([])
    await expect(storage.actionDecisionLogs.list()).resolves.toEqual([
      expect.objectContaining({
        phase: 'passive_reply',
        action: 'wait',
        toolName: 'wait',
        targetIds: [returned.id],
      }),
    ])
  })

  it('honors send_image action decisions without falling through to text reply generation', async () => {
    class ReplyCountingAIClient extends MockAIClient {
      generateReplyCallCount = 0

      override async generateReply(input: Parameters<MockAIClient['generateReply']>[0]) {
        this.generateReplyCallCount += 1
        return super.generateReply(input)
      }
    }

    const storage = new InMemoryStorageAdapter()
    const ai = new ReplyCountingAIClient()
    const brain = new LocalBrain({ storage, ai })
    const now = '2026-06-09T16:56:00.000Z'

    const returned = await brain.receiveUserMessage({ text: '你在甜品店的话，可以发一张自拍给我吗？', now })

    expect(returned).toMatchObject({
      role: 'user',
      source: 'chat',
      text: '你在甜品店的话，可以发一张自拍给我吗？',
    })
    expect(ai.generateReplyCallCount).toBe(0)
    await expect(storage.messages.list()).resolves.toEqual([
      expect.objectContaining({ id: returned.id, role: 'user', source: 'chat' }),
    ])
    await expect(storage.promptLogs.list()).resolves.toEqual([])
    await expect(storage.actionDecisionLogs.list()).resolves.toEqual([
      expect.objectContaining({
        phase: 'passive_reply',
        action: 'send_image',
        toolName: 'generate_image',
        targetIds: [returned.id],
      }),
    ])
  })

  it('lets the user dismiss a day event and terminalizes unopened proactive candidates for that event', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({
      storage,
      ai: new MockAIClient(),
      presentation: new PresentationOrchestrator({
        tts: new NullTTSAdapter(),
        live2d: new FallbackLive2DController(),
      }),
    })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent())
    await storage.proactiveCandidates.save(makeCandidate({ status: 'shown' }))

    const dismissHerDayEvent = (brain as unknown as {
      dismissHerDayEvent?: (input: { eventId: string; now: string }) => Promise<HerDayEvent>
    }).dismissHerDayEvent

    expect(typeof dismissHerDayEvent).toBe('function')
    const dismissed = await dismissHerDayEvent!.call(brain, { eventId: 'event_walk', now })

    expect(dismissed.status).toBe('dismissed')
    await expect(brain.publishFeedFromEvent({ eventId: 'event_walk', now })).rejects.toThrow('HerDayEvent is not publishable')
    await expect(storage.herDayEvents.get('event_walk')).resolves.toMatchObject({ status: 'dismissed' })
    await expect(storage.proactiveCandidates.get('candidate_walk')).resolves.toMatchObject({
      status: 'dismissed',
      dismissedAt: now,
    })

    await brain.tick({ now: '2026-06-09T16:57:00.000Z' })

    await expect(storage.herDayEvents.get('event_walk')).resolves.toMatchObject({ status: 'dismissed' })
  })

  it('writes backend proactive outbox items and agentic traces during tick', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({
      storage,
      ai: new MockAIClient(),
      presentation: new PresentationOrchestrator({
        tts: new NullTTSAdapter(),
        live2d: new FallbackLive2DController(),
      }),
    })
    const now = '2026-06-09T16:56:00.000Z'

    const result = await brain.tick({ now })

    expect(result.reason).toBe('candidate_ready')
    await expect(storage.proactiveOutboxItems.list()).resolves.toEqual([
      expect.objectContaining({
        candidateId: result.bestCandidate?.id,
        deliveryStatus: 'pending',
        teaser: '傍晚有点想和你说说话。',
      }),
    ])
    await expect(storage.agenticRunTraces.list()).resolves.toEqual([
      expect.objectContaining({
        kind: 'proactive_tick',
        status: 'ok',
        steps: expect.arrayContaining([
          expect.objectContaining({ label: 'ProactiveOutbox write', stage: 'outbox' }),
        ]),
      }),
    ])
  })

  it('prebuilds a daily proactive event pool without creating deliverable outbox items', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.environmentSignals.save({
      id: 'env_rain',
      kind: 'weather',
      title: '小镇开始下雨',
      summary: '傍晚有小雨，适合提醒出门带伞。',
      startsAt: now,
      endsAt: '2026-06-09T19:00:00.000Z',
      relevance: 0.9,
      tags: ['weather', 'rain'],
      origin: 'external_api',
    })

    const result = await brain.prepareProactiveCandidatePool({ now })

    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'mock_event_walk', origin: 'ai_generated' }),
      expect.objectContaining({
        id: 'event_weather_env_rain',
        tags: expect.arrayContaining(['source:weather']),
        origin: 'external_api',
      }),
    ]))
    await expect(storage.proactiveSourceRuns.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceId: 'weather',
        outputCandidateIds: ['event_weather_env_rain'],
      }),
    ]))
    await expect(storage.proactiveCandidates.list()).resolves.toEqual([])
    await expect(storage.proactiveOutboxItems.list()).resolves.toEqual([])
    await expect(storage.agenticRunTraces.list()).resolves.toEqual([
      expect.objectContaining({
        kind: 'proactive_prepare',
        status: 'ok',
        steps: expect.arrayContaining([
          expect.objectContaining({ label: 'HerDayPlanner', stage: 'tool_execution' }),
          expect.objectContaining({ label: 'Proactive Source Collector', stage: 'tool_execution' }),
        ]),
      }),
    ])
  })

  it('reuses the prebuilt proactive event pool during tick instead of recollecting sources', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.environmentSignals.save({
      id: 'env_rain',
      kind: 'weather',
      title: '小镇开始下雨',
      summary: '傍晚有小雨，适合提醒出门带伞。',
      startsAt: now,
      endsAt: '2026-06-09T19:00:00.000Z',
      relevance: 0.9,
      tags: ['weather', 'rain'],
      origin: 'external_api',
    })
    await brain.prepareProactiveCandidatePool({ now })
    const sourceRunsBeforeTick = await storage.proactiveSourceRuns.list()

    const result = await brain.tick({ now })

    expect(result.reason).toBe('candidate_ready')
    await expect(storage.proactiveSourceRuns.list()).resolves.toHaveLength(sourceRunsBeforeTick.length)
    await expect(storage.agenticRunTraces.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'proactive_tick',
        steps: expect.arrayContaining([
          expect.objectContaining({
            label: 'Proactive Source Collector',
            status: 'skipped',
            reason: 'reused_prebuilt_pool',
          }),
        ]),
      }),
    ]))
  })

  it('does not rebuild the daily proactive event pool more than once per day', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'

    const first = await brain.prepareProactiveCandidatePool({ now })
    const sourceRunsAfterFirst = await storage.proactiveSourceRuns.list()
    const second = await brain.prepareProactiveCandidatePool({ now: '2026-06-09T18:00:00.000Z' })

    expect(second).toMatchObject({
      status: 'skipped',
      reason: 'daily_pool_already_prepared',
    })
    expect(second.events.map((event) => event.id)).toEqual(first.events.map((event) => event.id))
    await expect(storage.proactiveSourceRuns.list()).resolves.toHaveLength(sourceRunsAfterFirst.length)
    await expect(storage.agenticRunTraces.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'proactive_prepare', status: 'ok' }),
      expect.objectContaining({
        kind: 'proactive_prepare',
        status: 'blocked',
        steps: expect.arrayContaining([
          expect.objectContaining({
            label: 'Daily proactive planning gate',
            status: 'skipped',
            reason: 'daily_pool_already_prepared',
          }),
        ]),
      }),
    ]))
  })

  it('marks matching outbox items as ignored when a proactive candidate is dismissed', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    const tick = await brain.tick({ now })
    const outboxItem = (await storage.proactiveOutboxItems.list())[0]
    expect(outboxItem).toMatchObject({ deliveryStatus: 'pending' })
    await storage.proactiveOutboxItems.save({
      ...outboxItem,
      deliveryStatus: 'delivered',
      deliveredAt: now,
    })

    await brain.dismissProactiveCandidate({
      candidateId: tick.bestCandidate!.id,
      now: '2026-06-09T17:00:00.000Z',
    })

    await expect(storage.proactiveOutboxItems.get(outboxItem.id)).resolves.toMatchObject({
      deliveryStatus: 'ignored',
      ignoredAt: '2026-06-09T17:00:00.000Z',
    })
  })

  it('softens heroine life state after the user ignores a proactive candidate', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    const tick = await brain.tick({ now })

    await brain.dismissProactiveCandidate({
      candidateId: tick.bestCandidate!.id,
      now: '2026-06-09T17:00:00.000Z',
    })

    await expect(storage.heroineLifeStates.list()).resolves.toEqual([
      expect.objectContaining({
        id: 'life_state_current',
        mood: 'calm',
        availability: 'quiet',
        transitionReason: 'proactive_ignored',
        lastInteractionAt: '2026-06-09T17:00:00.000Z',
        recentInteractionIds: expect.arrayContaining([tick.bestCandidate!.id, tick.bestCandidate!.eventId]),
      }),
    ])
  })

  it('lets a user interaction lift the heroine out of a suppressed proactive state', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    const tick = await brain.tick({ now })
    await brain.dismissProactiveCandidate({
      candidateId: tick.bestCandidate!.id,
      now: '2026-06-09T17:00:00.000Z',
    })

    await brain.receiveUserMessage({
      text: '我刚刚回来了，刚才没看到。',
      now: '2026-06-09T17:05:00.000Z',
    })

    await expect(storage.heroineLifeStates.list()).resolves.toEqual([
      expect.objectContaining({
        id: 'life_state_current',
        availability: 'available',
        transitionReason: 'user_interaction',
        lastInteractionAt: '2026-06-09T17:05:00.000Z',
      }),
    ])
    const state = (await storage.heroineLifeStates.list())[0]
    expect(state.suppressedUntil).toBeUndefined()
    expect(state.emotionalValence).toBeGreaterThan(0.35)
    expect(state.proactiveDesire).toBeGreaterThan(0.12)
  })

  it('passes the derived heroine life state into passive reply context', async () => {
    class InspectingAIClient extends MockAIClient {
      replyContext: Record<string, unknown> | undefined

      override async generateReply(input: Parameters<MockAIClient['generateReply']>[0]) {
        this.replyContext = JSON.parse(input.messages[1]?.content ?? '{}')
        return super.generateReply(input)
      }
    }

    const storage = new InMemoryStorageAdapter()
    const ai = new InspectingAIClient()
    const brain = new LocalBrain({ storage, ai })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      summary: '她坐在甜品店里，想拍一张草莓芭菲旁边的自拍。',
      timeWindow: { start: '2026-06-09T16:00:00.000Z', end: '2026-06-09T18:00:00.000Z' },
      mood: 'bright',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      origin: 'ai_generated',
    }))

    await brain.receiveUserMessage({ text: '你现在在做什么？', now })

    expect(ai.replyContext?.heroineLifeState).toMatchObject({
      id: 'life_state_current',
      currentActivity: '甜品店试新品',
      location: 'dessert_shop',
      mood: 'bright',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
    })
    expect(JSON.stringify(ai.replyContext?.contextLayers)).toContain('heroine_life_state')
  })

  it('persists heroine life state and records passive interaction without resetting a continuing activity', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      summary: '她坐在甜品店里，想拍一张草莓芭菲旁边的自拍。',
      timeWindow: { start: '2026-06-09T16:00:00.000Z', end: '2026-06-09T18:00:00.000Z' },
      mood: 'bright',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      origin: 'ai_generated',
    }))

    const firstReply = await brain.receiveUserMessage({ text: '你现在在做什么？', now: '2026-06-09T16:56:00.000Z' })
    const firstState = (await storage.heroineLifeStates.list())[0]
    const firstUserMessage = (await storage.messages.list()).find((message) => message.role === 'user')
    await brain.receiveUserMessage({ text: '那你慢慢吃。', now: '2026-06-09T17:10:00.000Z' })

    await expect(storage.heroineLifeStates.list()).resolves.toEqual([
      expect.objectContaining({
        id: 'life_state_current',
        currentActivity: '甜品店试新品',
        location: 'dessert_shop',
        enteredAt: firstState.enteredAt,
        transitionReason: 'user_interaction',
        lastInteractionAt: '2026-06-09T17:10:00.000Z',
        recentInteractionIds: expect.arrayContaining([firstUserMessage?.id, firstReply.id]),
      }),
    ])
  })

  it('uses the derived heroine life state as a proactive media-intent source', async () => {
    class PhotoPlanningAIClient extends MockAIClient {
      override async planHerDay(input: Parameters<MockAIClient['planHerDay']>[0]) {
        void input
        return {
          events: [{
            id: 'event_cafe_photo',
            title: '甜品店试新品',
            summary: '她坐在甜品店里，想拍一张草莓芭菲旁边的自拍。',
            timeWindow: { start: '2026-06-09T16:00:00.000Z', end: '2026-06-09T18:00:00.000Z' },
            mood: 'bright',
            tags: ['dessert', 'location:dessert_shop', 'body:okay'],
            contactDesire: 0.8,
            interruptionRisk: 0.16,
            memoryAnchors: ['mem_dessert'],
            mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
            status: 'active' as const,
          }],
        }
      }
    }

    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new PhotoPlanningAIClient() })
    const now = '2026-06-09T16:56:00.000Z'

    const result = await brain.prepareProactiveCandidatePool({ now })

    expect(result.sourceEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'event_media_intent_life_state_current',
        tags: expect.arrayContaining(['source:media_intent', 'selfie', 'location:dessert_shop']),
        mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
        memoryAnchors: ['life_state_current', 'event_cafe_photo', 'mem_dessert'],
      }),
    ]))
    await expect(storage.proactiveSourceRuns.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceId: 'media_intent',
        outputCandidateIds: ['event_media_intent_life_state_current'],
      }),
    ]))
  })

  it('carries photo media intents into an opened proactive session', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_media_intent_life_state_current',
      title: '想发一张现在的照片',
      summary: '甜品店试新品；草莓芭菲旁边的近景自拍',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      tags: ['source:media_intent', 'selfie', 'location:dessert_shop'],
    }))
    await storage.proactiveCandidates.save(makeCandidate({
      id: 'candidate_media_intent',
      eventId: 'event_media_intent_life_state_current',
      status: 'shown',
      teaser: '我刚刚拍了一张照片，想给你看看。',
    }))

    const session = await brain.openProactiveCandidate({
      candidateId: 'candidate_media_intent',
      now,
    })

    expect(session.media).toEqual(expect.arrayContaining([
      { kind: 'image', description: '草莓芭菲旁边的近景自拍' },
    ]))
  })

  it('passes heroine life state into proactive session generation', async () => {
    class InspectingAIClient extends MockAIClient {
      sessionContext: Record<string, unknown> | undefined

      override async generateProactiveSession(input: Parameters<MockAIClient['generateProactiveSession']>[0]) {
        this.sessionContext = JSON.parse(input.messages[0]?.content ?? '{}')
        return super.generateProactiveSession(input)
      }
    }

    const storage = new InMemoryStorageAdapter()
    const ai = new InspectingAIClient()
    const brain = new LocalBrain({ storage, ai })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      summary: '她坐在甜品店里，想拍一张草莓芭菲旁边的自拍。',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
    }))
    await storage.proactiveCandidates.save(makeCandidate({
      id: 'candidate_cafe_photo',
      eventId: 'event_cafe_photo',
      status: 'shown',
      teaser: '我刚刚拍了一张照片，想给你看看。',
    }))

    await brain.openProactiveCandidate({
      candidateId: 'candidate_cafe_photo',
      now,
    })

    expect(ai.sessionContext?.heroineLifeState).toMatchObject({
      id: 'life_state_current',
      currentActivity: '甜品店试新品',
      location: 'dessert_shop',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
    })
  })

  it('passes heroine life state into proactive continuation replies', async () => {
    class InspectingAIClient extends MockAIClient {
      continuationContext: Record<string, unknown> | undefined

      override async generateReply(input: Parameters<MockAIClient['generateReply']>[0]) {
        if (input.messages.some((message) => message.content.includes('proactive_free_input'))) {
          this.continuationContext = JSON.parse(input.messages[1]?.content ?? '{}')
        }
        return super.generateReply(input)
      }
    }

    const storage = new InMemoryStorageAdapter()
    const ai = new InspectingAIClient()
    const brain = new LocalBrain({ storage, ai })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      summary: '她坐在甜品店里，想拍一张草莓芭菲旁边的自拍。',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
    }))
    await storage.proactiveCandidates.save(makeCandidate({
      id: 'candidate_cafe_photo',
      eventId: 'event_cafe_photo',
      status: 'shown',
      teaser: '我刚刚拍了一张照片，想给你看看。',
    }))
    const session = await brain.openProactiveCandidate({ candidateId: 'candidate_cafe_photo', now })

    await brain.receiveProactiveMessage({
      sessionId: session.id,
      text: '给我看看你那边的样子',
      now: '2026-06-09T16:58:00.000Z',
    })

    expect(ai.continuationContext?.heroineLifeState).toMatchObject({
      id: 'life_state_current',
      currentActivity: '甜品店试新品',
      location: 'dessert_shop',
    })
  })

  it('carries photo media intents into feed posts generated from life-state events', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_social_photo',
      title: '甜品店试新品',
      summary: '她想把草莓芭菲旁边的自拍发成一条小动态。',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      tags: ['source:media_intent', 'selfie', 'feed'],
    }))

    const post = await brain.publishFeedFromEvent({ eventId: 'event_social_photo', now })

    expect(post.media).toEqual(expect.arrayContaining([
      { kind: 'image', description: '草莓芭菲旁边的近景自拍' },
    ]))
  })

  it('stores structured state extraction outputs after a passive reply', async () => {
    class StateExtractingAIClient extends MockAIClient {
      override async extractMemories() {
        return {
          memories: [],
          userProfilePatch: {
            activeHours: { startHour: 21, endHour: 24 },
            sensitivities: ['被催'],
            confidence: 0.9,
          },
          userScheduleItems: [
            {
              title: '明天面试',
              summary: '用户明天有重要的面试',
              timeWindow: {
                start: '2026-06-10T09:00:00.000Z',
                end: '2026-06-10T10:00:00.000Z',
              },
              kind: 'interview' as const,
              importance: 0.9,
              interruptionRisk: 0.8,
              memoryAnchors: [],
              confidence: 0.9,
            },
          ],
          relationshipSignals: [
            { kind: 'trust' as const, summary: '用户愿意告诉她面试安排', delta: 2, confidence: 0.8 },
          ],
          storyTriggerSignals: [],
        }
      }
    }
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new StateExtractingAIClient() })
    const now = '2026-06-09T16:56:00.000Z'

    await brain.receiveUserMessage({ text: '我明天有重要的面试。我一般晚上九点后才回消息，别催我。', now })

    await expect(storage.userScheduleItems.list()).resolves.toEqual([
      expect.objectContaining({ title: '明天面试', kind: 'interview', origin: 'memory_extraction' }),
    ])
    await expect(storage.userProfiles.list()).resolves.toEqual([
      expect.objectContaining({ activeHours: { startHour: 21, endHour: 24 }, sensitivities: ['被催'] }),
    ])
    await expect(storage.relationshipSignals.list()).resolves.toEqual([
      expect.objectContaining({ kind: 'trust', delta: 2 }),
    ])
    await expect(storage.stateExtractionRuns.list()).resolves.toEqual([
      expect.objectContaining({
        outputUserScheduleIds: expect.any(Array),
        outputRelationshipSignalIds: expect.any(Array),
      }),
    ])
  })

  it('prebuilds a touch reaction deck from current life state and relationship stage', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      summary: '她坐在甜品店里，手边放着草莓芭菲和笔记本。',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
    }))

    const deck = await brain.prepareTouchReactionDeck({ now })

    expect(deck).toMatchObject({
      basedOnLifeStateId: 'life_state_current',
      basedOnRelationshipStage: 'stranger',
      scene: 'dessert_shop',
    })
    expect(deck.hotspots).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'cup', target: 'object', enabled: true, minRelationshipStage: 'stranger' }),
      expect.objectContaining({ id: 'face', target: 'body', minRelationshipStage: 'friend' }),
    ]))
    await expect(storage.touchReactionDecks.list()).resolves.toEqual([
      expect.objectContaining({ id: deck.id, scene: 'dessert_shop' }),
    ])
  })

  it('blocks body touch when relationship stage is not close enough and records a realtime touch log', async () => {
    const storage = new InMemoryStorageAdapter()
    const brain = new LocalBrain({ storage, ai: new MockAIClient() })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
    }))
    const deck = await brain.prepareTouchReactionDeck({ now })

    const result = await brain.receiveTouchInput({
      deckId: deck.id,
      hotspotId: 'face',
      gesture: 'tap',
      now: '2026-06-09T16:57:00.000Z',
    })

    expect(result.log).toMatchObject({
      deckId: deck.id,
      hotspotId: 'face',
      outcome: 'boundary',
      hapticPattern: 'none',
    })
    expect(result.message?.text).toContain('还不太可以')
    await expect(storage.touchInputLogs.list()).resolves.toEqual([
      expect.objectContaining({ outcome: 'boundary', hotspotId: 'face' }),
    ])
    await expect(storage.actionDecisionLogs.list()).resolves.toEqual([
      expect.objectContaining({
        phase: 'touch_input',
        action: 'touch_reaction',
        toolName: 'touch_reaction',
      }),
    ])
  })

  it('plays a prebuilt touch reaction with presentation and haptic metadata when allowed', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.relationship.save({
      ...createDefaultRelationshipState('2026-06-09T16:56:00.000Z'),
      affection: 44,
      trust: 38,
      familiarity: 22,
      stage: 'friend',
      mood: 'bright',
    })
    const brain = new LocalBrain({
      storage,
      ai: new MockAIClient(),
      presentation: new PresentationOrchestrator({
        tts: new NullTTSAdapter(),
        live2d: new FallbackLive2DController(),
      }),
    })
    const now = '2026-06-09T16:56:00.000Z'
    await storage.herDayEvents.save(makeDayEvent({
      id: 'event_cafe_photo',
      title: '甜品店试新品',
      tags: ['dessert', 'location:dessert_shop', 'body:okay'],
    }))
    const deck = await brain.prepareTouchReactionDeck({ now })

    const result = await brain.receiveTouchInput({
      deckId: deck.id,
      hotspotId: 'hand',
      gesture: 'tap',
      now: '2026-06-09T16:57:00.000Z',
    })

    expect(result.log).toMatchObject({
      outcome: 'accept',
      hapticPattern: 'light_tick',
      reactionPlanId: expect.any(String),
    })
    expect(result.message).toMatchObject({ role: 'heroine', source: 'touch' })
    expect(result.presentation).toMatchObject({
      messageId: result.message?.id,
      live2d: { expression: 'shy' },
    })
    await expect(storage.replyPresentations.list()).resolves.toHaveLength(1)
    await expect(storage.relationshipSignals.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'trust', evidenceMessageIds: [result.log.id] }),
    ]))
  })
})

function makeDayEvent(overrides: Partial<HerDayEvent> = {}): HerDayEvent {
  return {
    id: 'event_walk',
    title: '傍晚散步',
    summary: '她傍晚想出去走走。',
    timeWindow: {
      start: '2026-06-09T16:00:00.000Z',
      end: '2026-06-09T19:00:00.000Z',
    },
    mood: 'gentle',
    tags: ['walk'],
    contactDesire: 0.86,
    interruptionRisk: 0.18,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
    ...overrides,
  }
}

function makeCandidate(overrides: Partial<ProactiveCandidate> = {}): ProactiveCandidate {
  return {
    id: 'candidate_walk',
    eventId: 'event_walk',
    score: 0.7,
    reason: 'event_contact_desire',
    risk: 0.18,
    teaser: '傍晚有点想和你说说话。',
    status: 'candidate',
    createdAt: '2026-06-09T16:55:00.000Z',
    ...overrides,
  }
}
