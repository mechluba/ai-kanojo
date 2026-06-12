import type { AIClient } from '../ai/AIClient'
import type { AIReplyOutput, FeedPostOutput } from '../ai/schemas'
import type { FeedPost, HerDayEvent, HeroinePersona, RelationshipState } from '../domain/types'

export type GenerateFeedPostInput = {
  event: HerDayEvent
  persona?: HeroinePersona
}

export type GenerateFeedBackflowInput = {
  post: FeedPost
  event: HerDayEvent
  relationship: RelationshipState
  userAction: 'liked_feed_post'
  persona?: HeroinePersona
}

export class FeedEngine {
  private readonly ai: AIClient

  constructor(ai: AIClient) {
    this.ai = ai
  }

  async generatePost(input: GenerateFeedPostInput): Promise<FeedPostOutput> {
    return this.ai.generateFeedPost({
      systemPrompt: feedPostSystemPrompt,
      messages: [{ role: 'user', content: JSON.stringify({ event: input.event, persona: input.persona }) }],
    })
  }

  async generateBackflow(input: GenerateFeedBackflowInput): Promise<AIReplyOutput> {
    return this.ai.generateFeedBackflow({
      systemPrompt: feedBackflowSystemPrompt,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            post: input.post,
            event: input.event,
            relationship: input.relationship,
            userAction: input.userAction,
            persona: input.persona,
          }),
        },
      ],
    })
  }
}

const feedPostSystemPrompt = [
  'Generate one feed post from the HerDayEvent.',
  'Return one JSON object only, with no markdown and no extra prose.',
  '{"text":"动态正文","media":[{"kind":"text","description":"媒体描述"}]}',
  'media.kind must be exactly one of: image, text, link.',
].join('\n')

const feedBackflowSystemPrompt = [
  'Generate one private heroine message after the user liked a feed post.',
  'Return one JSON object only, with no markdown and no extra prose.',
  '{"text":"私聊回流消息","emotion":"neutral|smile|shy|concerned|sad|playful","voiceStyle":"soft","motionHint":"soft_talk","relationshipDeltaSuggestion":{"affection":0,"trust":0,"familiarity":0},"memoryCandidateHints":[]}',
  'relationshipDeltaSuggestion must be an object. Each numeric delta must be between -5 and 5.',
].join('\n')
