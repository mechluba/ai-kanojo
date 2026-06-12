import { describe, expect, it } from 'vitest'

import { ProactiveOutboxDelivery } from '../../src/brain/ProactiveOutboxDelivery'
import type { ProactiveOutboxItem } from '../../src/domain/types'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'

describe('ProactiveOutboxDelivery', () => {
  it('marks due pending outbox items as failed when the delivery adapter fails', async () => {
    const storage = new InMemoryStorageAdapter()
    const delivery = new ProactiveOutboxDelivery({ storage })
    const item = makeOutboxItem({
      scheduledFor: '2026-06-11T10:00:00.000Z',
      expiresAt: '2026-06-11T12:00:00.000Z',
    })
    await storage.proactiveOutboxItems.save(item)

    const result = await delivery.deliverPending({
      now: '2026-06-11T10:05:00.000Z',
      adapter: {
        async deliver() {
          return { status: 'failed', error: 'push adapter unavailable' }
        },
      },
    })

    expect(result.failedItems).toEqual([
      expect.objectContaining({
        id: item.id,
        deliveryStatus: 'failed',
        failedAt: '2026-06-11T10:05:00.000Z',
        error: 'push adapter unavailable',
      }),
    ])
    await expect(storage.proactiveOutboxItems.get(item.id)).resolves.toMatchObject({
      deliveryStatus: 'failed',
      error: 'push adapter unavailable',
    })
  })

  it('marks due pending outbox items as expired before calling the delivery adapter', async () => {
    const storage = new InMemoryStorageAdapter()
    const delivery = new ProactiveOutboxDelivery({ storage })
    const item = makeOutboxItem({
      scheduledFor: '2026-06-11T10:00:00.000Z',
      expiresAt: '2026-06-11T10:04:00.000Z',
    })
    await storage.proactiveOutboxItems.save(item)
    let deliverCalls = 0

    const result = await delivery.deliverPending({
      now: '2026-06-11T10:05:00.000Z',
      adapter: {
        async deliver() {
          deliverCalls += 1
          return { status: 'delivered' }
        },
      },
    })

    expect(deliverCalls).toBe(0)
    expect(result.expiredItems).toEqual([
      expect.objectContaining({
        id: item.id,
        deliveryStatus: 'expired',
        error: 'outbox item expired',
      }),
    ])
    await expect(storage.proactiveOutboxItems.get(item.id)).resolves.toMatchObject({
      deliveryStatus: 'expired',
      error: 'outbox item expired',
    })
  })
})

function makeOutboxItem(overrides: Partial<ProactiveOutboxItem>): ProactiveOutboxItem {
  return {
    id: 'outbox_test',
    candidateId: 'candidate_test',
    eventId: 'event_test',
    teaser: '想和你说句话。',
    deliveryStatus: 'pending',
    contextIds: ['ctx_test'],
    score: 0.7,
    scheduledFor: '2026-06-11T10:00:00.000Z',
    expiresAt: '2026-06-11T12:00:00.000Z',
    createdAt: '2026-06-11T09:59:00.000Z',
    origin: 'ai_generated',
    ...overrides,
  }
}
