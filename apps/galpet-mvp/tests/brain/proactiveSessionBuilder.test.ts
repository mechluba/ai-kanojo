import { describe, expect, it } from 'vitest'

import type { AIClient, GenerateProactiveSessionInput } from '../../src/ai/AIClient'
import { ProactiveSessionBuilder } from '../../src/brain/ProactiveSessionBuilder'
import { createDefaultRelationshipState, type HerDayEvent, type ProactiveCandidate } from '../../src/domain/types'

describe('ProactiveSessionBuilder', () => {
  it('generates an event-backed proactive session with candidate, event, and relationship context', async () => {
    let capturedInput: GenerateProactiveSessionInput | undefined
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
      async generateProactiveSession(input) {
        capturedInput = input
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
    const builder = new ProactiveSessionBuilder(ai)
    const candidate: ProactiveCandidate = {
      id: 'candidate_1',
      eventId: 'event_walk_1',
      score: 0.75,
      reason: 'event_contact_desire',
      risk: 0.15,
      teaser: '傍晚有点想和你说说话。',
      status: 'shown',
      createdAt: '2026-06-09T16:55:00.000Z',
    }
    const event: HerDayEvent = {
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
      memoryAnchors: ['memory_walk'],
      mediaIntents: [],
      status: 'active',
    }
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 18,
      trust: 22,
      stage: 'friend' as const,
    }

    const session = await builder.build({ candidate, event, relationship })

    expect(session).toMatchObject({
      openingMessages: [{ text: '我刚走到河边，风有点凉。' }],
      choices: [{ label: '陪她聊聊' }],
    })
    expect(capturedInput?.systemPrompt).toContain('Generate a ProactiveSession opening')
    expect(capturedInput?.systemPrompt).toContain('Do not use fixed route scripts')
    const context = JSON.parse(capturedInput?.messages[0]?.content ?? '{}')
    expect(context).toMatchObject({
      candidate: { id: 'candidate_1', eventId: 'event_walk_1', teaser: '傍晚有点想和你说说话。' },
      event: { id: 'event_walk_1', title: '傍晚散步' },
      relationship: { stage: 'friend', affection: 18, trust: 22 },
    })
  })
})
