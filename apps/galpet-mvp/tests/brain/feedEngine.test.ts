import { describe, expect, it } from 'vitest'

import type { AIClient, GenerateFeedBackflowInput, GenerateFeedPostInput } from '../../src/ai/AIClient'
import { FeedEngine } from '../../src/brain/FeedEngine'
import { createDefaultRelationshipState, type FeedPost, type HerDayEvent } from '../../src/domain/types'

describe('FeedEngine', () => {
  it('generates a feed post from a HerDayEvent without owning persistence', async () => {
    let capturedInput: GenerateFeedPostInput | undefined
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
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost(input) {
        capturedInput = input
        return {
          text: '晚风把云吹得很慢。',
          media: [{ kind: 'text', description: '傍晚散步的记录' }],
        }
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const engine = new FeedEngine(ai)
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
      mediaIntents: [{ kind: 'note', description: '散步时的一句话' }],
      status: 'active',
    }

    const post = await engine.generatePost({ event })

    expect(post).toMatchObject({ text: '晚风把云吹得很慢。' })
    expect(capturedInput?.systemPrompt).toContain('Generate one feed post from the HerDayEvent')
    expect(capturedInput?.systemPrompt).toContain('Return one JSON object only')
    const context = JSON.parse(capturedInput?.messages[0]?.content ?? '{}')
    expect(context).toMatchObject({ event: { id: 'event_walk_1', title: '傍晚散步' } })
  })

  it('generates a private backflow reply from liked feed state, event, and relationship', async () => {
    let capturedInput: GenerateFeedBackflowInput | undefined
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
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow(input) {
        capturedInput = input
        return {
          text: '你刚刚点了喜欢，我有点开心。',
          emotion: 'shy',
          voiceStyle: 'soft',
          motionHint: 'shy_talk',
          relationshipDeltaSuggestion: { affection: 2, trust: 1 },
          memoryCandidateHints: ['用户喜欢她的散步动态'],
        }
      },
    }
    const engine = new FeedEngine(ai)
    const post: FeedPost = {
      id: 'feed_1',
      eventId: 'event_walk_1',
      text: '晚风把云吹得很慢。',
      media: [{ kind: 'text', description: '傍晚散步的记录' }],
      liked: true,
      likedAt: '2026-06-09T18:11:00.000Z',
      createdAt: '2026-06-09T18:10:00.000Z',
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
      affection: 20,
      trust: 16,
      stage: 'friend' as const,
    }

    const backflow = await engine.generateBackflow({
      post,
      event,
      relationship,
      userAction: 'liked_feed_post',
    })

    expect(backflow).toMatchObject({ text: '你刚刚点了喜欢，我有点开心。', emotion: 'shy' })
    expect(capturedInput?.systemPrompt).toContain('Generate one private heroine message after the user liked a feed post')
    const context = JSON.parse(capturedInput?.messages[0]?.content ?? '{}')
    expect(context).toMatchObject({
      post: { id: 'feed_1', liked: true },
      event: { id: 'event_walk_1' },
      relationship: { stage: 'friend', affection: 20, trust: 16 },
      userAction: 'liked_feed_post',
    })
  })
})
