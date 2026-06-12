import { describe, expect, it } from 'vitest'

import { createDefaultRelationshipState } from '../../src/domain/types'

describe('domain relationship defaults', () => {
  it('starts as a cautious but real relationship state', () => {
    const state = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')

    expect(state).toEqual({
      affection: 10,
      trust: 8,
      familiarity: 0,
      mood: 'calm',
      stage: 'stranger',
      updatedAt: '2026-06-09T08:00:00.000Z',
    })
  })
})
