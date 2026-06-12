import { describe, expect, it } from 'vitest'

import { MockAIClient } from '../../src/ai/MockAIClient'
import { AgenticRuntime } from '../../src/brain/AgenticRuntime'
import { ExternalSignalService, type ExternalSignalProvider } from '../../src/brain/ExternalSignalService'
import { ProactiveScheduler } from '../../src/brain/ProactiveScheduler'
import type { ProactiveOutboxDeliveryAdapter } from '../../src/brain/ProactiveOutboxDelivery'
import { LocalBrain } from '../../src/brain/LocalBrain'
import type { ProactiveOutboxItem } from '../../src/domain/types'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

describe('AgenticRuntime proactive scheduler', () => {
  it('uses previously collected external signals, runs proactive tick, and delivers pending outbox items', async () => {
    const storage = new InMemoryStorageAdapter()
    const now = '2026-06-09T16:56:00.000Z'
    let refreshCount = 0
    const provider: ExternalSignalProvider = {
      id: 'test_weather',
      label: '测试天气',
      async refresh() {
        refreshCount += 1
        return [{
          id: 'env_test_rain',
          kind: 'weather',
          title: '测试城市下雨',
          summary: '测试城市现在有小雨。',
          startsAt: now,
          endsAt: '2026-06-09T18:56:00.000Z',
          relevance: 0.9,
          tags: ['weather', 'rain'],
        }]
      },
    }
    const delivered: ProactiveOutboxItem[] = []
    const delivery: ProactiveOutboxDeliveryAdapter = {
      async deliver(item) {
        delivered.push(item)
        return { status: 'delivered', detail: 'test adapter delivered' }
      },
    }
    const runtime = new AgenticRuntime({
      storage,
      brain: new LocalBrain({ storage, ai: new MockAIClient() }),
      externalSignals: new ExternalSignalService({ providers: [provider] }),
    })
    const scheduler = new ProactiveScheduler({ runtime, delivery })

    const collection = await runtime.refreshExternalSignals({ now })
    expect(collection.signals).toHaveLength(1)
    expect(refreshCount).toBe(1)

    const result = await scheduler.run({ now })

    expect(result.status).toBe('ok')
    expect(delivered).toHaveLength(1)
    expect(refreshCount).toBe(1)
    await expect(storage.environmentSignals.list()).resolves.toEqual([
      expect.objectContaining({ id: 'env_test_rain', origin: 'external_api', sourceRunId: expect.any(String) }),
    ])
    await expect(storage.externalSignalRuns.list()).resolves.toEqual([
      expect.objectContaining({ providerId: 'test_weather', status: 'ok', outputSignalIds: ['env_test_rain'] }),
    ])
    await expect(storage.proactiveOutboxItems.list()).resolves.toEqual([
      expect.objectContaining({ deliveryStatus: 'delivered', deliveredAt: now }),
    ])
    await expect(storage.agenticRunTraces.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'proactive_prepare',
        status: 'ok',
        outputIds: expect.arrayContaining(['mock_event_walk', 'event_weather_env_test_rain']),
      }),
      expect.objectContaining({
        kind: 'scheduler_tick',
          status: 'ok',
          steps: expect.arrayContaining([
            expect.objectContaining({ label: 'ExternalSignalService read stored signals', stage: 'tool_execution' }),
            expect.objectContaining({ label: 'LocalBrain.prepareProactiveCandidatePool', stage: 'tool_execution' }),
          expect.objectContaining({ label: 'LocalBrain.tick', stage: 'decision_center' }),
          expect.objectContaining({ label: 'ProactiveOutboxDelivery deliver', stage: 'outbox' }),
        ]),
      }),
    ]))
    await expect(storage.proactiveSourceRuns.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: 'user_schedule' }),
      expect.objectContaining({ sourceId: 'promise' }),
      expect.objectContaining({ sourceId: 'weather' }),
      expect.objectContaining({ sourceId: 'news' }),
      expect.objectContaining({ sourceId: 'holiday' }),
      expect.objectContaining({ sourceId: 'social_circle' }),
      expect.objectContaining({ sourceId: 'media_intent' }),
      expect.objectContaining({ sourceId: 'story_arc' }),
      expect.objectContaining({ sourceId: 'recent_chat' }),
    ]))
  })

  it('skips scheduler ticks inside the polling interval', async () => {
    const storage = new InMemoryStorageAdapter()
    const runtime = new AgenticRuntime({
      storage,
      brain: new LocalBrain({ storage, ai: new MockAIClient() }),
      externalSignals: new ExternalSignalService({ providers: [] }),
    })
    const scheduler = new ProactiveScheduler({
      runtime,
      delivery: { async deliver() { return { status: 'delivered' } } },
      intervalMs: 15 * 60 * 1000,
    })

    await scheduler.run({ now: '2026-06-09T16:56:00.000Z' })
    const skipped = await scheduler.run({ now: '2026-06-09T17:00:00.000Z' })

    expect(skipped).toMatchObject({ status: 'skipped', reason: 'polling_interval' })
    await expect(storage.agenticRunTraces.list()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'scheduler_tick',
        status: 'blocked',
        steps: expect.arrayContaining([
          expect.objectContaining({ label: 'Scheduler interval gate', status: 'blocked' }),
        ]),
      }),
    ]))
  })

  it('runs the daily proactive preparation once and reuses that pool on later due ticks', async () => {
    const storage = new InMemoryStorageAdapter()
    const runtime = new AgenticRuntime({
      storage,
      brain: new LocalBrain({ storage, ai: new MockAIClient() }),
      externalSignals: new ExternalSignalService({ providers: [] }),
    })
    const scheduler = new ProactiveScheduler({
      runtime,
      delivery: { async deliver() { return { status: 'delivered' } } },
      intervalMs: 15 * 60 * 1000,
    })

    await scheduler.run({ now: '2026-06-09T16:56:00.000Z' })
    const sourceRunsAfterFirst = await storage.proactiveSourceRuns.list()
    const second = await scheduler.run({ now: '2026-06-09T17:15:00.000Z' })

    expect(second.status).toBe('ok')
    await expect(storage.proactiveSourceRuns.list()).resolves.toHaveLength(sourceRunsAfterFirst.length)
    await expect(storage.agenticRunTraces.list()).resolves.toEqual(expect.arrayContaining([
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
  })
})
