import type { AIChatMessage } from '../ai/AIClient'
import {
  type CharacterLoreCandidate,
  type CharacterBiographyEvent,
  type ContextSource,
  createDefaultHeroinePersona,
  type DataProvenance,
  type EnvironmentSignal,
  type HerDayEvent,
  type HeroineLifeState,
  type HeroinePersona,
  type LabDataOrigin,
  type Memory,
  type Message,
  type RelationshipState,
  type RelationshipStage,
  type ResolvedRelationshipAttitude,
  type StoryArcState,
  type UserProfile,
  type UserScheduleItem,
} from '../domain/types'
import type { PassiveReplyPlan } from './PassiveReplyPlanner'
import { RelationshipAttitudeResolver } from './RelationshipAttitudeResolver'

export type ContextLayerTrace = {
  sourceId: string
  label: string
  reason: string
  priority: number
  tokenBudget: number
  dataOrigin?: string
  includedInPrompt: boolean
  items: Array<{
    id: string
    kind?: string
    title?: string
    summary?: string
    metadata?: Record<string, unknown>
    origin?: LabDataOrigin
    originDetail?: string
    sourceRunId?: string
  }>
  planner?: {
    allowed: boolean
    reason?: string
  }
}

export type ReplyLayerTrace = {
  action: 'reply'
  now?: string
  persona: Pick<HeroinePersona, 'name' | 'profile' | 'speakingStyle'>
  relationship: Pick<RelationshipState, 'stage' | 'affection' | 'trust' | 'familiarity' | 'mood'>
  relationshipAttitude: ResolvedRelationshipAttitude
  oocGuards: string[]
  contextLayers: ContextLayerTrace[]
  characterBiography: Array<Pick<CharacterBiographyEvent, 'id' | 'title' | 'summary' | 'revealGate' | 'tags'>>
  characterLore: Array<Pick<CharacterLoreCandidate, 'id' | 'summary' | 'relatedBiographyIds' | 'contextIds' | 'confidence' | 'status'> & Partial<DataProvenance>>
  userMemories: Array<Pick<Memory, 'id' | 'kind' | 'summary' | 'confidence' | 'evidenceMessageIds'> & Partial<DataProvenance>>
  userProfile?: Pick<UserProfile, 'id' | 'displayName' | 'summary' | 'interests' | 'sensitivities' | 'activeHours' | 'sleepHours' | 'preferredAddress' | 'informationPreferences'> & Partial<DataProvenance>
  userSchedule: Array<Pick<UserScheduleItem, 'id' | 'title' | 'summary' | 'timeWindow' | 'kind' | 'importance' | 'interruptionRisk' | 'status' | 'memoryAnchors'> & Partial<DataProvenance>>
  storyArcs: Array<Pick<StoryArcState, 'id' | 'title' | 'summary' | 'status' | 'requiredStage' | 'triggerTags' | 'relatedBiographyIds' | 'discussedMemoryIds'> & Partial<DataProvenance>>
  environmentSignals: Array<Pick<EnvironmentSignal, 'id' | 'kind' | 'title' | 'summary' | 'startsAt' | 'endsAt' | 'relevance' | 'tags'> & Partial<DataProvenance>>
  heroineLifeState?: Pick<HeroineLifeState, 'id' | 'currentActivity' | 'location' | 'mood' | 'energy' | 'bodyState' | 'availability' | 'activeEventId' | 'contextIds' | 'mediaIntents' | 'enteredAt' | 'updatedAt' | 'previousStateId' | 'transitionReason' | 'lastInteractionAt' | 'recentInteractionIds' | 'suppressedUntil' | 'emotionalValence' | 'proactiveDesire'> & Partial<DataProvenance>
  dayEvents: Array<Pick<HerDayEvent, 'id' | 'title' | 'summary' | 'timeWindow' | 'activityType' | 'location' | 'availability' | 'routineSlot' | 'mood' | 'tags' | 'contactDesire' | 'interruptionRisk' | 'memoryAnchors' | 'status'> & Partial<DataProvenance>>
  recentMessages: Array<Pick<Message, 'id' | 'role' | 'source' | 'text' | 'createdAt' | 'relatedEventId' | 'relatedMemoryIds'> & Partial<DataProvenance>>
}

export type ReplyContextBuild = {
  messages: AIChatMessage[]
  trace: ReplyLayerTrace
}

export type ReplyContextSourceInput = {
  persona: HeroinePersona
  relationship: RelationshipState
  relationshipAttitude: ResolvedRelationshipAttitude
  promptPersona: ReplyLayerTrace['persona']
  oocGuards: string[]
  characterBiographyLayer: ReplyLayerTrace['characterBiography']
  characterLoreLayer: ReplyLayerTrace['characterLore']
  memoryLayer: ReplyLayerTrace['userMemories']
  userProfileLayer?: ReplyLayerTrace['userProfile']
  userScheduleLayer: ReplyLayerTrace['userSchedule']
  storyArcLayer: ReplyLayerTrace['storyArcs']
  environmentLayer: ReplyLayerTrace['environmentSignals']
  heroineLifeStateLayer?: ReplyLayerTrace['heroineLifeState']
  dayEventLayer: ReplyLayerTrace['dayEvents']
  recentMessageLayer: ReplyLayerTrace['recentMessages']
}

export type ReplyContextSource = ContextSource & {
  collect(input: ReplyContextSourceInput): ContextLayerTrace | ContextLayerTrace[] | undefined
}

export class ContextBuilder {
  private readonly relationshipAttitudeResolver = new RelationshipAttitudeResolver()
  private readonly replyContextSources: ReplyContextSource[]

  constructor(options?: {
    replyContextSources?: ReplyContextSource[]
  }) {
    this.replyContextSources = options?.replyContextSources ?? defaultReplyContextSources
  }

  buildReplyContext(
    messages: Message[],
    relationship: RelationshipState,
    options?: {
      now?: string
      memories?: Memory[]
      dayEvents?: HerDayEvent[]
      persona?: HeroinePersona
      userProfile?: UserProfile
      userSchedule?: UserScheduleItem[]
      storyArcs?: StoryArcState[]
      environmentSignals?: EnvironmentSignal[]
      heroineLifeState?: HeroineLifeState
      characterLoreCandidates?: CharacterLoreCandidate[]
      plannerPlan?: PassiveReplyPlan
      replyStylePrompt?: string
    },
  ): ReplyContextBuild {
    const relationshipLine = `relationship stage=${relationship.stage}, affection=${relationship.affection}, trust=${relationship.trust}`
    const persona = normalizePersona(options?.persona)
    const relationshipAttitude = this.relationshipAttitudeResolver.resolve(persona, relationship)
    const promptNow = options?.now ?? inferReplyPromptNow(messages)
    const memoryLayer = takeRecent((options?.memories ?? []), maxMemories, getMemoryContextTimestamp).map(toPromptMemory)
    const dayEventLayer = takeRecent((options?.dayEvents ?? []), maxDayEvents, getDayEventContextTimestamp).map(toPromptDayEvent)
    const userProfileLayer = options?.userProfile ? toPromptUserProfile(options.userProfile) : undefined
    const userScheduleLayer = takeRecent((options?.userSchedule ?? []), maxUserScheduleItems, getUserScheduleContextTimestamp)
      .map(toPromptUserScheduleItem)
    const storyArcLayer = takeRecent((options?.storyArcs ?? []), maxStoryArcs, (story) => story.updatedAt)
      .map(toPromptStoryArc)
    const environmentLayer = takeRecent((options?.environmentSignals ?? []), maxEnvironmentSignals, (signal) => signal.startsAt)
      .map(toPromptEnvironmentSignal)
    const heroineLifeStateLayer = options?.heroineLifeState ? toPromptHeroineLifeState(options.heroineLifeState) : undefined
    const characterBiographyLayer = takeRevealedBiography(persona.biography ?? [], relationship.stage)
      .map(toPromptBiographyEvent)
    const characterLoreLayer = takeRecent(
      (options?.characterLoreCandidates ?? []).filter((candidate) => candidate.status === 'accepted'),
      maxCharacterLoreCandidates,
      (candidate) => candidate.updatedAt,
    ).map(toPromptCharacterLore)
    const recentMessageLayer = takeRecent(messages, maxReplyMessages, (message) => message.createdAt)
      .map(toPromptRecentMessage)

    const promptPersona = toPromptPersona(persona)
    const contextLayers = buildReplyContextLayers({
      persona,
      relationship,
      relationshipAttitude,
      promptPersona,
      oocGuards: limitContextIds(persona.oocGuards ?? []),
      characterBiographyLayer,
      characterLoreLayer,
      memoryLayer,
      userProfileLayer,
      userScheduleLayer,
      storyArcLayer,
      environmentLayer,
      heroineLifeStateLayer,
      dayEventLayer,
      recentMessageLayer,
    }, this.replyContextSources, options?.plannerPlan)
    const trace: ReplyLayerTrace = {
      action: 'reply',
      now: promptNow,
      persona: promptPersona,
      relationship: {
        stage: relationship.stage,
        affection: relationship.affection,
        trust: relationship.trust,
        familiarity: relationship.familiarity,
        mood: relationship.mood,
      },
      relationshipAttitude,
      oocGuards: limitContextIds(persona.oocGuards ?? []),
      contextLayers,
      characterBiography: characterBiographyLayer,
      characterLore: characterLoreLayer,
      userMemories: memoryLayer,
      userProfile: userProfileLayer,
      userSchedule: userScheduleLayer,
      storyArcs: storyArcLayer,
      environmentSignals: environmentLayer,
      heroineLifeState: heroineLifeStateLayer,
      dayEvents: dayEventLayer,
      recentMessages: recentMessageLayer,
    }
    const plannerPlan = options?.plannerPlan
    const promptCharacterBiography = isSourceAllowedForPrompt('character_biography', plannerPlan) ? characterBiographyLayer : []
    const promptCharacterLore = isSourceAllowedForPrompt('character_lore', plannerPlan) ? characterLoreLayer : []
    const promptMemories = isSourceAllowedForPrompt('user_memory', plannerPlan) ? memoryLayer : []
    const promptUserProfile = isSourceAllowedForPrompt('user_profile', plannerPlan) ? userProfileLayer : undefined
    const promptUserSchedule = isSourceAllowedForPrompt('user_schedule', plannerPlan) ? userScheduleLayer : []
    const promptStoryArcs = isSourceAllowedForPrompt('story_state', plannerPlan) ? storyArcLayer : []
    const promptEnvironmentSignals = isSourceAllowedForPrompt('environment', plannerPlan) ? environmentLayer : []
    const promptHeroineLifeState = isSourceAllowedForPrompt('heroine_life_state', plannerPlan) ? heroineLifeStateLayer : undefined
    const promptDayEvents = isSourceAllowedForPrompt('her_day', plannerPlan) ? dayEventLayer : []

    return {
      trace,
      messages: [
        { role: 'system', content: `${relationshipLine}, heroine=${persona.name}` },
        {
          role: 'system',
          content: JSON.stringify({
            task: 'Reply as GalPet heroine using current local context',
            now: promptNow,
            persona: promptPersona,
            oocGuards: trace.oocGuards,
            contextLayers,
            planner: options?.plannerPlan ? toPromptPlannerPlan(options.plannerPlan) : undefined,
            replyStyle: options?.replyStylePrompt,
            characterBiography: promptCharacterBiography,
            characterLore: promptCharacterLore,
            relationship: trace.relationship,
            relationshipAttitude,
            memories: promptMemories,
            userProfile: promptUserProfile,
            userSchedule: promptUserSchedule,
            storyArcs: promptStoryArcs,
            environmentSignals: promptEnvironmentSignals,
            heroineLifeState: promptHeroineLifeState,
            dayEvents: promptDayEvents,
          }),
        },
        ...recentMessageLayer.map(toAIChatMessage),
      ],
    }
  }

  buildReplyMessages(
    messages: Message[],
    relationship: RelationshipState,
    options?: {
      now?: string
      memories?: Memory[]
      dayEvents?: HerDayEvent[]
      persona?: HeroinePersona
      userProfile?: UserProfile
      userSchedule?: UserScheduleItem[]
      storyArcs?: StoryArcState[]
      environmentSignals?: EnvironmentSignal[]
      heroineLifeState?: HeroineLifeState
      characterLoreCandidates?: CharacterLoreCandidate[]
      plannerPlan?: PassiveReplyPlan
      replyStylePrompt?: string
    },
  ): AIChatMessage[] {
    return this.buildReplyContext(messages, relationship, options).messages
  }

  buildDayPlanningMessages(
    relationship: RelationshipState,
    now: string,
    memories: Memory[],
    recentMessages: Message[],
    options?: {
      persona?: HeroinePersona
      userProfile?: UserProfile
      userSchedule?: UserScheduleItem[]
      storyArcs?: StoryArcState[]
      environmentSignals?: EnvironmentSignal[]
      characterLoreCandidates?: CharacterLoreCandidate[]
    },
  ): AIChatMessage[] {
    const persona = normalizePersona(options?.persona)
    const userProfileLayer = options?.userProfile ? toPromptUserProfile(options.userProfile) : undefined
    const userScheduleLayer = takeRecent((options?.userSchedule ?? []), maxPlanningUserScheduleItems, getUserScheduleContextTimestamp)
      .map(toPromptUserScheduleItem)
    const relationshipAttitude = this.relationshipAttitudeResolver.resolve(persona, relationship)
    const environmentLayer = takePlanningEnvironmentSignals(options?.environmentSignals ?? [])
    const characterLoreLayer = takeRecent(
      (options?.characterLoreCandidates ?? []).filter((candidate) => candidate.status === 'accepted'),
      maxPlanningCharacterLoreCandidates,
      (candidate) => candidate.updatedAt,
    ).map(toPlanningCharacterLore)
    const memoryLayer = takeRecent(memories, maxPlanningMemories, getMemoryContextTimestamp)
      .map(toPlanningMemory)
    const recentMessageLayer = takeRecent(recentMessages, maxPlanningMessages, (message) => message.createdAt)
      .map(toPlanningRecentMessage)
    const biographyPlanningHints = takePlanningBiographyHints(persona.biography ?? [])
    return [
      {
        role: 'user',
        content: JSON.stringify({
          task: 'Plan GalPet heroine day events from life-planning inputs',
          now,
          lifePlanning: {
            fixedCommitments: userScheduleLayer,
            bodyAndEnergy: {
              profile: limitPlanningSummary(persona.profile),
              relationshipMood: relationship.mood,
              planningNote: 'Use health, energy, sleep, and emotional load to keep the day believable. Do not over-schedule fragile or low-energy days.',
            },
            routineTemplate: {
              interests: limitPlanningList(persona.interests ?? []),
              likes: limitPlanningList(persona.likes ?? []),
              dislikes: limitPlanningList(persona.dislikes ?? []),
              informationSources: limitPlanningList(persona.informationSources ?? []),
            },
            relationshipBoundary: {
              stage: relationship.stage,
              affection: relationship.affection,
              trust: relationship.trust,
              familiarity: relationship.familiarity,
              mood: relationship.mood,
              replyBoundary: relationshipAttitude.replyBoundary,
              proactiveBoundary: relationshipAttitude.proactiveBoundary,
              blockedTopics: limitPlanningList(relationshipAttitude.blockedTopics),
              proactiveFrequency: relationshipAttitude.proactiveFrequency,
            },
            personaCore: toPromptPersona(persona),
            biographyPlanningHints,
            characterLore: characterLoreLayer,
          },
          relationship: {
            stage: relationship.stage,
            affection: relationship.affection,
            trust: relationship.trust,
            familiarity: relationship.familiarity,
            mood: relationship.mood,
          },
          recentRelationship: {
            memories: memoryLayer,
            userProfile: userProfileLayer,
            recentMessages: recentMessageLayer,
          },
          storyBoundaries: takeRecent((options?.storyArcs ?? []), maxPlanningStoryArcs, (story) => story.updatedAt)
            .map(toPlanningStoryBoundary),
          environmentSignals: environmentLayer,
          output: 'Return JSON only. Generate her own daily life timeline; do not create news/weather/user-schedule entries as her day events.',
        }),
      },
    ]
  }
}

const maxReplyMessages = 16
const maxPlanningMessages = 4
const maxMemories = 12
const maxPlanningMemories = 6
const maxDayEvents = 8
const maxContextMessageTextLength = 1000
const maxPlanningMessageTextLength = 360
const maxContextMemorySummaryLength = 240
const maxPlanningSummaryLength = 160
const maxContextEventTitleLength = 80
const maxContextEventSummaryLength = 280
const maxContextIdListItems = 6
const maxPlanningListItems = 6
const maxContextPersonaFieldLength = 320
const maxCharacterBiographyItems = 12
const maxPlanningBiographyHints = 5
const maxCharacterLoreCandidates = 8
const maxPlanningCharacterLoreCandidates = 3
const maxUserScheduleItems = 8
const maxPlanningUserScheduleItems = 6
const maxStoryArcs = 6
const maxPlanningStoryArcs = 3
const maxEnvironmentSignals = 6
const maxPlanningEnvironmentSignals = 3
const maxContextLayerSummaryLength = 220

const relationshipStageRank: Record<RelationshipStage, number> = {
  stranger: 0,
  acquaintance: 1,
  friend: 2,
  close: 3,
}

function takeRecent<Item>(items: Item[], maxItems: number, getTimestamp: (item: Item) => string): Item[] {
  return [...items]
    .sort((left, right) => Date.parse(getTimestamp(left)) - Date.parse(getTimestamp(right)))
    .slice(-maxItems)
}

function getMemoryContextTimestamp(memory: Memory): string {
  return memory.lastUsedAt ?? memory.createdAt
}

function getDayEventContextTimestamp(event: HerDayEvent): string {
  return event.timeWindow.start
}

function getUserScheduleContextTimestamp(item: UserScheduleItem): string {
  return item.timeWindow.start
}

function inferReplyPromptNow(messages: Message[]): string | undefined {
  const latestTimestamp = takeRecent(messages, 1, (message) => message.createdAt)[0]?.createdAt
  if (!latestTimestamp) {
    return undefined
  }
  const parsedTimestamp = Date.parse(latestTimestamp)
  if (Number.isNaN(parsedTimestamp)) {
    return undefined
  }
  return new Date(parsedTimestamp + 60_000).toISOString()
}

function toAIChatMessage(message: Message): AIChatMessage {
  if (message.role === 'heroine') {
    return { role: 'assistant', content: limitContextText(message.text) }
  }
  if (message.role === 'system') {
    return { role: 'system', content: limitContextText(message.text) }
  }
  return { role: 'user', content: limitContextText(message.text) }
}

function toPromptRecentMessage(
  message: Message,
): ReplyLayerTrace['recentMessages'][number] {
  return {
    id: message.id,
    role: message.role,
    source: message.source,
    text: limitContextText(message.text),
    createdAt: message.createdAt,
    relatedEventId: message.relatedEventId,
    relatedMemoryIds: message.relatedMemoryIds,
    ...toPromptProvenance(message, message.source === 'chat' || message.source === 'proactive' ? 'runtime_chat' : 'unknown_legacy'),
  }
}

function toPromptMemory(memory: Memory): ReplyLayerTrace['userMemories'][number] {
  return {
    id: memory.id,
    kind: memory.kind,
    summary: limitMemorySummary(memory.summary),
    confidence: memory.confidence,
    evidenceMessageIds: limitContextIds(memory.evidenceMessageIds),
    ...toPromptProvenance(memory, 'unknown_legacy'),
  }
}

function toPromptUserProfile(profile: UserProfile): NonNullable<ReplyLayerTrace['userProfile']> {
  return {
    id: profile.id,
    displayName: profile.displayName,
    summary: limitContextLayerSummary(profile.summary),
    interests: limitContextIds(profile.interests),
    sensitivities: limitContextIds(profile.sensitivities),
    activeHours: profile.activeHours,
    sleepHours: profile.sleepHours,
    preferredAddress: profile.preferredAddress,
    informationPreferences: limitContextIds(profile.informationPreferences),
    ...toPromptProvenance(profile, 'unknown_legacy'),
  }
}

function toPromptUserScheduleItem(item: UserScheduleItem): ReplyLayerTrace['userSchedule'][number] {
  return {
    id: item.id,
    title: limitEventTitle(item.title),
    summary: limitEventSummary(item.summary),
    timeWindow: item.timeWindow,
    kind: item.kind,
    importance: item.importance,
    interruptionRisk: item.interruptionRisk,
    status: item.status,
    memoryAnchors: limitContextIds(item.memoryAnchors),
    ...toPromptProvenance(item, 'unknown_legacy'),
  }
}

function toPromptStoryArc(story: StoryArcState): ReplyLayerTrace['storyArcs'][number] {
  return {
    id: story.id,
    title: limitEventTitle(story.title),
    summary: limitContextLayerSummary(story.summary),
    status: story.status,
    requiredStage: story.requiredStage,
    triggerTags: limitContextIds(story.triggerTags),
    relatedBiographyIds: limitContextIds(story.relatedBiographyIds),
    discussedMemoryIds: limitContextIds(story.discussedMemoryIds),
    ...toPromptProvenance(story, 'unknown_legacy'),
  }
}

function toPromptEnvironmentSignal(signal: EnvironmentSignal): ReplyLayerTrace['environmentSignals'][number] {
  return {
    id: signal.id,
    kind: signal.kind,
    title: limitEventTitle(signal.title),
    summary: limitContextLayerSummary(signal.summary),
    startsAt: signal.startsAt,
    endsAt: signal.endsAt,
    relevance: signal.relevance,
    tags: limitContextIds(signal.tags),
    ...toPromptProvenance(signal, 'unknown_legacy'),
  }
}

function toPromptHeroineLifeState(state: HeroineLifeState): NonNullable<ReplyLayerTrace['heroineLifeState']> {
  return {
    id: state.id,
    currentActivity: limitEventTitle(state.currentActivity),
    location: state.location,
    mood: state.mood,
    energy: state.energy,
    bodyState: state.bodyState,
    availability: state.availability,
    activeEventId: state.activeEventId,
    contextIds: limitContextIds(state.contextIds),
    mediaIntents: state.mediaIntents.map((intent) => ({
      kind: intent.kind,
      description: limitEventSummary(intent.description),
    })),
    enteredAt: state.enteredAt,
    updatedAt: state.updatedAt,
    previousStateId: state.previousStateId,
    transitionReason: state.transitionReason,
    lastInteractionAt: state.lastInteractionAt,
    recentInteractionIds: state.recentInteractionIds,
    suppressedUntil: state.suppressedUntil,
    emotionalValence: state.emotionalValence,
    proactiveDesire: state.proactiveDesire,
    ...toPromptProvenance(state, 'unknown_legacy'),
  }
}

function toPromptDayEvent(event: HerDayEvent): ReplyLayerTrace['dayEvents'][number] {
  return {
    id: event.id,
    title: limitEventTitle(event.title),
    summary: limitEventSummary(event.summary),
    timeWindow: event.timeWindow,
    activityType: event.activityType,
    location: event.location,
    availability: event.availability,
    routineSlot: event.routineSlot,
    mood: event.mood,
    tags: limitContextIds(event.tags),
    contactDesire: event.contactDesire,
    interruptionRisk: event.interruptionRisk,
    memoryAnchors: limitContextIds(event.memoryAnchors),
    status: event.status,
    ...toPromptProvenance(event, 'unknown_legacy'),
  }
}

function toPromptBiographyEvent(
  event: CharacterBiographyEvent,
): ReplyLayerTrace['characterBiography'][number] {
  return {
    id: event.id,
    title: limitEventTitle(event.title),
    summary: limitEventSummary(event.summary),
    revealGate: event.revealGate,
    tags: limitContextIds(event.tags),
  }
}

function toPromptCharacterLore(
  candidate: CharacterLoreCandidate,
): ReplyLayerTrace['characterLore'][number] {
  return {
    id: candidate.id,
    summary: limitContextLayerSummary(candidate.summary),
    relatedBiographyIds: limitContextIds(candidate.relatedBiographyIds),
    contextIds: limitContextIds(candidate.contextIds),
    confidence: candidate.confidence,
    status: candidate.status,
    ...toPromptProvenance(candidate, 'ai_generated'),
  }
}

function toPlanningCharacterLore(candidate: CharacterLoreCandidate): Pick<
  ReplyLayerTrace['characterLore'][number],
  'id' | 'summary' | 'relatedBiographyIds' | 'confidence' | 'status' | 'origin' | 'originDetail' | 'sourceRunId'
> {
  return {
    id: candidate.id,
    summary: limitPlanningSummary(candidate.summary),
    relatedBiographyIds: limitContextIds(candidate.relatedBiographyIds),
    confidence: candidate.confidence,
    status: candidate.status,
    ...toPromptProvenance(candidate, 'ai_generated'),
  }
}

function toPlanningMemory(memory: Memory): Pick<
  ReplyLayerTrace['userMemories'][number],
  'id' | 'kind' | 'summary' | 'confidence' | 'evidenceMessageIds' | 'origin' | 'originDetail' | 'sourceRunId'
> {
  return {
    id: memory.id,
    kind: memory.kind,
    summary: limitPlanningSummary(memory.summary),
    confidence: memory.confidence,
    evidenceMessageIds: limitContextIds(memory.evidenceMessageIds),
    ...toPromptProvenance(memory, 'unknown_legacy'),
  }
}

function toPlanningRecentMessage(
  message: Message,
): Pick<ReplyLayerTrace['recentMessages'][number], 'id' | 'role' | 'source' | 'text' | 'createdAt' | 'relatedEventId' | 'relatedMemoryIds' | 'origin' | 'originDetail' | 'sourceRunId'> {
  return {
    id: message.id,
    role: message.role,
    source: message.source,
    text: limitPlanningMessageText(message.text),
    createdAt: message.createdAt,
    relatedEventId: message.relatedEventId,
    relatedMemoryIds: message.relatedMemoryIds,
    ...toPromptProvenance(message, message.source === 'chat' || message.source === 'proactive' ? 'runtime_chat' : 'unknown_legacy'),
  }
}

function toPlanningStoryBoundary(story: StoryArcState): Pick<
  ReplyLayerTrace['storyArcs'][number],
  'id' | 'title' | 'summary' | 'status' | 'requiredStage' | 'triggerTags' | 'discussedMemoryIds' | 'origin' | 'originDetail' | 'sourceRunId'
> {
  return {
    id: story.id,
    title: limitEventTitle(story.title),
    summary: limitPlanningSummary(story.summary),
    status: story.status,
    requiredStage: story.requiredStage,
    triggerTags: limitContextIds(story.triggerTags),
    discussedMemoryIds: limitContextIds(story.discussedMemoryIds),
    ...toPromptProvenance(story, 'unknown_legacy'),
  }
}

function toPlanningEnvironmentSignal(signal: EnvironmentSignal): ReplyLayerTrace['environmentSignals'][number] {
  return {
    id: signal.id,
    kind: signal.kind,
    title: limitEventTitle(signal.title),
    summary: limitPlanningSummary(signal.summary),
    startsAt: signal.startsAt,
    endsAt: signal.endsAt,
    relevance: signal.relevance,
    tags: limitContextIds(signal.tags),
    ...toPromptProvenance(signal, 'unknown_legacy'),
  }
}

function takePlanningEnvironmentSignals(signals: EnvironmentSignal[]): ReplyLayerTrace['environmentSignals'] {
  return [...signals]
    .sort((left, right) => {
      const relevanceDelta = (right.relevance ?? 0) - (left.relevance ?? 0)
      return relevanceDelta !== 0 ? relevanceDelta : Date.parse(right.startsAt) - Date.parse(left.startsAt)
    })
    .slice(0, maxPlanningEnvironmentSignals)
    .map(toPlanningEnvironmentSignal)
}

const planningBiographyTags = new Set([
  'daily-life',
  'routine',
  'health',
  'school',
  'effort',
  'comfort',
  'home',
  'family',
  'drama-club',
  'hobby',
])

function takePlanningBiographyHints(events: CharacterBiographyEvent[]): ReplyLayerTrace['characterBiography'] {
  return events
    .filter((event) => !event.tags.some((tag) => tag === 'deep-biography' || tag === 'future' || tag === 'guilt'))
    .filter((event) => event.tags.some((tag) => planningBiographyTags.has(tag)))
    .slice(-maxPlanningBiographyHints)
    .map((event) => ({
      id: event.id,
      title: limitEventTitle(event.title),
      summary: limitPlanningSummary(event.summary),
      revealGate: event.revealGate,
      tags: limitContextIds(event.tags),
    }))
}

function toPromptPersona(persona: HeroinePersona): ReplyLayerTrace['persona'] {
  return {
    name: persona.name,
    profile: persona.profile,
    speakingStyle: persona.speakingStyle,
  }
}

function takeRevealedBiography(events: CharacterBiographyEvent[], stage: RelationshipStage): CharacterBiographyEvent[] {
  return events
    .filter((event) => relationshipStageRank[stage] >= relationshipStageRank[event.revealGate])
    .slice(-maxCharacterBiographyItems)
}

function buildReplyContextLayers(
  input: ReplyContextSourceInput,
  sources: ReplyContextSource[] = defaultReplyContextSources,
  plannerPlan?: PassiveReplyPlan,
): ContextLayerTrace[] {
  return sources.flatMap((source) => {
    const collected = source.collect(input)
    const layers = Array.isArray(collected) ? collected : collected ? [collected] : []
    return layers.map((layer) => applyPlannerToContextLayer(layer, plannerPlan))
  })
}

function buildDefaultReplyContextLayers(input: ReplyContextSourceInput): ContextLayerTrace[] {
  return [
    makeContextLayer({
      sourceId: 'character_core',
      label: '角色核心卡',
      reason: '稳定身份、名字、基础人格和说话风格必须每轮可见。',
      priority: 100,
      tokenBudget: 420,
      dataOrigin: 'builtin',
      items: [{
        id: 'character_core',
        kind: 'persona',
        title: input.promptPersona.name,
        summary: `${input.promptPersona.profile} ${input.promptPersona.speakingStyle}`.trim(),
      }],
    }),
    makeContextLayer({
      sourceId: 'character_preferences',
      label: '角色兴趣/喜欢/雷点',
      reason: '会议要求兴趣、喜欢、雷点不继续塞进泛化人设。',
      priority: 94,
      tokenBudget: 360,
      dataOrigin: 'builtin',
      items: toPersonaPreferenceItems(input.persona),
    }),
    makeContextLayer({
      sourceId: 'relationship_attitude',
      label: '关系阶段态度',
      reason: '同一角色在不同关系阶段应有不同边界和亲近程度。',
      priority: 90,
      tokenBudget: 260,
      dataOrigin: 'builtin',
      items: toRelationshipAttitudeItems(input.relationshipAttitude),
    }),
    makeContextLayer({
      sourceId: 'heroine_life_state',
      label: '角色生活状态',
      reason: '角色当前活动、地点、心情、身体状态和自拍意图需要独立于日程列表进入上下文。',
      priority: 88,
      tokenBudget: 320,
      dataOrigin: summarizePromptOrigins(input.heroineLifeStateLayer ? [input.heroineLifeStateLayer] : []),
      items: input.heroineLifeStateLayer ? [{
        id: input.heroineLifeStateLayer.id,
        kind: 'heroine_life_state',
        title: input.heroineLifeStateLayer.currentActivity,
        summary: `${input.heroineLifeStateLayer.location} / ${input.heroineLifeStateLayer.mood} / ${input.heroineLifeStateLayer.availability}`,
        ...toContextItemProvenance(input.heroineLifeStateLayer),
        metadata: {
          currentActivity: input.heroineLifeStateLayer.currentActivity,
          location: input.heroineLifeStateLayer.location,
          mood: input.heroineLifeStateLayer.mood,
          energy: input.heroineLifeStateLayer.energy,
          bodyState: input.heroineLifeStateLayer.bodyState,
          availability: input.heroineLifeStateLayer.availability,
          activeEventId: input.heroineLifeStateLayer.activeEventId,
          contextIds: input.heroineLifeStateLayer.contextIds,
          mediaIntents: input.heroineLifeStateLayer.mediaIntents,
          enteredAt: input.heroineLifeStateLayer.enteredAt,
          updatedAt: input.heroineLifeStateLayer.updatedAt,
          transitionReason: input.heroineLifeStateLayer.transitionReason,
          lastInteractionAt: input.heroineLifeStateLayer.lastInteractionAt,
          suppressedUntil: input.heroineLifeStateLayer.suppressedUntil,
          emotionalValence: input.heroineLifeStateLayer.emotionalValence,
          proactiveDesire: input.heroineLifeStateLayer.proactiveDesire,
        },
      }] : [],
    }),
    makeContextLayer({
      sourceId: 'story_state',
      label: '剧情状态',
      reason: '好感度剧情需要知道是否已解锁、已聊过或被屏蔽。',
      priority: 86,
      tokenBudget: 520,
      dataOrigin: summarizePromptOrigins(input.storyArcLayer),
      items: input.storyArcLayer.map((story) => ({
        id: story.id,
        kind: 'story_arc',
        title: story.title,
        summary: story.summary,
        ...toContextItemProvenance(story),
        metadata: {
          status: story.status,
          requiredStage: story.requiredStage,
          relatedBiographyIds: story.relatedBiographyIds,
        },
      })),
    }),
    makeContextLayer({
      sourceId: 'user_profile',
      label: '用户画像',
      reason: '用户作息、兴趣、雷点和称呼偏好是回复和主动消息的基础过滤层。',
      priority: 84,
      tokenBudget: 420,
      dataOrigin: summarizePromptOrigins(input.userProfileLayer ? [input.userProfileLayer] : []),
      items: input.userProfileLayer ? [{
        id: input.userProfileLayer.id,
        kind: 'user_profile',
        title: input.userProfileLayer.displayName ?? '用户画像',
        summary: input.userProfileLayer.summary,
        ...toContextItemProvenance(input.userProfileLayer),
        metadata: {
          interests: input.userProfileLayer.interests,
          sensitivities: input.userProfileLayer.sensitivities,
          activeHours: input.userProfileLayer.activeHours,
          sleepHours: input.userProfileLayer.sleepHours,
          preferredAddress: input.userProfileLayer.preferredAddress,
          informationPreferences: input.userProfileLayer.informationPreferences,
        },
      }] : [],
    }),
    makeContextLayer({
      sourceId: 'environment',
      label: '环境事件',
      reason: '天气、新闻、节假日等外部信号是主动关心和日常话题的来源。',
      priority: 76,
      tokenBudget: 420,
      dataOrigin: summarizePromptOrigins(input.environmentLayer),
      items: input.environmentLayer.map((signal) => ({
        id: signal.id,
        kind: signal.kind,
        title: signal.title,
        summary: signal.summary,
        ...toContextItemProvenance(signal),
        metadata: { relevance: signal.relevance, tags: signal.tags },
      })),
    }),
    makeContextLayer({
      sourceId: 'user_schedule',
      label: '用户日程',
      reason: '用户日程决定提醒、打扰风险和是否适合主动联系。',
      priority: 74,
      tokenBudget: 520,
      dataOrigin: summarizePromptOrigins(input.userScheduleLayer),
      items: input.userScheduleLayer.map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        summary: item.summary,
        ...toContextItemProvenance(item),
        metadata: {
          timeWindow: item.timeWindow,
          importance: item.importance,
          interruptionRisk: item.interruptionRisk,
          status: item.status,
          memoryAnchors: item.memoryAnchors,
        },
      })),
    }),
    makeContextLayer({
      sourceId: 'user_memory',
      label: '用户记忆',
      reason: '长期用户记忆提供偏好、承诺、事实和关系印象。',
      priority: 72,
      tokenBudget: 700,
      dataOrigin: summarizePromptOrigins(input.memoryLayer),
      items: input.memoryLayer.map((memory) => ({
        id: memory.id,
        kind: memory.kind,
        summary: memory.summary,
        ...toContextItemProvenance(memory),
        metadata: { confidence: memory.confidence, evidenceMessageIds: memory.evidenceMessageIds },
      })),
    }),
    makeContextLayer({
      sourceId: 'character_biography',
      label: '角色传记',
      reason: '传记负责经历和性格形成，不负责所有规则。',
      priority: 68,
      tokenBudget: 760,
      dataOrigin: 'builtin',
      items: input.characterBiographyLayer.map((event) => ({
        id: event.id,
        kind: 'biography',
        title: event.title,
        summary: event.summary,
        metadata: { revealGate: event.revealGate, tags: event.tags },
      })),
    }),
    ...(input.characterLoreLayer.length > 0
      ? [makeContextLayer({
          sourceId: 'character_lore',
          label: '角色补充经历',
          reason: 'AI 对角色经历的补充必须先审核，接受后才作为可召回扩展层。',
          priority: 64,
          tokenBudget: 520,
          dataOrigin: 'ai_generated',
          items: input.characterLoreLayer.map((candidate) => ({
            id: candidate.id,
            kind: 'character_lore',
            summary: candidate.summary,
            ...toContextItemProvenance(candidate),
            metadata: {
              relatedBiographyIds: candidate.relatedBiographyIds,
              contextIds: candidate.contextIds,
              confidence: candidate.confidence,
              status: candidate.status,
            },
          })),
        })]
      : []),
    makeContextLayer({
      sourceId: 'her_day',
      label: '她的日程',
      reason: '她自己的日程让回复知道她此刻可能在做什么。',
      priority: 60,
      tokenBudget: 580,
      dataOrigin: summarizePromptOrigins(input.dayEventLayer),
      items: input.dayEventLayer.map((event) => ({
        id: event.id,
        kind: 'her_day_event',
        title: event.title,
        summary: event.summary,
        ...toContextItemProvenance(event),
        metadata: {
          timeWindow: event.timeWindow,
          mood: event.mood,
          contactDesire: event.contactDesire,
          interruptionRisk: event.interruptionRisk,
          memoryAnchors: event.memoryAnchors,
          status: event.status,
        },
      })),
    }),
    makeContextLayer({
      sourceId: 'recent_messages',
      label: '最近对话',
      reason: '最近对话提供短期上下文和当前用户输入。',
      priority: 54,
      tokenBudget: 900,
      dataOrigin: summarizePromptOrigins(input.recentMessageLayer),
      items: input.recentMessageLayer.map((message) => ({
        id: message.id,
        kind: message.role,
        summary: message.text,
        ...toContextItemProvenance(message),
        metadata: {
          source: message.source,
          createdAt: message.createdAt,
          relatedEventId: message.relatedEventId,
          relatedMemoryIds: message.relatedMemoryIds,
        },
      })),
    }),
  ]
}

const defaultReplyContextSourceIds = [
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
] as const

export const defaultReplyContextSources: ReplyContextSource[] = defaultReplyContextSourceIds.map((sourceId) => ({
  id: sourceId,
  label: sourceId,
  collect(input) {
    return buildDefaultReplyContextLayers(input).find((layer) => layer.sourceId === sourceId)
  },
}))

function makeContextLayer(input: Omit<ContextLayerTrace, 'includedInPrompt'>): ContextLayerTrace {
  return {
    ...input,
    dataOrigin: input.dataOrigin ?? summarizePromptOrigins(input.items),
    includedInPrompt: input.items.length > 0 || input.sourceId === 'character_core',
  }
}

function applyPlannerToContextLayer(layer: ContextLayerTrace, plannerPlan?: PassiveReplyPlan): ContextLayerTrace {
  if (!plannerPlan) {
    return layer
  }
  const allowed = plannerPlan.contextPlan.allowedSourceIds.includes(layer.sourceId as never)
  const suppressedReason = plannerPlan.contextPlan.suppressedReasons.find((item) => item.sourceId === layer.sourceId)?.reason
  return {
    ...layer,
    includedInPrompt: layer.includedInPrompt && allowed,
    planner: {
      allowed,
      ...(suppressedReason ? { reason: suppressedReason } : {}),
    },
  }
}

function isSourceAllowedForPrompt(sourceId: string, plannerPlan?: PassiveReplyPlan): boolean {
  if (!plannerPlan) {
    return true
  }
  return plannerPlan.contextPlan.allowedSourceIds.includes(sourceId as never)
}

function toPromptPlannerPlan(plan: PassiveReplyPlan) {
  return {
    source: plan.source,
    action: plan.action,
    replyIntent: plan.replyIntent,
    reason: plan.reason,
    confidence: plan.confidence,
    allowedSourceIds: plan.contextPlan.allowedSourceIds,
    suppressedSourceIds: plan.contextPlan.suppressedSourceIds,
    suppressedReasons: plan.contextPlan.suppressedReasons,
    memoryQueries: plan.contextPlan.memoryQueries,
    scheduleQueries: plan.contextPlan.scheduleQueries,
    environmentQueries: plan.contextPlan.environmentQueries,
    storyQueries: plan.contextPlan.storyQueries,
    replyGuidance: plan.replyGuidance,
  }
}

function toPromptProvenance(value: Partial<DataProvenance>, fallback: LabDataOrigin): Partial<DataProvenance> {
  return {
    origin: value.origin ?? fallback,
    ...(value.originDetail ? { originDetail: value.originDetail } : {}),
    ...(value.sourceRunId ? { sourceRunId: value.sourceRunId } : {}),
    ...(value.createdBy ? { createdBy: value.createdBy } : {}),
    ...(value.updatedBy ? { updatedBy: value.updatedBy } : {}),
  }
}

function toContextItemProvenance(value: Partial<DataProvenance>): Pick<ContextLayerTrace['items'][number], 'origin' | 'originDetail' | 'sourceRunId'> {
  return {
    origin: value.origin ?? 'unknown_legacy',
    ...(value.originDetail ? { originDetail: value.originDetail } : {}),
    ...(value.sourceRunId ? { sourceRunId: value.sourceRunId } : {}),
  }
}

function summarizePromptOrigins(items: Array<Partial<DataProvenance> | Pick<ContextLayerTrace['items'][number], 'origin'>>): LabDataOrigin {
  if (items.length === 0) {
    return 'unknown_legacy'
  }
  const origins = new Set(items.map((item) => item.origin ?? 'unknown_legacy'))
  return origins.size === 1 ? [...origins][0] : 'mixed'
}

function toPersonaPreferenceItems(persona: HeroinePersona): ContextLayerTrace['items'] {
  const items: ContextLayerTrace['items'] = []
  if (persona.interests?.length) {
    items.push({ id: 'character_interests', kind: 'interests', summary: limitContextIds(persona.interests).join(' / '), origin: 'builtin' })
  }
  if (persona.likes?.length) {
    items.push({ id: 'character_likes', kind: 'likes', summary: limitContextIds(persona.likes).join(' / '), origin: 'builtin' })
  }
  if (persona.dislikes?.length) {
    items.push({ id: 'character_dislikes', kind: 'dislikes', summary: limitContextIds(persona.dislikes).join(' / '), origin: 'builtin' })
  }
  if (persona.informationSources?.length) {
    items.push({
      id: 'character_information_sources',
      kind: 'information_sources',
      summary: limitContextIds(persona.informationSources).join(' / '),
      origin: 'builtin',
    })
  }
  return items
}

function toRelationshipAttitudeItems(attitude: ResolvedRelationshipAttitude): ContextLayerTrace['items'] {
  return [{
    id: `relationship_attitude_${attitude.stage}`,
    kind: 'relationship_attitude',
    title: `关系阶段 ${attitude.stage} / ${attitude.mood}`,
    summary: limitContextLayerSummary(attitude.summary),
    origin: 'builtin',
    metadata: {
      allowedTopics: attitude.allowedTopics,
      blockedTopics: attitude.blockedTopics,
      proactiveFrequency: attitude.proactiveFrequency,
      addressStyle: attitude.addressStyle,
    },
  }]
}

function limitContextText(text: string): string {
  return text.slice(0, maxContextMessageTextLength)
}

function limitPlanningMessageText(text: string): string {
  return text.slice(0, maxPlanningMessageTextLength)
}

function limitMemorySummary(summary: string): string {
  return summary.slice(0, maxContextMemorySummaryLength)
}

function limitEventTitle(title: string): string {
  return title.slice(0, maxContextEventTitleLength)
}

function limitEventSummary(summary: string): string {
  return summary.slice(0, maxContextEventSummaryLength)
}

function limitContextLayerSummary(summary: string): string {
  return summary.slice(0, maxContextLayerSummaryLength)
}

function limitPlanningSummary(summary: string): string {
  return summary.slice(0, maxPlanningSummaryLength)
}

function limitContextIds(ids: string[]): string[] {
  return ids.slice(0, maxContextIdListItems)
}

function limitPlanningList(items: string[]): string[] {
  return items.slice(0, maxPlanningListItems)
}

function normalizePersona(persona: HeroinePersona | undefined): HeroinePersona {
  const fallback = createDefaultHeroinePersona()
  return {
    name: limitPersonaField(persona?.name || fallback.name),
    profile: limitPersonaField(persona?.profile || fallback.profile),
    speakingStyle: limitPersonaField(persona?.speakingStyle || fallback.speakingStyle),
    biography: persona?.biography ?? fallback.biography,
    oocGuards: (persona?.oocGuards ?? fallback.oocGuards)?.map(limitPersonaField),
    interests: persona?.interests ?? fallback.interests,
    likes: persona?.likes ?? fallback.likes,
    dislikes: persona?.dislikes ?? fallback.dislikes,
    informationSources: persona?.informationSources ?? fallback.informationSources,
    relationshipAttitudes: persona?.relationshipAttitudes ?? fallback.relationshipAttitudes,
    relationshipAttitudeConfig: persona?.relationshipAttitudeConfig ?? fallback.relationshipAttitudeConfig,
  }
}

function limitPersonaField(value: string): string {
  return value.trim().slice(0, maxContextPersonaFieldLength)
}
