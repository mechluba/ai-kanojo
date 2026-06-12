import { describe, expect, it } from 'vitest'

import { MockAIClient } from '../../src/ai/MockAIClient'
import type { ImageGenerationAdapter } from '../../src/memory-lab/imageGenerationAdapter'
import type { TTSAdapter } from '../../src/presentation/TTSAdapter'
import {
  createMemoryLabRuntime,
  acceptMemoryLabCharacterLoreCandidate,
  continueMemoryLabProactiveMessage,
  dismissMemoryLabBestCandidate,
  memoryLabScenarioPresets,
  openMemoryLabBestCandidate,
  runMemoryLabInfoCollect,
  runMemoryLabPlanning,
  runMemoryLabPassiveReply,
  runMemoryLabTick,
  runMemoryLabTouchInput,
  prepareMemoryLabTouchDeck,
} from '../../src/memory-lab/labRuntime'

describe('real-chain Memory Lab runtime', () => {
  it('seeds an isolated LocalBrain sandbox and runs passive replies through the real core loop', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '感觉大家都在往前走，只有我一直停在原地。',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('ok')
    expect(result.action).toBe('passive_reply')
    expect(result.reply?.source).toBe('chat')
    expect(result.reply?.text).toContain('慢慢待一会儿')
    expect(result.trace.steps).toMatchObject([
      { label: 'LocalBrain.receiveUserMessage', status: 'ok' },
    ])
    expect('agentic' in result.trace).toBe(false)
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'message', label: 'Message Ingested', status: 'ok' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'reply' }),
      expect.objectContaining({ stage: 'planner', label: 'PassiveReplyPlanner', status: 'ok', toolName: 'passive_planner' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool reply', status: 'ok', toolName: 'reply' }),
      expect.objectContaining({ stage: 'replyer', label: 'Replyer generateReply', status: 'ok', toolName: 'reply' }),
      expect.objectContaining({ stage: 'presentation', label: 'Presentation TTS', status: 'ok' }),
      expect.objectContaining({ stage: 'memory', label: 'MemoryExtractor', status: 'ok' }),
    ]))
    expect(result.trace.executionLogs.find((log) => log.label === 'PassiveReplyPlanner')?.detail).toContain('suppressed=')
    expect(result.trace.executionLogs.find((log) => log.label === 'PassiveReplyPlanner')?.detail).toContain('user_schedule')
    expect(result.trace.aiCalls.map((call) => call.kind)).toEqual(['reply', 'memory_extraction'])
    expect(result.trace.layerTrace?.characterBiography.map((event) => event.id)).toContain(
      'nagisa_012_school_life_interrupted',
    )
    expect(result.trace.layerTrace?.userMemories.map((memory) => memory.id)).toContain('mem_user_falling_behind')
    expect(result.trace.layerTrace?.contextLayers.map((layer) => layer.sourceId)).toContain('user_profile')
    expect(result.trace.layerTrace?.userProfile).toMatchObject({ id: 'user_profile_main' })
    expect(result.trace.layerTrace?.userSchedule).toEqual([])
    expect(result.trace.layerTrace?.storyArcs).toEqual([])
    expect(result.trace.layerTrace?.environmentSignals).toEqual([])
    expect(result.trace.layerTrace?.heroineLifeState).toMatchObject({ id: 'life_state_current' })
    expect(result.storageDiff.newMessages.map((message) => message.role)).toEqual(['user', 'heroine'])
    expect(result.storageDiff.newHeroineLifeStates).toEqual([
      expect.objectContaining({ id: 'life_state_current', transitionReason: 'user_interaction' }),
    ])
    expect(result.storageDiff.newHeroineLifeStateHistory).toEqual(expect.arrayContaining([
      expect.objectContaining({ transitionReason: 'user_interaction' }),
    ]))
    expect(result.storageDiff.newPromptLogs.map((log) => log.kind)).toEqual(['reply', 'memory_extraction'])
    expect(result.storageDiff.newActionDecisionLogs).toMatchObject([
      {
        phase: 'passive_reply',
        action: 'reply_text',
        toolName: 'reply',
      },
    ])
  })

  it('lets the passive planner include user schedule only when the current turn asks for it', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '明天面试，有点害怕。',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('ok')
    expect(result.trace.layerTrace?.userSchedule).toMatchObject([{ id: 'user_schedule_interview' }])
  })

  it('writes canonical run snapshots for Memory Lab passive replies', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      tts: new CapturingRuntimeTTSAdapter(),
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    await runMemoryLabPassiveReply(runtime, {
      text: '感觉大家都在往前走，只有我一直停在原地。',
      now: runtime.scenario.now,
      source: 'companion-lab',
    })

    const runs = await runtime.storage.runSnapshots.list()
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      action: 'passive_reply',
      source: 'companion-lab',
      status: 'ok',
      trigger: {
        kind: 'user_text',
        text: '感觉大家都在往前走，只有我一直停在原地。',
      },
    })
    expect(runs[0].steps).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'LocalBrain.receiveUserMessage', status: 'ok' }),
    ]))
    expect(runs[0].toolCalls).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'context', toolName: 'ContextBuilder', status: 'ok' }),
      expect.objectContaining({ kind: 'ai', toolName: 'reply', status: 'ok' }),
      expect.objectContaining({ kind: 'ai', toolName: 'memory_extraction', status: 'ok' }),
      expect.objectContaining({ kind: 'tts', toolName: 'synthesize', status: 'ok' }),
      expect.objectContaining({ kind: 'presentation', toolName: 'Presentation TTS', status: 'ok' }),
    ]))
    expect(runs[0].stateMutations).toEqual(expect.arrayContaining([
      expect.objectContaining({ entityType: 'message', operation: 'create' }),
      expect.objectContaining({ entityType: 'promptLog', operation: 'create' }),
      expect.objectContaining({ entityType: 'replyPresentation', operation: 'create' }),
      expect.objectContaining({ entityType: 'relationship', operation: 'update' }),
    ]))
  })

  it('records failed TTS text in run snapshots instead of losing the spoken payload', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      tts: new FailingRuntimeTTSAdapter(),
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '感觉大家都在往前走，只有我一直停在原地。',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('ok')
    expect(result.trace.ttsCalls).toMatchObject([
      {
        status: 'error',
        error: expect.stringContaining('tts provider down'),
      },
    ])
    const runs = await runtime.storage.runSnapshots.list()
    expect(runs[0].toolCalls).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'tts', status: 'error', error: expect.stringContaining('tts provider down') }),
    ]))
    expect(runs[0].suppressedTexts).toEqual([
      expect.objectContaining({
        source: 'failed_tts',
        originalText: expect.stringContaining('慢慢待一会儿'),
        reason: expect.stringContaining('tts provider down'),
      }),
    ])
  })

  it('marks a passive reply as failed when the real AI call fails instead of treating LocalBrain fallback as success', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: {
        ...new MockAIClient(),
        async generateReply() {
          throw Object.assign(new Error('real provider failed'), { requestId: 'req_failed_reply' })
        },
      },
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '感觉大家都在往前走，只有我一直停在原地。',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('error')
    expect(result.error).toContain('real provider failed')
    expect(result.reply).toBeUndefined()
    expect(result.trace.aiCalls).toMatchObject([
      { kind: 'reply', status: 'error', requestId: 'req_failed_reply' },
    ])
    expect('agentic' in result.trace).toBe(false)
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'reply' }),
      expect.objectContaining({ stage: 'replyer', label: 'Replyer generateReply', status: 'error', toolName: 'reply' }),
    ]))
    expect(result.storageDiff.newPromptLogs).toMatchObject([
      { kind: 'reply', status: 'error', requestId: 'req_failed_reply' },
    ])
  })

  it('treats passive wait decisions as no-reply runs instead of displaying the user message as heroine output', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '我想说一件事，但是...',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('ok')
    expect(result.reply).toBeUndefined()
    expect('agentic' in result.trace).toBe(false)
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'message', label: 'Message Ingested', status: 'ok' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'wait' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool wait', status: 'ok', toolName: 'wait' }),
    ]))
    expect(result.trace.aiCalls).toEqual([])
    expect(result.storageDiff.newPromptLogs).toEqual([])
    expect(result.storageDiff.newActionDecisionLogs).toEqual([
      expect.objectContaining({
        phase: 'passive_reply',
        action: 'wait',
        toolName: 'wait',
      }),
    ])
  })

  it('runs image generation after a passive selfie request selected by the action center', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      image: new ReadyImageAdapter(),
      mode: 'fixture',
      scenarioId: 'active_care',
    })

    const result = await runMemoryLabPassiveReply(runtime, {
      text: '你在甜品店的话，可以发一张自拍给我吗？',
      now: runtime.scenario.now,
    })

    expect(result.status).toBe('ok')
    expect(result.storageDiff.newActionDecisionLogs).toMatchObject([
      {
        phase: 'passive_reply',
        action: 'send_image',
        toolName: 'generate_image',
      },
    ])
    expect(result.generatedImages).toMatchObject([
      {
        provider: 'test-image',
        status: 'ready',
        imageUrl: 'https://example.test/dessert-selfie.png',
      },
    ])
    expect(result.trace.imageCalls).toMatchObject([
      {
        kind: 'image_generation',
        status: 'ok',
        provider: 'test-image',
      },
    ])
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'message', label: 'Message Ingested', status: 'ok' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'generate_image' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool generate_image', status: 'ok', toolName: 'generate_image' }),
    ]))
    const imagePrompt = result.trace.imageCalls[0]?.request.prompt ?? ''
    expect(JSON.stringify(result.trace.imageCalls)).toContain('contextual')
    expect(imagePrompt).toContain('图像场景必须从上下文推断')
    expect(imagePrompt).toContain('你在甜品店的话，可以发一张自拍给我吗？')
    expect(imagePrompt).toContain('env_rain_tomorrow')
    expect(imagePrompt).not.toContain('她坐在甜品店靠窗位置')
  })

  it('runs proactive tick and opening through the real day-planning, judging, teaser, and session chain', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'active_care',
    })

    const tick = await runMemoryLabTick(runtime, { now: runtime.scenario.now })
    expect(tick.status).toBe('ok')
    expect(tick.proactiveResult?.reason).toBe('candidate_ready')
    expect(tick.proactiveResult?.bestCandidate?.status).toBe('shown')
    expect(tick.trace.aiCalls.map((call) => call.kind)).toEqual(['day_planning', 'proactive_teaser'])
    expect(tick.trace.steps).toMatchObject([
      { label: 'LocalBrain.tick', status: 'ok' },
    ])
    expect('agentic' in tick.trace).toBe(false)
    expect(tick.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'source', status: 'ok' }),
      expect.objectContaining({ stage: 'timing_gate', label: 'Proactive Tick Gate', status: 'ok' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'show_proactive_teaser' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool show_proactive_teaser', status: 'ok', toolName: 'show_proactive_teaser' }),
      expect.objectContaining({ stage: 'planner', label: 'ProactiveEngine', status: 'ok' }),
    ]))
    expect(tick.storageDiff.newDecisionLogs).toMatchObject([{ reason: 'candidate_ready' }])
    expect(tick.storageDiff.newActionDecisionLogs).toMatchObject([
      {
        phase: 'proactive_tick',
        action: 'show_proactive_teaser',
        toolName: 'show_proactive_teaser',
      },
    ])

    const opened = await openMemoryLabBestCandidate(runtime, { now: runtime.scenario.now })
    expect(opened.status).toBe('ok')
    expect(opened.session?.openingMessages[0]?.source).toBe('proactive')
    expect(opened.trace.steps).toMatchObject([
      { label: 'LocalBrain.openProactiveCandidate', status: 'ok' },
    ])
    expect('agentic' in opened.trace).toBe(false)
    expect(opened.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'open_proactive_chat' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool open_proactive_chat', status: 'ok', toolName: 'open_proactive_chat' }),
      expect.objectContaining({ stage: 'presentation', label: 'Presentation TTS', status: 'ok' }),
    ]))
    expect(opened.trace.aiCalls.map((call) => call.kind)).toEqual(['proactive_session'])
    expect(opened.storageDiff.newMessages.map((message) => message.source)).toEqual(['proactive'])
    expect(opened.storageDiff.newActionDecisionLogs).toMatchObject([
      {
        phase: 'proactive_open',
        action: 'open_proactive_chat',
        toolName: 'open_proactive_chat',
      },
    ])

    if (!opened.session) {
      throw new Error('Expected proactive session to open in memory lab runtime')
    }

    const continued = await continueMemoryLabProactiveMessage(runtime, {
      sessionId: opened.session.id,
      text: '我想继续听你说。',
      now: runtime.scenario.now,
    })
    expect(continued.status).toBe('ok')
    expect(continued.action).toBe('proactive_reply')
    expect(continued.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        stage: 'planner',
        label: 'ActionDecisionCenter',
        status: 'ok',
        toolName: 'continue_proactive_chat',
      }),
      expect.objectContaining({
        stage: 'tool',
        label: 'Tool continue_proactive_chat',
        status: 'ok',
        toolName: 'continue_proactive_chat',
      }),
      expect.objectContaining({ stage: 'replyer', label: 'Replyer generateReply', status: 'ok', toolName: 'reply' }),
    ]))
    expect(continued.storageDiff.newActionDecisionLogs).toMatchObject([
      {
        phase: 'proactive_continue',
        action: 'continue_proactive_chat',
        toolName: 'continue_proactive_chat',
      },
    ])
  })

  it('dismisses the current proactive candidate and records ignored outbox state', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'real',
      scenarioId: 'active_care',
      externalSignalConfig: {
        weather: { enabled: false, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
        rss: { enabled: false, feeds: [] },
      },
    })
    const tick = await runMemoryLabTick(runtime, { now: runtime.scenario.now })
    expect(tick.proactiveResult?.bestCandidate?.id).toBeTruthy()

    const dismissed = await dismissMemoryLabBestCandidate(runtime, { now: '2026-06-09T17:00:00.000Z' })

    expect(dismissed.status).toBe('ok')
    expect(dismissed.storageDiff.changedProactiveOutboxItems).toEqual([
      expect.objectContaining({
        deliveryStatus: 'ignored',
        ignoredAt: '2026-06-09T17:00:00.000Z',
      }),
    ])
    expect(dismissed.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        stage: 'outbox',
        label: 'Proactive Outbox Delivery',
        status: 'skipped',
        reason: 'ignored',
      }),
    ]))
  })

  it('runs day planning as its own lab action and stores generated character schedule events', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'active_care',
    })

    const result = await runMemoryLabPlanning(runtime, { now: runtime.scenario.now })

    expect(result.status).toBe('ok')
    expect(result.action).toBe('day_planning')
    expect(result.trace.aiCalls.map((call) => call.kind)).toEqual(['day_planning'])
    expect(result.storageDiff.newDayEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'mock_event_walk', activityType: 'walk', origin: 'ai_generated' }),
    ]))
    expect(result.storageDiff.newDayEvents[0]?.timeWindow.start).toBe('2026-06-09T00:00:00.000Z')
    expect(result.storageDiff.newDayEvents.at(-1)?.timeWindow.end).toBe('2026-06-10T00:00:00.000Z')
    expect(await runtime.storage.herDayEvents.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'mock_event_walk' }),
    ]))
  })

  it('prebuilds and triggers touch reactions through Memory Lab runtime without AI reply generation', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'active_care',
    })
    const deckResult = await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now })
    expect(deckResult.status).toBe('ok')
    expect(deckResult.storageDiff.newTouchReactionDecks).toEqual([
      expect.objectContaining({ basedOnLifeStateId: 'life_state_current' }),
    ])

    const touch = await runMemoryLabTouchInput(runtime, {
      deckId: deckResult.touchDeck!.id,
      hotspotId: 'hand',
      gesture: 'tap',
      now: runtime.scenario.now,
    })

    expect(touch.status).toBe('ok')
    expect(touch.action).toBe('touch_input')
    expect(touch.trace.aiCalls).toEqual([])
    expect(touch.storageDiff.newTouchInputLogs).toEqual([
      expect.objectContaining({ hotspotId: 'hand', outcome: 'accept' }),
    ])
    expect(touch.storageDiff.newMessages).toEqual([
      expect.objectContaining({ source: 'touch' }),
    ])
    expect(touch.storageDiff.newPresentations).toHaveLength(1)
  })

  it('keeps touch action narration out of the synthesized voice text', async () => {
    const tts = new CapturingRuntimeTTSAdapter()
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      tts,
      mode: 'fixture',
      scenarioId: 'active_care',
    })
    const deckResult = await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now })

    const touch = await runMemoryLabTouchInput(runtime, {
      deckId: deckResult.touchDeck!.id,
      hotspotId: 'hand',
      gesture: 'tap',
      now: runtime.scenario.now,
    })

    expect(touch.reply?.text).toBe('她轻轻停了一下，小声说：别突然碰啦，我会有点不好意思。')
    expect(tts.lastInput?.text).toBe('别突然碰啦，我会有点不好意思。')
  })

  it('uses stored external signals during proactive tick instead of collecting them live', async () => {
    const originalFetch = globalThis.fetch
    const fetcher = vi.fn(async (url: RequestInfo | URL) => {
      const textUrl = String(url)
      if (textUrl.includes('api.open-meteo.com')) {
        return new Response(JSON.stringify({
          current: {
            time: '2026-06-09T16:30',
            temperature_2m: 22,
            precipitation: 1.2,
            rain: 1.2,
            weather_code: 61,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response('<rss><channel><item><title>AI 产品新闻</title><description>新的 AI 产品发布。</description></item></channel></rss>', {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      })
    }) as typeof fetch
    globalThis.fetch = fetcher
    try {
      const runtime = await createMemoryLabRuntime({
        ai: new MockAIClient(),
        externalSignalConfig: {
          weather: {
            enabled: true,
            latitude: 31.2304,
            longitude: 121.4737,
            timezone: 'Asia/Shanghai',
            label: 'Shanghai',
          },
          rss: {
            enabled: true,
            feeds: [{ id: 'tech_test', label: '科技新闻', url: 'https://example.test/rss.xml', tags: ['news', 'tech'] }],
          },
        },
        mode: 'real',
        scenarioId: 'active_care',
      })

      const collect = await runMemoryLabInfoCollect(runtime, { now: runtime.scenario.now })
      const fetchCountAfterCollect = fetcher.mock.calls.length
      const result = await runMemoryLabTick(runtime, { now: runtime.scenario.now })

      expect(collect.status).toBe('ok')
      expect(collect.storageDiff.newExternalSignalRuns).toEqual(expect.arrayContaining([
        expect.objectContaining({ providerId: 'open_meteo_weather', status: 'ok' }),
        expect.objectContaining({ providerId: 'rss_tech_test', status: 'ok' }),
      ]))
      expect(result.status).toBe('ok')
      expect(fetcher).toHaveBeenCalledTimes(fetchCountAfterCollect)
      expect(result.storageDiff.newExternalSignalRuns).toHaveLength(0)
      expect(result.storageDiff.newProactiveSourceRuns.map((run) => run.sourceId)).toEqual(expect.arrayContaining([
        'weather',
        'news',
        'user_schedule',
        'promise',
        'recent_chat',
      ]))
      expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
        expect.objectContaining({ stage: 'source', label: '天气', status: 'ok' }),
        expect.objectContaining({ stage: 'source', label: '新闻/兴趣源', status: 'ok' }),
      ]))
      const [environmentSignals, dayEvents] = await Promise.all([
        runtime.storage.environmentSignals.list(),
        runtime.storage.herDayEvents.list(),
      ])
      expect(environmentSignals.some((signal) => signal.origin === 'external_api')).toBe(true)
      expect(environmentSignals.some((signal) => signal.origin === 'external_api')).toBe(true)
      expect(dayEvents.some((event) => event.origin === 'scenario_seed')).toBe(false)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('keeps day planning offline from live external collection and only reads stored signals', async () => {
    const originalFetch = globalThis.fetch
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch
    globalThis.fetch = fetcher
    try {
      const runtime = await createMemoryLabRuntime({
        ai: new MockAIClient(),
        mode: 'real',
        scenarioId: 'active_care',
        externalSignalConfig: {
          weather: { enabled: true, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
          rss: { enabled: true, feeds: [{ id: 'tech_test', label: '科技新闻', url: 'https://example.test/rss.xml', tags: ['news', 'tech'] }] },
        },
      })

      const result = await runMemoryLabPlanning(runtime, { now: runtime.scenario.now })

      expect(result.status).toBe('ok')
      expect(fetcher).not.toHaveBeenCalled()
      expect(result.storageDiff.newExternalSignalRuns).toHaveLength(0)
      expect(result.trace.executionLogs.some((log) => log.stage === 'external')).toBe(false)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('collects environment and information-circle signals in a separate run', async () => {
    const originalFetch = globalThis.fetch
    const fetcher = vi.fn(async (url: RequestInfo | URL) => {
      const textUrl = String(url)
      if (textUrl.includes('api.open-meteo.com')) {
        return new Response(JSON.stringify({
          current: {
            time: '2026-06-09T08:00',
            temperature_2m: 24,
            precipitation: 0,
            rain: 0,
            weather_code: 1,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response('<rss><channel><item><title>AI 产品新闻</title><description>新的 AI 产品发布。</description></item></channel></rss>', {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      })
    }) as typeof fetch
    globalThis.fetch = fetcher
    try {
      const runtime = await createMemoryLabRuntime({
        ai: new MockAIClient(),
        mode: 'real',
        scenarioId: 'active_care',
        externalSignalConfig: {
          weather: { enabled: true, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
          rss: { enabled: true, feeds: [{ id: 'tech_test', label: '科技新闻', url: 'https://example.test/rss.xml', tags: ['news', 'tech'] }] },
        },
      })

      const result = await runMemoryLabInfoCollect(runtime, { now: runtime.scenario.now })

      expect(result.action).toBe('info_collect')
      expect(result.status).toBe('ok')
      expect(result.storageDiff.newExternalSignalRuns).toEqual(expect.arrayContaining([
        expect.objectContaining({ providerId: 'open_meteo_weather', status: 'ok' }),
        expect.objectContaining({ providerId: 'rss_tech_test', status: 'ok' }),
      ]))
      expect(result.storageDiff.newEnvironmentSignals.some((signal) => signal.origin === 'external_api')).toBe(true)
      expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
        expect.objectContaining({ stage: 'external', label: 'Open-Meteo Shanghai', status: 'ok' }),
        expect.objectContaining({ stage: 'external', label: '科技新闻', status: 'ok' }),
      ]))
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('keeps information collection usable when one optional provider fails', async () => {
    const originalFetch = globalThis.fetch
    const fetcher = vi.fn(async (url: RequestInfo | URL) => {
      const textUrl = String(url)
      if (textUrl.includes('api.open-meteo.com')) {
        return new Response(JSON.stringify({
          current: {
            time: '2026-06-09T08:00',
            temperature_2m: 24,
            precipitation: 0,
            rain: 0,
            weather_code: 1,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (textUrl.includes('blocked.test')) {
        return new Response('forbidden', { status: 403 })
      }
      return new Response('<rss><channel><item><title>AI 产品新闻</title><description>新的 AI 产品发布。</description></item></channel></rss>', {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      })
    }) as typeof fetch
    globalThis.fetch = fetcher
    try {
      const runtime = await createMemoryLabRuntime({
        ai: new MockAIClient(),
        mode: 'real',
        scenarioId: 'active_care',
        externalSignalConfig: {
          weather: { enabled: true, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
          rss: {
            enabled: true,
            feeds: [
              { id: 'tech_test', label: '科技新闻', url: 'https://example.test/rss.xml', tags: ['news', 'tech'] },
              { id: 'blocked_test', label: '坏掉的信息源', url: 'https://blocked.test/rss.xml', tags: ['news'] },
            ],
          },
        },
      })

      const result = await runMemoryLabInfoCollect(runtime, { now: runtime.scenario.now })

      expect(result.status).toBe('ok')
      expect(result.error).toBeUndefined()
      expect(result.trace.steps[0].detail).toContain('成功 2')
      expect(result.trace.steps[0].detail).toContain('失败 1')
      expect(result.storageDiff.newExternalSignalRuns).toEqual(expect.arrayContaining([
        expect.objectContaining({ providerId: 'open_meteo_weather', status: 'ok' }),
        expect.objectContaining({ providerId: 'rss_tech_test', status: 'ok' }),
        expect.objectContaining({ providerId: 'rss_blocked_test', status: 'error', error: expect.stringContaining('403') }),
      ]))
      expect(result.storageDiff.newEnvironmentSignals.length).toBeGreaterThan(0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('runs proactive tick through the Memory Lab scheduler and records outbox delivery traces', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'real',
      scenarioId: 'active_care',
      externalSignalConfig: {
        weather: { enabled: false, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
        rss: { enabled: false, feeds: [] },
      },
    })

    const result = await runMemoryLabTick(runtime, { now: runtime.scenario.now })

    expect(result.status).toBe('ok')
    expect(result.storageDiff.newProactiveOutboxItems).toEqual([
      expect.objectContaining({ deliveryStatus: 'delivered', deliveredAt: runtime.scenario.now }),
    ])
    expect(result.storageDiff.newAgenticRunTraces).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'proactive_tick' }),
      expect.objectContaining({
        kind: 'scheduler_tick',
        steps: expect.arrayContaining([
          expect.objectContaining({ label: 'ExternalSignalService read stored signals' }),
          expect.objectContaining({ label: 'LocalBrain.tick' }),
          expect.objectContaining({ label: 'ProactiveOutboxDelivery deliver' }),
        ]),
      }),
    ]))
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'scheduler', label: 'Agentic Scheduler', status: 'ok' }),
      expect.objectContaining({ stage: 'outbox', label: 'Proactive Outbox Delivery', status: 'ok' }),
    ]))
  })

  it('shows daily proactive preparation reuse on later Memory Lab ticks', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'real',
      scenarioId: 'active_care',
      externalSignalConfig: {
        weather: { enabled: false, latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai', label: 'Shanghai' },
        rss: { enabled: false, feeds: [] },
      },
    })

    await runMemoryLabTick(runtime, { now: runtime.scenario.now })
    const sourceRunsAfterFirstTick = await runtime.storage.proactiveSourceRuns.list()
    const result = await runMemoryLabTick(runtime, { now: '2026-06-09T17:15:00.000Z' })

    expect(result.status).toBe('ok')
    await expect(runtime.storage.proactiveSourceRuns.list()).resolves.toHaveLength(sourceRunsAfterFirstTick.length)
    expect(result.storageDiff.newAgenticRunTraces).toEqual(expect.arrayContaining([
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
      expect.objectContaining({
        kind: 'scheduler_tick',
        steps: expect.arrayContaining([
          expect.objectContaining({
            label: 'LocalBrain.prepareProactiveCandidatePool',
            status: 'skipped',
            reason: 'daily_pool_already_prepared',
          }),
        ]),
      }),
    ]))
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        stage: 'agentic',
        label: 'AgenticTrace proactive_prepare',
        status: 'skipped',
        reason: 'daily_pool_already_prepared',
      }),
    ]))
  })

  it('captures AI generated character lore as review candidates and only includes accepted lore in later prompts', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: {
        ...new MockAIClient(),
        async generateReply(input) {
          const reply = await new MockAIClient().generateReply(input)
          return {
            ...reply,
            characterLoreCandidateHints: [
              {
                summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
                relatedBiographyIds: ['nagisa_004_kindergarten_group_games'],
                contextIds: ['nagisa_004_kindergarten_group_games'],
                confidence: 0.68,
              },
            ],
          }
        },
      },
      mode: 'fixture',
      scenarioId: 'falling_behind',
    })

    const first = await runMemoryLabPassiveReply(runtime, {
      text: '你小时候也会有这种跟不上大家的感觉吗？',
      now: runtime.scenario.now,
    })

    expect(first.status).toBe('ok')
    expect(first.storageDiff.newCharacterLoreCandidates).toMatchObject([
      {
        summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
        status: 'candidate',
      },
    ])
    expect(first.trace.layerTrace?.contextLayers.map((layer) => layer.sourceId)).not.toContain('character_lore')

    await acceptMemoryLabCharacterLoreCandidate(runtime, {
      candidateId: first.storageDiff.newCharacterLoreCandidates[0].id,
      now: runtime.scenario.now,
    })

    const second = await runMemoryLabPassiveReply(runtime, {
      text: '那你后来还记得这件事吗？',
      now: runtime.scenario.now,
    })

    expect(second.trace.layerTrace?.contextLayers.map((layer) => layer.sourceId)).toContain('character_lore')
    expect(second.trace.layerTrace?.characterLore).toMatchObject([
      {
        summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
        status: 'accepted',
      },
    ])
  })

  it('marks proactive tick as failed when the real day-planning prompt fails', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: {
        ...new MockAIClient(),
        async planHerDay() {
          throw Object.assign(new Error('planner provider details'), { requestId: 'req_day_plan_failed' })
        },
      },
      mode: 'fixture',
      scenarioId: 'active_care',
    })

    const result = await runMemoryLabTick(runtime, { now: runtime.scenario.now })

    expect(result.status).toBe('error')
    expect(result.error).toContain('planner provider details')
    expect(result.proactiveResult?.reason).toBe('ai_day_planning_failed')
    expect(result.trace.steps).toMatchObject([
      {
        label: 'LocalBrain.tick',
        status: 'error',
        detail: expect.stringContaining('ai_day_planning_failed'),
      },
    ])
    expect('agentic' in result.trace).toBe(false)
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'timing_gate', label: 'Proactive Tick Gate', status: 'error' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'no_action' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool no_action', status: 'error', toolName: 'no_action' }),
      expect.objectContaining({ stage: 'planner', label: 'ProactiveEngine', status: 'error' }),
    ]))
    expect(result.trace.aiCalls).toMatchObject([
      {
        kind: 'day_planning',
        status: 'error',
        error: 'planner provider details',
        requestId: 'req_day_plan_failed',
      },
    ])
    expect(result.storageDiff.newPromptLogs).toMatchObject([
      {
        kind: 'day_planning',
        status: 'error',
        error: expect.stringContaining('planner provider details'),
        requestId: 'req_day_plan_failed',
      },
    ])
  })

  it('shows quiet-hours blocked proactive decisions from the real LocalBrain trace without fake candidates', async () => {
    const runtime = await createMemoryLabRuntime({
      ai: new MockAIClient(),
      mode: 'fixture',
      scenarioId: 'quiet_hours',
    })

    const result = await runMemoryLabTick(runtime, { now: runtime.scenario.now })

    expect(result.status).toBe('ok')
    expect(result.proactiveResult?.reason).toBe('quiet_hours')
    expect(result.proactiveResult?.candidates).toEqual([])
    expect('agentic' in result.trace).toBe(false)
    expect(result.storageDiff.newDecisionLogs.at(-1)?.diagnostics?.quietHoursBlocked).toBe(true)
    expect(result.trace.executionLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: 'timing_gate', label: 'Proactive Tick Gate', status: 'ok' }),
      expect.objectContaining({ stage: 'planner', label: 'ActionDecisionCenter', status: 'ok', toolName: 'no_action' }),
      expect.objectContaining({ stage: 'tool', label: 'Tool no_action', status: 'ok', toolName: 'no_action' }),
      expect.objectContaining({ stage: 'planner', label: 'ProactiveEngine', status: 'ok' }),
    ]))
  })

  it('ships fixed scenario presets instead of user import hooks', () => {
    expect(memoryLabScenarioPresets.map((scenario) => scenario.id)).toEqual([
      'falling_behind',
      'interview_tomorrow',
      'family_low_affection',
      'family_close_affection',
      'promise_reminder',
      'quiet_hours',
      'scheduled_but_risky',
      'active_care',
      'biography_conflict',
      'identity_stability',
    ])
  })
})

class ReadyImageAdapter implements ImageGenerationAdapter {
  async generateSelfie(input: Parameters<ImageGenerationAdapter['generateSelfie']>[0]) {
    return {
      provider: 'test-image',
      status: 'ready' as const,
      requestId: `req_${input.scene}`,
      imageUrl: 'https://example.test/dessert-selfie.png',
      prompt: input.prompt,
      durationMs: 321,
    }
  }
}

class CapturingRuntimeTTSAdapter implements TTSAdapter {
  lastInput?: Parameters<TTSAdapter['synthesize']>[0]

  async synthesize(input: Parameters<TTSAdapter['synthesize']>[0]) {
    this.lastInput = input
    return {
      provider: 'test-tts',
      status: 'ready' as const,
      requestId: 'req_touch_tts_ready',
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'audio/mpeg',
      durationMs: 456,
    }
  }
}

class FailingRuntimeTTSAdapter implements TTSAdapter {
  async synthesize() {
    throw new Error('tts provider down')
  }
}
