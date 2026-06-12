import type {
  Memory,
  Message,
  RelationshipStage,
  RelationshipState,
  StoryArcDecision,
  StoryArcState,
  StoryTriggerSignal,
} from '../domain/types'

export type StoryArcEngineInput = {
  now: string
  relationship: RelationshipState
  storyArcs: StoryArcState[]
  memories: Memory[]
  recentMessages: Message[]
  triggerSignals?: StoryTriggerSignal[]
}

export class StoryArcEngine {
  evaluate(input: StoryArcEngineInput): StoryArcDecision[] {
    return input.storyArcs.map((story) => this.evaluateOne(story, input))
  }

  applyDecisions(storyArcs: StoryArcState[], decisions: StoryArcDecision[], now: string): StoryArcState[] {
    const decisionById = new Map(decisions.map((decision) => [decision.storyArcId, decision]))
    return storyArcs.map((story) => {
      const decision = decisionById.get(story.id)
      if (!decision) {
        return story
      }
      return {
        ...story,
        status: decision.status,
        lastDecisionReason: decision.reason,
        discussedEvidenceIds: decision.status === 'discussed'
          ? uniqueStrings([...(story.discussedEvidenceIds ?? []), ...decision.contextIds])
          : story.discussedEvidenceIds,
        updatedAt: now,
      }
    })
  }

  private evaluateOne(story: StoryArcState, input: StoryArcEngineInput): StoryArcDecision {
    const matchedTriggerTags = matchTriggerTags(story, input)
    const contextIds = uniqueStrings([
      story.id,
      ...story.relatedBiographyIds,
      ...matchedTriggerTags.flatMap((tag) => evidenceIdsForTag(tag, input)),
    ])
    const blockedReasons = []

    if (story.status === 'discussed' || (story.repeatPolicy ?? 'once') === 'once' && (story.discussedEvidenceIds?.length || story.discussedMemoryIds.length)) {
      blockedReasons.push({
        factorId: 'story_repeated',
        label: '剧情已聊过',
        reason: 'story arc was already discussed and repeatPolicy is once',
      })
      return {
        storyArcId: story.id,
        status: 'blocked',
        reason: 'story already discussed',
        matchedTriggerTags,
        blockedReasons,
        contextIds,
      }
    }

    if (!isStageAllowed(input.relationship.stage, story.requiredStage)) {
      blockedReasons.push({
        factorId: 'relationship_stage',
        label: '关系阶段门槛',
        reason: `requires ${story.requiredStage} relationship stage`,
      })
      return {
        storyArcId: story.id,
        status: matchedTriggerTags.length ? 'blocked' : 'locked',
        reason: matchedTriggerTags.length ? 'relationship stage blocked story arc' : 'story arc locked',
        matchedTriggerTags,
        blockedReasons,
        contextIds,
      }
    }

    if (story.timeWindow && !isNowInWindow(input.now, story.timeWindow)) {
      blockedReasons.push({
        factorId: 'story_time_window',
        label: '剧情时间窗',
        reason: 'current time is outside story arc trigger window',
      })
      return {
        storyArcId: story.id,
        status: 'blocked',
        reason: 'time window blocked story arc',
        matchedTriggerTags,
        blockedReasons,
        contextIds,
      }
    }

    const missingMemoryIds = (story.requiredMemoryIds ?? []).filter((id) => !input.memories.some((memory) => memory.id === id))
    if (missingMemoryIds.length > 0) {
      blockedReasons.push({
        factorId: 'required_memory',
        label: '前置记忆',
        reason: `missing required memories: ${missingMemoryIds.join(', ')}`,
      })
      return {
        storyArcId: story.id,
        status: 'blocked',
        reason: 'required memories missing',
        matchedTriggerTags,
        blockedReasons,
        contextIds,
      }
    }

    if (matchedTriggerTags.length > 0 || story.status === 'available' || story.status === 'active') {
      return {
        storyArcId: story.id,
        status: 'active',
        reason: matchedTriggerTags.length ? 'story trigger matched' : 'story arc already available',
        matchedTriggerTags,
        blockedReasons: [],
        contextIds,
      }
    }

    return {
      storyArcId: story.id,
      status: 'available',
      reason: 'relationship gate passed but no explicit trigger yet',
      matchedTriggerTags,
      blockedReasons: [],
      contextIds,
    }
  }
}

function matchTriggerTags(story: StoryArcState, input: StoryArcEngineInput): string[] {
  const text = input.recentMessages.map((message) => message.text).join('\n').toLowerCase()
  const signalTags = new Set((input.triggerSignals ?? []).flatMap((signal) => signal.triggerTags.map((tag) => tag.toLowerCase())))
  return story.triggerTags.filter((tag) => {
    const normalized = tag.toLowerCase()
    return signalTags.has(normalized) || text.includes(normalized) || story.blockedTopics?.some((topic) => text.includes(topic.toLowerCase()))
  })
}

function evidenceIdsForTag(tag: string, input: StoryArcEngineInput): string[] {
  const normalized = tag.toLowerCase()
  const messageIds = input.recentMessages
    .filter((message) => message.text.toLowerCase().includes(normalized))
    .map((message) => message.id)
  const signalIds = (input.triggerSignals ?? [])
    .filter((signal) => signal.triggerTags.some((candidate) => candidate.toLowerCase() === normalized))
    .map((signal) => signal.id)
  return [...messageIds, ...signalIds]
}

const stageRank: Record<RelationshipStage, number> = {
  stranger: 0,
  acquaintance: 1,
  friend: 2,
  close: 3,
}

function isStageAllowed(stage: RelationshipStage, required: RelationshipStage): boolean {
  return stageRank[stage] >= stageRank[required]
}

function isNowInWindow(now: string, window: { start: string; end: string }): boolean {
  const timestamp = Date.parse(now)
  return timestamp >= Date.parse(window.start) && timestamp <= Date.parse(window.end)
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))]
}
