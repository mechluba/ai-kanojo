import { describe, expect, it } from 'vitest'

import { RelationshipPolicy } from '../../src/brain/RelationshipPolicy'
import { createDefaultRelationshipState } from '../../src/domain/types'

describe('RelationshipPolicy', () => {
  it('clamps model-suggested deltas and metric bounds before applying them', () => {
    const policy = new RelationshipPolicy()
    const state = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 98,
      trust: 1,
      familiarity: 50,
      mood: 'calm' as const,
    }

    const next = policy.applySuggestedDelta(state, {
      affection: 20,
      trust: -20,
      familiarity: 9,
      mood: 'bright',
    })

    expect(next).toMatchObject({
      affection: 100,
      trust: 0,
      familiarity: 53,
      mood: 'bright',
    })
  })

  it('derives relationship stage locally from metrics instead of trusting model stage changes', () => {
    const policy = new RelationshipPolicy()
    const state = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 64,
      trust: 59,
      familiarity: 44,
      stage: 'stranger' as const,
    }

    const next = policy.applySuggestedDelta(state, {
      affection: 2,
      trust: 2,
      familiarity: 3,
    })

    expect(next).toMatchObject({
      affection: 66,
      trust: 61,
      familiarity: 47,
      stage: 'friend',
    })
  })

  it('does not advance beyond acquaintance until trust and familiarity both support it', () => {
    const policy = new RelationshipPolicy()
    const state = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 80,
      trust: 38,
      familiarity: 12,
      stage: 'stranger' as const,
    }

    const next = policy.applySuggestedDelta(state, {
      affection: 3,
      trust: 3,
      familiarity: 3,
    })

    expect(next.stage).toBe('acquaintance')
  })
})
