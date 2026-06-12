import { describe, expect, it } from 'vitest'

import { RelationshipAttitudeResolver } from '../../src/brain/RelationshipAttitudeResolver'
import { nagisaHeroinePersona } from '../../src/domain/nagisaProfile'
import type { RelationshipState } from '../../src/domain/types'

describe('RelationshipAttitudeResolver', () => {
  it('resolves configured stage attitudes into promptable boundaries', () => {
    const resolver = new RelationshipAttitudeResolver()
    const relationship: RelationshipState = {
      affection: 10,
      trust: 8,
      familiarity: 0,
      mood: 'calm',
      stage: 'stranger',
      updatedAt: '2026-06-11T10:00:00.000Z',
    }

    const attitude = resolver.resolve(nagisaHeroinePersona, relationship)

    expect(attitude.stage).toBe('stranger')
    expect(attitude.proactiveFrequency).toBe('rare')
    expect(attitude.blockedTopics).toContain('深夜原生家庭倾诉')
    expect(attitude.summary).toContain('不主动进入父母牺牲')
  })
})
