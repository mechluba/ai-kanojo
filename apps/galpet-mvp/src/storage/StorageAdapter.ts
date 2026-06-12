import type {
  ActionDecisionLog,
  AgenticRunTrace,
  FeedPost,
  CharacterLoreCandidate,
  EnvironmentSignal,
  ExternalSignalRun,
  HerDayEvent,
  HeroineLifeState,
  Memory,
  Message,
  ProactiveCandidate,
  ProactiveDecisionLog,
  ProactiveOutboxItem,
  ProactiveSourceRun,
  ProactiveSession,
  PromptLog,
  RelationshipSignal,
  RelationshipState,
  ReplyPresentation,
  RunSnapshot,
  StateExtractionRun,
  StoryArcDefinition,
  StoryArcRuntimeState,
  StoryArcState,
  TouchInputLog,
  TouchReactionDeck,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'

export type EntityStore<T extends { id: string }> = {
  save(item: T): Promise<void>
  get(id: string): Promise<T | undefined>
  list(): Promise<T[]>
  delete(id: string): Promise<void>
  clear(): Promise<void>
}

export type RelationshipStore = {
  save(state: RelationshipState): Promise<void>
  get(): Promise<RelationshipState | undefined>
  clear(): Promise<void>
}

export type StorageAdapter = {
  messages: EntityStore<Message>
  memories: EntityStore<Memory>
  relationship: RelationshipStore
  userProfiles: EntityStore<UserProfile>
  userScheduleItems: EntityStore<UserScheduleItem>
  storyArcs: EntityStore<StoryArcState>
  environmentSignals: EntityStore<EnvironmentSignal>
  externalSignalRuns: EntityStore<ExternalSignalRun>
  characterLoreCandidates: EntityStore<CharacterLoreCandidate>
  heroineLifeStates: EntityStore<HeroineLifeState>
  heroineLifeStateHistory: EntityStore<HeroineLifeState>
  touchReactionDecks: EntityStore<TouchReactionDeck>
  touchInputLogs: EntityStore<TouchInputLog>
  herDayEvents: EntityStore<HerDayEvent>
  proactiveCandidates: EntityStore<ProactiveCandidate>
  proactiveOutboxItems: EntityStore<ProactiveOutboxItem>
  proactiveSourceRuns: EntityStore<ProactiveSourceRun>
  proactiveDecisionLogs: EntityStore<ProactiveDecisionLog>
  actionDecisionLogs: EntityStore<ActionDecisionLog>
  proactiveSessions: EntityStore<ProactiveSession>
  feedPosts: EntityStore<FeedPost>
  replyPresentations: EntityStore<ReplyPresentation>
  promptLogs: EntityStore<PromptLog>
  stateExtractionRuns: EntityStore<StateExtractionRun>
  relationshipSignals: EntityStore<RelationshipSignal>
  storyArcDefinitions: EntityStore<StoryArcDefinition>
  storyArcRuntimeStates: EntityStore<StoryArcRuntimeState>
  agenticRunTraces: EntityStore<AgenticRunTrace>
  runSnapshots: EntityStore<RunSnapshot>
}
