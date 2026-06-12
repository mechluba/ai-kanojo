import { describe, expect, it } from 'vitest'

import { MockAIClient } from '../../src/ai/MockAIClient'

describe('MockAIClient', () => {
  it('is explicitly marked as development-only and returns structured reply objects', async () => {
    const ai = new MockAIClient()

    const reply = await ai.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: '今天有点累' }],
    })

    expect(ai.mode).toBe('development-mock')
    expect(reply).toMatchObject({
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })
    expect(reply.memoryCandidateHints[0]).toContain('今天有点累')
  })

  it('plans her day as a full life timeline, not route scripts or news items', async () => {
    const ai = new MockAIClient()

    const plan = await ai.planHerDay({
      systemPrompt: 'Return events.',
      messages: [{ role: 'user', content: 'Plan for 2026-06-09T16:55:00.000Z' }],
    })

    expect(plan.events[0]?.timeWindow.start).toBe('2026-06-09T00:00:00.000Z')
    expect(plan.events.at(-1)?.timeWindow.end).toBe('2026-06-10T00:00:00.000Z')
    expect(plan.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'mock_event_walk',
        activityType: 'walk',
      }),
    ]))
    expect(plan.events.flatMap((event) => event.tags)).not.toEqual(expect.arrayContaining(['source:news', 'source:weather']))
    expect(plan.events[0]).not.toHaveProperty('route')
  })
})
