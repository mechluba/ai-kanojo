import { describe, expect, it } from 'vitest'

import { ProactiveOutbox } from '../../src/brain/ProactiveOutbox'
import type { ProactiveCandidate } from '../../src/domain/types'

describe('ProactiveOutbox', () => {
  it('creates a pending deliverable item from a shown candidate with teaser', () => {
    const outbox = new ProactiveOutbox()
    const item = outbox.createFromCandidate(makeCandidate(), '2026-06-11T10:00:00.000Z')

    expect(item).toMatchObject({
      candidateId: 'candidate_1',
      eventId: 'event_1',
      teaser: '明天面试加油。',
      deliveryStatus: 'pending',
      contextIds: ['schedule_1'],
    })
  })

  it('does not create an outbox item before teaser generation', () => {
    const outbox = new ProactiveOutbox()

    expect(outbox.createFromCandidate({ ...makeCandidate(), teaser: undefined }, '2026-06-11T10:00:00.000Z')).toBeUndefined()
  })

  it('marks delivered or shown items as ignored when the user dismisses them', () => {
    const outbox = new ProactiveOutbox()
    const item = outbox.createFromCandidate(makeCandidate(), '2026-06-11T10:00:00.000Z')
    expect(item).toBeDefined()

    const ignored = outbox.markIgnored({
      ...item!,
      deliveryStatus: 'delivered',
      deliveredAt: '2026-06-11T10:00:05.000Z',
    }, '2026-06-11T10:05:00.000Z')

    expect(ignored).toMatchObject({
      deliveryStatus: 'ignored',
      ignoredAt: '2026-06-11T10:05:00.000Z',
      updatedBy: 'ProactiveOutbox.markIgnored',
    })
  })

  it('does not overwrite opened outbox items as ignored', () => {
    const outbox = new ProactiveOutbox()
    const item = outbox.createFromCandidate(makeCandidate(), '2026-06-11T10:00:00.000Z')
    expect(item).toBeDefined()

    const ignored = outbox.markIgnored({
      ...item!,
      deliveryStatus: 'opened',
      openedAt: '2026-06-11T10:01:00.000Z',
    }, '2026-06-11T10:05:00.000Z')

    expect(ignored).toMatchObject({
      deliveryStatus: 'opened',
      openedAt: '2026-06-11T10:01:00.000Z',
    })
  })
})

function makeCandidate(): ProactiveCandidate {
  return {
    id: 'candidate_1',
    eventId: 'event_1',
    sourceId: 'user_schedule',
    sourceLabel: '用户日程',
    contextIds: ['schedule_1'],
    score: 0.72,
    reason: 'event_contact_desire',
    risk: 0.2,
    teaser: '明天面试加油。',
    status: 'shown',
    createdAt: '2026-06-11T10:00:00.000Z',
  }
}
