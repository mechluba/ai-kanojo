import type { AIClient } from '../ai/AIClient'
import type { ProactiveSessionOutput } from '../ai/schemas'
import type { HerDayEvent, HeroineLifeState, HeroinePersona, ProactiveCandidate, RelationshipState } from '../domain/types'

export type BuildProactiveSessionInput = {
  candidate: ProactiveCandidate
  event: HerDayEvent
  relationship: RelationshipState
  persona?: HeroinePersona
  heroineLifeState?: HeroineLifeState
}

export class ProactiveSessionBuilder {
  private readonly ai: AIClient

  constructor(ai: AIClient) {
    this.ai = ai
  }

  async build(input: BuildProactiveSessionInput): Promise<ProactiveSessionOutput> {
    return this.ai.generateProactiveSession({
      systemPrompt: proactiveSessionSystemPrompt,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            candidate: input.candidate,
            event: input.event,
            relationship: input.relationship,
            persona: input.persona,
            heroineLifeState: input.heroineLifeState,
          }),
        },
      ],
    })
  }
}

const proactiveSessionSystemPrompt = [
  'Generate a ProactiveSession opening from the candidate and event. Do not use fixed route scripts.',
  'Return one JSON object only, with no markdown and no extra prose.',
  '{"openingMessages":[{"text":"角色开场","emotion":"neutral|smile|shy|concerned|sad|playful","voiceStyle":"soft","motionHint":"soft_talk"}],"choices":[{"id":"choice_1","label":"用户可点的回应","intent":"warm_reply"}],"media":[{"kind":"text","description":"媒体描述"}],"expressionHints":["smile"],"voiceStyleHints":["soft"]}',
  'media.kind must be exactly one of: image, text, link.',
].join('\n')
