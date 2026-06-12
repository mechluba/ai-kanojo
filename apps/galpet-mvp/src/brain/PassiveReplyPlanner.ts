import type { AIChatMessage, AIClient } from '../ai/AIClient'
import type { PassiveReplyPlanOutput } from '../ai/schemas'
import type {
  EnvironmentSignal,
  HerDayEvent,
  HeroineLifeState,
  Memory,
  Message,
  RelationshipState,
  StoryArcState,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'
import type { RuntimePromptConfig } from './PromptConfig'

export type PassiveReplyContextSourceId =
  | 'character_core'
  | 'character_preferences'
  | 'relationship_attitude'
  | 'heroine_life_state'
  | 'story_state'
  | 'user_profile'
  | 'environment'
  | 'user_schedule'
  | 'user_memory'
  | 'character_biography'
  | 'character_lore'
  | 'her_day'
  | 'recent_messages'

export type PassiveReplyContextPlan = {
  allowedSourceIds: PassiveReplyContextSourceId[]
  suppressedSourceIds: PassiveReplyContextSourceId[]
  suppressedReasons: Array<{
    sourceId: PassiveReplyContextSourceId
    reason: string
  }>
  memoryQueries: string[]
  scheduleQueries: string[]
  environmentQueries: string[]
  storyQueries: string[]
}

export type PassiveReplyPlan = {
  action: 'reply' | 'wait' | 'no_action' | 'send_image'
  replyIntent: string
  contextPlan: PassiveReplyContextPlan
  replyGuidance: {
    tone: string
    depth: 'brief' | 'medium' | 'deep'
    shouldAskQuestion: boolean
    avoid: string[]
  }
  reason: string
  confidence: number
  source: 'ai' | 'local_fallback'
}

export type PassiveReplyPlannerInput = {
  now: string
  text: string
  history: Message[]
  relationship: RelationshipState
  memories: Memory[]
  dayEvents: HerDayEvent[]
  userProfile?: UserProfile
  userSchedule: UserScheduleItem[]
  storyArcs: StoryArcState[]
  environmentSignals: EnvironmentSignal[]
  heroineLifeState?: HeroineLifeState
}

const allContextSourceIds: PassiveReplyContextSourceId[] = [
  'character_core',
  'character_preferences',
  'relationship_attitude',
  'heroine_life_state',
  'story_state',
  'user_profile',
  'environment',
  'user_schedule',
  'user_memory',
  'character_biography',
  'character_lore',
  'her_day',
  'recent_messages',
]

const alwaysAllowedSourceIds: PassiveReplyContextSourceId[] = [
  'character_core',
  'character_preferences',
  'relationship_attitude',
  'heroine_life_state',
  'user_profile',
  'recent_messages',
]

export class PassiveReplyPlanner {
  private readonly ai: AIClient
  private readonly promptConfig: RuntimePromptConfig

  constructor(ai: AIClient, promptConfig: RuntimePromptConfig) {
    this.ai = ai
    this.promptConfig = promptConfig
  }

  buildMessages(input: PassiveReplyPlannerInput): AIChatMessage[] {
    return [{
      role: 'user',
      content: JSON.stringify({
        task: 'Plan the next private-chat action. Do not write heroine-visible dialogue.',
        now: input.now,
        currentUserMessage: input.text,
        relationship: {
          stage: input.relationship.stage,
          affection: input.relationship.affection,
          trust: input.relationship.trust,
          familiarity: input.relationship.familiarity,
          mood: input.relationship.mood,
        },
        recentMessages: input.history.slice(-10).map((message) => ({
          id: message.id,
          role: message.role,
          source: message.source,
          text: message.text.slice(0, 260),
          createdAt: message.createdAt,
          relatedMemoryIds: message.relatedMemoryIds,
          relatedEventId: message.relatedEventId,
        })),
        availableContextSources: allContextSourceIds,
        contextCandidateCounts: {
          memories: input.memories.length,
          userSchedule: input.userSchedule.length,
          environmentSignals: input.environmentSignals.length,
          storyArcs: input.storyArcs.length,
          dayEvents: input.dayEvents.length,
          hasUserProfile: Boolean(input.userProfile),
          hasHeroineLifeState: Boolean(input.heroineLifeState),
        },
        candidateSummaries: {
          userSchedule: input.userSchedule.slice(-6).map((item) => ({
            id: item.id,
            title: item.title,
            summary: item.summary,
            kind: item.kind,
            timeWindow: item.timeWindow,
            status: item.status,
          })),
          environmentSignals: input.environmentSignals.slice(-6).map((signal) => ({
            id: signal.id,
            kind: signal.kind,
            title: signal.title,
            summary: signal.summary,
            tags: signal.tags,
          })),
          memories: input.memories.slice(-6).map((memory) => ({
            id: memory.id,
            kind: memory.kind,
            summary: memory.summary,
          })),
          storyArcs: input.storyArcs.slice(-6).map((story) => ({
            id: story.id,
            title: story.title,
            status: story.status,
            triggerTags: story.triggerTags,
          })),
        },
        output: 'Return JSON only. allowedSourceIds must use availableContextSources ids.',
      }),
    }]
  }

  async planWithAI(input: PassiveReplyPlannerInput): Promise<PassiveReplyPlan> {
    if (!this.ai.planPassiveReply) {
      return this.planLocally(input, 'AI client has no planPassiveReply tool.')
    }
    const rawPlan = await this.ai.planPassiveReply({
      systemPrompt: this.promptConfig.passivePlannerSystemPrompt,
      messages: this.buildMessages(input),
    })
    return normalizePlan(rawPlan, input, 'ai')
  }

  planLocally(input: PassiveReplyPlannerInput, reason?: string): PassiveReplyPlan {
    return buildLocalPlan(input, reason)
  }
}

function normalizePlan(
  rawPlan: PassiveReplyPlanOutput,
  input: PassiveReplyPlannerInput,
  source: PassiveReplyPlan['source'],
): PassiveReplyPlan {
  const localPlan = buildLocalPlan(input)
  const allowed = normalizeSourceIds(rawPlan.allowedSourceIds)
  const suppressed = normalizeSourceIds(rawPlan.suppressedSourceIds)
  const mergedAllowed = normalizeSourceIds([
    ...alwaysAllowedSourceIds,
    ...allowed,
  ]).filter((sourceId) => !suppressed.includes(sourceId))
  const finalAllowed = mergedAllowed.length > 0 ? mergedAllowed : localPlan.contextPlan.allowedSourceIds
  const finalSuppressed = normalizeSourceIds([
    ...allContextSourceIds.filter((sourceId) => !finalAllowed.includes(sourceId)),
    ...suppressed,
  ])

  return {
    action: rawPlan.action,
    replyIntent: rawPlan.replyIntent || localPlan.replyIntent,
    contextPlan: {
      allowedSourceIds: finalAllowed,
      suppressedSourceIds: finalSuppressed,
      suppressedReasons: buildSuppressedReasons(finalSuppressed, rawPlan.reason || localPlan.reason),
      memoryQueries: rawPlan.memoryQueries,
      scheduleQueries: rawPlan.scheduleQueries,
      environmentQueries: rawPlan.environmentQueries,
      storyQueries: rawPlan.storyQueries,
    },
    replyGuidance: {
      tone: rawPlan.replyGuidance.tone || localPlan.replyGuidance.tone,
      depth: rawPlan.replyGuidance.depth,
      shouldAskQuestion: rawPlan.replyGuidance.shouldAskQuestion,
      avoid: rawPlan.replyGuidance.avoid,
    },
    reason: rawPlan.reason || localPlan.reason,
    confidence: rawPlan.confidence,
    source,
  }
}

function buildLocalPlan(input: PassiveReplyPlannerInput, fallbackReason?: string): PassiveReplyPlan {
  const text = input.text.toLowerCase()
  const stagnationRelevant = /落后|停在原地|跟不上|往前走|进展|比较|追赶|原地|停滞|落单/.test(text)
  const memoryRelevant =
    stagnationRelevant || /之前|上次|记得|还记得|我说过|喜欢|讨厌|习惯|承诺|答应|remember|last time|before/.test(text)
  const scheduleRelevant = /面试|考试|会议|日程|几点|约定|提醒|interview|exam|schedule|promise|remind/.test(text)
  const environmentRelevant = /天气|下雨|雨|带伞|新闻|节日|热搜|weather|rain|umbrella|news|holiday/.test(text)
  const storyRelevant = /原生家庭|家庭|小时候|童年|父母|家里|过去|剧情/.test(text)
  const biographyRelevant = stagnationRelevant || storyRelevant || /你以前|你的经历|你小时候|古河|渚|传记/.test(text)
  const herDayRelevant = /你在干嘛|你今天|你现在|你刚刚|你那里|做什么|where are you|what are you doing/.test(text)

  const allowed = normalizeSourceIds([
    ...alwaysAllowedSourceIds,
    ...(memoryRelevant ? ['user_memory'] : []),
    ...(scheduleRelevant ? ['user_schedule'] : []),
    ...(environmentRelevant ? ['environment'] : []),
    ...(storyRelevant ? ['story_state'] : []),
    ...(biographyRelevant ? ['character_biography', 'character_lore'] : []),
    ...(memoryRelevant && !biographyRelevant ? ['character_lore'] : []),
    ...(herDayRelevant ? ['her_day'] : []),
  ])
  const suppressed = allContextSourceIds.filter((sourceId) => !allowed.includes(sourceId))
  const avoid = [
    ...(!scheduleRelevant ? ['不要主动提面试、考试、日程或提醒。'] : []),
    ...(!environmentRelevant ? ['不要主动提天气、下雨、带伞、新闻或节日。'] : []),
    ...(!memoryRelevant ? ['不要为了展示记忆而主动复述长期记忆。'] : []),
  ]

  return {
    action: 'reply',
    replyIntent: scheduleRelevant
      ? 'discuss_user_schedule'
      : environmentRelevant
        ? 'discuss_environment'
        : storyRelevant
          ? 'story_sensitive_reply'
          : stagnationRelevant
            ? 'emotional_support_with_shared_experience'
            : 'reply_current_message',
    contextPlan: {
      allowedSourceIds: allowed,
      suppressedSourceIds: suppressed,
      suppressedReasons: buildSuppressedReasons(suppressed, 'local planner judged this source not relevant to the current passive turn'),
      memoryQueries: memoryRelevant ? [input.text] : [],
      scheduleQueries: scheduleRelevant ? [input.text] : [],
      environmentQueries: environmentRelevant ? [input.text] : [],
      storyQueries: storyRelevant ? [input.text] : [],
    },
    replyGuidance: {
      tone: 'natural_private_chat',
      depth: storyRelevant ? 'deep' : 'medium',
      shouldAskQuestion: !scheduleRelevant && !environmentRelevant,
      avoid,
    },
    reason: fallbackReason
      ? `Local fallback planner used: ${fallbackReason}`
      : 'Local planner selected only context sources relevant to this private-chat turn.',
    confidence: 0.62,
    source: 'local_fallback',
  }
}

function normalizeSourceIds(ids: string[]): PassiveReplyContextSourceId[] {
  const validIds = new Set(allContextSourceIds)
  const normalized: PassiveReplyContextSourceId[] = []
  for (const id of ids) {
    const cleanId = id.trim() as PassiveReplyContextSourceId
    if (!validIds.has(cleanId) || normalized.includes(cleanId)) {
      continue
    }
    normalized.push(cleanId)
  }
  return normalized
}

function buildSuppressedReasons(sourceIds: PassiveReplyContextSourceId[], reason: string): PassiveReplyContextPlan['suppressedReasons'] {
  return sourceIds.map((sourceId) => ({
    sourceId,
    reason: sourceId === 'environment'
      ? '天气/新闻/节日默认属于主动关心素材；当前被动回复未判定相关。'
      : sourceId === 'user_schedule'
        ? '用户日程默认不在普通被动回复里主动提醒；当前被动回复未判定相关。'
        : reason,
  }))
}
