export type IsoDateTime = string

export type LabDataOrigin =
  | 'builtin'
  | 'scenario_seed'
  | 'user_edit'
  | 'ai_generated'
  | 'external_api'
  | 'runtime_chat'
  | 'memory_extraction'
  | 'tts_config'
  | 'image_config'
  | 'mixed'
  | 'unknown_legacy'

export type DataProvenance = {
  origin: LabDataOrigin
  originDetail?: string
  sourceRunId?: string
  createdBy?: string
  updatedBy?: string
}

export type AgenticStepTrace = {
  id: string
  label: string
  stage:
    | 'input_gate'
    | 'state_extraction'
    | 'context_build'
    | 'decision_center'
    | 'tool_execution'
    | 'reply'
    | 'session'
    | 'state_writeback'
    | 'outbox'
  status: 'ok' | 'blocked' | 'error' | 'skipped'
  startedAt: IsoDateTime
  finishedAt: IsoDateTime
  durationMs: number
  inputIds: string[]
  outputIds: string[]
  requestId?: string
  reason?: string
  error?: string
  metadata?: Record<string, unknown>
}

export type AgenticRunTrace = {
  id: string
  kind: 'passive_reply' | 'proactive_prepare' | 'proactive_tick' | 'proactive_open' | 'proactive_continue' | 'scheduler_tick'
  status: 'ok' | 'blocked' | 'error'
  startedAt: IsoDateTime
  finishedAt: IsoDateTime
  durationMs: number
  rootInputIds: string[]
  outputIds: string[]
  steps: AgenticStepTrace[]
  error?: string
} & Partial<DataProvenance>

export type RuntimeLogStatus = 'pending' | 'ok' | 'error' | 'skipped' | 'suppressed'

export type RuntimeToolKind =
  | 'ai'
  | 'tts'
  | 'image'
  | 'storage'
  | 'decision'
  | 'context'
  | 'memory'
  | 'scheduler'
  | 'presentation'
  | 'touch'

export type RuntimeLogStep = {
  id: string
  runId: string
  stage: string
  label: string
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  inputIds: string[]
  outputIds: string[]
  reason?: string
  error?: string
  metadata?: Record<string, unknown>
}

export type ToolCallLog = {
  id: string
  runId: string
  stepId?: string
  kind: RuntimeToolKind
  toolName: string
  provider?: string
  requestId?: string
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  request?: unknown
  response?: unknown
  error?: string
}

export type StateMutationLog = {
  id: string
  runId: string
  entityType: string
  entityId: string
  operation: 'create' | 'update' | 'delete' | 'suppress'
  before?: unknown
  after?: unknown
  reason?: string
  createdAt: IsoDateTime
}

export type SuppressedTextLog = {
  id: string
  runId: string
  source: 'fallback_reply' | 'failed_tts' | 'failed_ai' | 'redaction'
  originalText: string
  replacementText: string
  reason: string
  createdAt: IsoDateTime
}

export type RunSnapshot = {
  id: string
  action: string
  source: 'memory-lab' | 'companion-lab' | 'scheduler' | 'local-brain'
  status: RuntimeLogStatus
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
  durationMs?: number
  trigger: {
    kind: string
    text?: string
    entityIds?: string[]
    metadata?: Record<string, unknown>
  }
  steps: RuntimeLogStep[]
  toolCalls: ToolCallLog[]
  stateMutations: StateMutationLog[]
  suppressedTexts: SuppressedTextLog[]
  error?: string
}

export type MessageRole = 'user' | 'heroine' | 'system'
export type MessageSource = 'chat' | 'proactive' | 'feed_backflow' | 'touch' | 'debug'

export type Message = {
  id: string
  role: MessageRole
  source: MessageSource
  text: string
  displaySegments?: string[]
  createdAt: IsoDateTime
  relatedEventId?: string
  relatedMemoryIds?: string[]
  presentationId?: string
} & Partial<DataProvenance>

export type MemoryKind = 'preference' | 'habit' | 'fact' | 'relationship' | 'promise'

export type Memory = {
  id: string
  kind: MemoryKind
  summary: string
  evidenceMessageIds: string[]
  confidence: number
  lastUsedAt?: IsoDateTime
  createdAt: IsoDateTime
} & Partial<DataProvenance>

export type UserProfile = {
  id: string
  displayName?: string
  summary: string
  interests: string[]
  sensitivities: string[]
  activeHours?: { startHour: number; endHour: number }
  sleepHours?: { startHour: number; endHour: number }
  preferredAddress?: string
  informationPreferences: string[]
  updatedAt: IsoDateTime
} & Partial<DataProvenance>

export type UserProfilePatch = {
  summary?: string
  interests?: string[]
  sensitivities?: string[]
  activeHours?: { startHour: number; endHour: number }
  sleepHours?: { startHour: number; endHour: number }
  preferredAddress?: string
  informationPreferences?: string[]
  evidenceMessageIds: string[]
  confidence: number
} & Partial<DataProvenance>

export type UserScheduleKind = 'flight' | 'interview' | 'exam' | 'work' | 'promise' | 'reminder' | 'personal'

export type UserScheduleItem = {
  id: string
  title: string
  summary: string
  timeWindow: { start: IsoDateTime; end: IsoDateTime }
  kind: UserScheduleKind
  importance: number
  interruptionRisk: number
  status: 'planned' | 'active' | 'done' | 'dismissed'
  memoryAnchors: string[]
} & Partial<DataProvenance>

export type RelationshipMood = 'low' | 'calm' | 'bright' | 'shy' | 'upset'
export type RelationshipStage = 'stranger' | 'acquaintance' | 'friend' | 'close'

export type RelationshipState = {
  affection: number
  trust: number
  familiarity: number
  mood: RelationshipMood
  stage: RelationshipStage
  updatedAt: IsoDateTime
} & Partial<DataProvenance>

export type RelationshipSignal = {
  id: string
  kind: 'affection' | 'trust' | 'familiarity' | 'mood'
  summary: string
  delta?: number
  mood?: RelationshipMood
  evidenceMessageIds: string[]
  confidence: number
  createdAt: IsoDateTime
} & Partial<DataProvenance>

export type RelationshipAttitudeConfig = {
  replyBoundary: string
  proactiveBoundary: string
  addressStyle: string
  allowedTopics: string[]
  blockedTopics: string[]
  tone: string
  proactiveFrequency: 'rare' | 'normal' | 'warm'
}

export type ResolvedRelationshipAttitude = RelationshipAttitudeConfig & {
  stage: RelationshipStage
  mood: RelationshipMood
  summary: string
}

export type CharacterBiographyEvent = {
  id: string
  title: string
  summary: string
  age?: string
  period?: string
  source?: string
  event?: string
  detail?: string
  personalityLink?: string
  currentBehavior?: string
  revealGate: RelationshipStage
  cuePhrases?: string[]
  tags: string[]
  dayTriggers?: string[]
}

export type CharacterLoreStatus = 'candidate' | 'accepted' | 'rejected' | 'conflicted'

export type CharacterLoreCandidate = {
  id: string
  summary: string
  originalReplyText: string
  relatedBiographyIds: string[]
  contextIds: string[]
  confidence: number
  status: CharacterLoreStatus
  conflictReason?: string
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
} & Partial<DataProvenance>

export type HeroinePersona = {
  name: string
  profile: string
  speakingStyle: string
  biography?: CharacterBiographyEvent[]
  oocGuards?: string[]
  interests?: string[]
  likes?: string[]
  dislikes?: string[]
  informationSources?: string[]
  relationshipAttitudes?: Partial<Record<RelationshipStage, string>>
  relationshipAttitudeConfig?: Partial<Record<RelationshipStage, Partial<RelationshipAttitudeConfig>>>
}

export type StoryArcState = {
  id: string
  title: string
  summary: string
  status: 'locked' | 'available' | 'active' | 'discussed' | 'blocked'
  requiredStage: RelationshipStage
  triggerTags: string[]
  relatedBiographyIds: string[]
  discussedMemoryIds: string[]
  timeWindow?: { start: IsoDateTime; end: IsoDateTime }
  requiredMemoryIds?: string[]
  blockedTopics?: string[]
  openingSeed?: string
  repeatPolicy?: 'once' | 'cooldown' | 'repeatable'
  discussedEvidenceIds?: string[]
  lastDecisionReason?: string
  updatedAt: IsoDateTime
} & Partial<DataProvenance>

export type StoryArcDefinition = Omit<StoryArcState, 'status' | 'discussedMemoryIds' | 'updatedAt'> & {
  initialStatus?: StoryArcState['status']
}

export type StoryArcRuntimeState = {
  id: string
  storyArcId: string
  status: StoryArcState['status']
  discussedEvidenceIds: string[]
  lastDecisionReason?: string
  updatedAt: IsoDateTime
} & Partial<DataProvenance>

export type StoryTriggerSignal = {
  id: string
  storyArcId?: string
  triggerTags: string[]
  summary: string
  evidenceMessageIds: string[]
  confidence: number
  createdAt: IsoDateTime
} & Partial<DataProvenance>

export type StoryArcDecision = {
  storyArcId: string
  status: StoryArcState['status']
  reason: string
  matchedTriggerTags: string[]
  blockedReasons: ProactiveBlockedReason[]
  contextIds: string[]
}

export type EnvironmentSignal = {
  id: string
  kind: 'weather' | 'news' | 'holiday' | 'trend' | 'local_event'
  title: string
  summary: string
  startsAt: IsoDateTime
  endsAt?: IsoDateTime
  relevance: number
  tags: string[]
} & Partial<DataProvenance>

export type HerDayEvent = {
  id: string
  title: string
  summary: string
  timeWindow: { start: IsoDateTime; end: IsoDateTime }
  activityType?:
    | 'sleep'
    | 'wake'
    | 'meal'
    | 'study'
    | 'work'
    | 'household'
    | 'walk'
    | 'rest'
    | 'hobby'
    | 'social'
    | 'chat'
    | 'quiet'
    | 'other'
  location?: string
  availability?: HeroineLifeState['availability']
  routineSlot?: string
  mood: string
  tags: string[]
  contactDesire: number
  interruptionRisk: number
  memoryAnchors: string[]
  mediaIntents: Array<{ kind: 'photo' | 'note' | 'link'; description: string }>
  status: 'planned' | 'active' | 'done' | 'dismissed'
  publishedFeedPostId?: string
  feedPublishedAt?: IsoDateTime
} & Partial<DataProvenance>

export type HeroineLifeState = {
  id: string
  currentActivity: string
  location: string
  mood: string
  energy: 'low' | 'normal' | 'high'
  bodyState: 'fragile' | 'tired' | 'okay' | 'unknown'
  availability: 'available' | 'busy' | 'quiet'
  activeEventId?: string
  contextIds: string[]
  mediaIntents: HerDayEvent['mediaIntents']
  enteredAt: IsoDateTime
  updatedAt: IsoDateTime
  previousStateId?: string
  transitionReason:
    | 'day_event_started'
    | 'day_event_continues'
    | 'day_event_changed'
    | 'idle'
    | 'idle_continues'
    | 'suppression_continues'
    | 'recovered_from_suppression'
    | 'user_interaction'
    | 'proactive_interaction'
    | 'proactive_ignored'
  lastInteractionAt?: IsoDateTime
  recentInteractionIds?: string[]
  suppressedUntil?: IsoDateTime
  emotionalValence?: number
  proactiveDesire?: number
} & Partial<DataProvenance>

export type TouchGesture = 'tap' | 'hold' | 'stroke'
export type TouchHotspotTarget = 'body' | 'object' | 'scene'
export type TouchReactionOutcome = 'accept' | 'dodge' | 'boundary' | 'ignore'
export type HapticPattern = 'none' | 'light_tick' | 'double_light' | 'soft_pulse'

export type TouchHotspot = {
  id: string
  label: string
  target: TouchHotspotTarget
  minRelationshipStage: RelationshipStage
  enabled: boolean
  blockedReason?: string
  contextIds: string[]
}

export type TouchReactionPlan = {
  id: string
  hotspotId: string
  gesture: TouchGesture
  minRelationshipStage: RelationshipStage
  outcome: TouchReactionOutcome
  responseText: string
  displaySegments?: string[]
  voiceText?: string
  expression: ReplyPresentation['live2d']['expression']
  motionHint: string
  voiceStyle: string
  hapticPattern: HapticPattern
  relationshipDeltaSuggestion: Partial<Pick<RelationshipState, 'affection' | 'trust' | 'familiarity' | 'mood'>>
  cooldownMs: number
  contextIds: string[]
}

export type TouchReactionDeck = {
  id: string
  basedOnLifeStateId: string
  basedOnRelationshipStage: RelationshipStage
  validFrom: IsoDateTime
  validUntil: IsoDateTime
  scene: string
  hotspots: TouchHotspot[]
  reactions: TouchReactionPlan[]
  createdAt: IsoDateTime
} & Partial<DataProvenance>

export type TouchInputLog = {
  id: string
  deckId: string
  hotspotId: string
  gesture: TouchGesture
  outcome: TouchReactionOutcome
  reason: string
  relationshipStage: RelationshipStage
  lifeStateId: string
  reactionPlanId?: string
  messageId?: string
  presentationId?: string
  hapticPattern: HapticPattern
  createdAt: IsoDateTime
} & Partial<DataProvenance>

export type ProactiveCandidate = {
  id: string
  eventId: string
  sourceId?: string
  sourceLabel?: string
  contextIds?: string[]
  score: number
  reason: string
  risk: number
  teaser?: string
  scoreBreakdown?: ProactiveScoreFactor[]
  decisionFactors?: DecisionFactorResult[]
  blockedReasons?: ProactiveBlockedReason[]
  finalDecision?: 'ready' | 'blocked'
  why?: {
    eventTitle: string
    eventStatus: HerDayEvent['status']
    contactDesire: number
    interruptionRisk: number
    relationshipBoost: number
    cooldownPenalty: number
    ignoredPenalty: number
    scoreFormula: string
    memoryAnchorCount: number
    summary: string
  }
  status: 'candidate' | 'shown' | 'opened' | 'completed' | 'dismissed' | 'expired'
  createdAt: IsoDateTime
  completedAt?: IsoDateTime
  dismissedAt?: IsoDateTime
  expiredAt?: IsoDateTime
} & Partial<DataProvenance>

export type ProactiveDeliveryStatus = 'pending' | 'shown' | 'opened' | 'delivered' | 'ignored' | 'failed' | 'expired'

export type ProactiveOutboxItem = {
  id: string
  candidateId: string
  eventId: string
  teaser: string
  deliveryStatus: ProactiveDeliveryStatus
  contextIds: string[]
  sourceId?: string
  sourceLabel?: string
  score: number
  scheduledFor: IsoDateTime
  expiresAt: IsoDateTime
  createdAt: IsoDateTime
  shownAt?: IsoDateTime
  openedAt?: IsoDateTime
  deliveredAt?: IsoDateTime
  ignoredAt?: IsoDateTime
  failedAt?: IsoDateTime
  error?: string
} & Partial<DataProvenance>

export type ExternalSignalRun = {
  id: string
  providerId: string
  providerLabel: string
  status: 'ok' | 'error'
  startedAt: IsoDateTime
  finishedAt: IsoDateTime
  durationMs: number
  input: Record<string, unknown>
  outputSignalIds: string[]
  error?: string
}

export type ProactiveSourceRun = {
  id: string
  sourceId: string
  sourceLabel: string
  status: 'ok' | 'error'
  startedAt: IsoDateTime
  finishedAt: IsoDateTime
  durationMs: number
  inputIds: string[]
  outputCandidateIds: string[]
  error?: string
}

export type ProactiveCandidateDraft = {
  id: string
  eventId?: string
  sourceId: string
  sourceLabel: string
  title: string
  summary: string
  contextIds: string[]
  reason: string
  suggestedWindow: { start: IsoDateTime; end: IsoDateTime }
  contactDesire: number
  interruptionRisk: number
  mediaIntent?: { kind: 'photo' | 'note' | 'link'; description: string }
  tags: string[]
  status?: HerDayEvent['status']
}

export type ProactiveScoreFactor = {
  factorId: string
  label: string
  value: number
  reason: string
}

export type ProactiveBlockedReason = {
  factorId: string
  label: string
  reason: string
}

export type ProactiveCandidateEvaluation = {
  eventId: string
  eventTitle: string
  sourceId: string
  sourceLabel: string
  contextIds: string[]
  score?: number
  scoreBreakdown: ProactiveScoreFactor[]
  decisionFactors?: DecisionFactorResult[]
  blockedReasons: ProactiveBlockedReason[]
  finalDecision: 'ready' | 'blocked'
}

export type ProactiveDecisionReason =
  | 'no_day_events'
  | 'quiet_hours'
  | 'user_sleep_hours'
  | 'user_schedule_busy'
  | 'relationship_stage_blocked'
  | 'recently_dismissed_event'
  | 'recently_completed_event'
  | 'no_eligible_events'
  | 'candidate_ready'
  | 'ai_day_planning_failed'

export type ProactiveDecisionDiagnostics = {
  reason: ProactiveDecisionReason
  summary: string
  eventCount: number
  eligibleEventCount: number
  quietHoursBlocked: boolean
  recentCandidateCount: number
  recentIgnoredCount: number
  candidateEvaluations: ProactiveCandidateEvaluation[]
}

export type DecisionFactorResult = {
  factorId: string
  label: string
  scoreDelta: number
  blocked: boolean
  reason: string
  contextIds: string[]
}

export type DecisionFactorInput = {
  now: IsoDateTime
  event: HerDayEvent
  relationship: RelationshipState
  heroineLifeState?: HeroineLifeState
  userProfile?: UserProfile
  userSchedule: UserScheduleItem[]
  recentCandidateCount: number
  recentIgnoredCount: number
}

export type DecisionFactor = {
  id: string
  label: string
  evaluate(input: DecisionFactorInput): DecisionFactorResult
}

export type ProactiveDecisionLog = {
  id: string
  reason: ProactiveDecisionReason
  candidateIds: string[]
  bestCandidateId?: string
  diagnostics?: ProactiveDecisionDiagnostics
  createdAt: IsoDateTime
}

export type ActionDecisionPhase = 'passive_reply' | 'proactive_tick' | 'proactive_open' | 'proactive_continue' | 'touch_input'

export type ActionDecisionKind =
  | 'reply_text'
  | 'send_image'
  | 'wait'
  | 'no_action'
  | 'show_proactive_teaser'
  | 'open_proactive_chat'
  | 'continue_proactive_chat'
  | 'touch_reaction'

export type ActionDecisionFactor = {
  factorId: string
  label: string
  value?: string | number | boolean
  reason: string
  outcome: 'pass' | 'block' | 'score' | 'info'
}

export type ActionDecisionLog = {
  id: string
  phase: ActionDecisionPhase
  action: ActionDecisionKind
  toolName: string
  reason: string
  targetIds: string[]
  arguments: Record<string, unknown>
  factors: ActionDecisionFactor[]
  createdAt: IsoDateTime
}

export type ProactiveSession = {
  id: string
  candidateId: string
  eventId: string
  status?: 'active' | 'ended'
  endedAt?: IsoDateTime
  openingMessages: Message[]
  choices: Array<{ id: string; label: string; intent: string }>
  usedChoiceIds?: string[]
  media: Array<{ kind: 'image' | 'text' | 'link'; description: string; url?: string }>
  expressionHints: string[]
  voiceStyleHints: string[]
  createdAt: IsoDateTime
}

export type FeedPost = {
  id: string
  eventId: string
  text: string
  media: Array<{ kind: 'image' | 'text' | 'link'; description: string; url?: string }>
  liked: boolean
  createdAt: IsoDateTime
  likedAt?: IsoDateTime
  backflowMessageId?: string
}

export type VisemeFrame = {
  t: number
  mouth: number
  phoneme?: string
}

export type ReplyPresentation = {
  id: string
  messageId: string
  text: string
  voiceText?: string
  voice: {
    provider: string
    requestId?: string
    audioBlobId?: string
    audioUrl?: string
    durationMs?: number
    visemes?: VisemeFrame[]
    status: 'pending' | 'ready' | 'failed' | 'skipped'
    error?: string
    playback?: {
      status: 'playing' | 'ended' | 'blocked' | 'failed' | 'skipped'
      startedAt?: IsoDateTime
      endedAt?: IsoDateTime
      error?: string
    }
  }
  live2d: {
    expression: 'neutral' | 'smile' | 'shy' | 'concerned' | 'sad' | 'playful'
    enterMotion: string
    speakingMotion: string
    exitMotion: string
  }
}

export type PromptLog = {
  id: string
  kind:
    | 'passive_planner'
    | 'reply'
    | 'memory_extraction'
    | 'state_extraction'
    | 'day_planning'
    | 'proactive_teaser'
    | 'proactive_session'
    | 'feed_post'
    | 'feed_backflow'
  request: unknown
  response?: unknown
  error?: string
  requestId?: string
  durationMs?: number
  status: 'ok' | 'error'
  startedAt: IsoDateTime
  finishedAt?: IsoDateTime
}

export type StateExtractionRun = {
  id: string
  status: 'ok' | 'error'
  evidenceMessageIds: string[]
  outputMemoryIds: string[]
  outputUserScheduleIds: string[]
  outputRelationshipSignalIds: string[]
  outputStoryTriggerSignalIds: string[]
  updatedUserProfileId?: string
  createdAt: IsoDateTime
  durationMs?: number
  error?: string
} & Partial<DataProvenance>

export type ContextSourceResult = {
  sourceId: string
  label: string
  reason: string
  priority: number
  tokenBudget: number
  includedInPrompt: boolean
  dataOrigin?: LabDataOrigin
  items: Array<{
    id: string
    kind?: string
    title?: string
    summary?: string
    metadata?: Record<string, unknown>
  } & Partial<DataProvenance>>
}

export type ContextSource = {
  id: string
  label: string
}

export function createDefaultRelationshipState(updatedAt: IsoDateTime): RelationshipState {
  return {
    affection: 10,
    trust: 8,
    familiarity: 0,
    mood: 'calm',
    stage: 'stranger',
    updatedAt,
  }
}

export function createDefaultHeroinePersona(): HeroinePersona {
  return {
    name: '海子姐',
    profile: '住在手机里的 AI galgame 女主，会记住用户，也会过自己的一天。',
    speakingStyle: '自然、亲近、克制地调侃，不像客服或通用 AI 助手。',
  }
}
