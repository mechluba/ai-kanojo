import Dexie, { type DexieOptions, type Table } from 'dexie'

import type {
  ActionDecisionLog,
  AgenticRunTrace,
  CharacterLoreCandidate,
  EnvironmentSignal,
  ExternalSignalRun,
  FeedPost,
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
import type { EntityStore, RelationshipStore, StorageAdapter } from './StorageAdapter'

type DexieStorageAdapterOptions = {
  databaseName?: string
  indexedDB?: DexieOptions['indexedDB']
  IDBKeyRange?: DexieOptions['IDBKeyRange']
}

type RelationshipRecord = {
  key: 'current'
  state: RelationshipState
}

class GalPetDatabase extends Dexie {
  messages!: Table<Message, string>
  memories!: Table<Memory, string>
  relationship!: Table<RelationshipRecord, string>
  userProfiles!: Table<UserProfile, string>
  userScheduleItems!: Table<UserScheduleItem, string>
  storyArcs!: Table<StoryArcState, string>
  environmentSignals!: Table<EnvironmentSignal, string>
  externalSignalRuns!: Table<ExternalSignalRun, string>
  characterLoreCandidates!: Table<CharacterLoreCandidate, string>
  heroineLifeStates!: Table<HeroineLifeState, string>
  heroineLifeStateHistory!: Table<HeroineLifeState, string>
  touchReactionDecks!: Table<TouchReactionDeck, string>
  touchInputLogs!: Table<TouchInputLog, string>
  herDayEvents!: Table<HerDayEvent, string>
  proactiveCandidates!: Table<ProactiveCandidate, string>
  proactiveOutboxItems!: Table<ProactiveOutboxItem, string>
  proactiveSourceRuns!: Table<ProactiveSourceRun, string>
  proactiveDecisionLogs!: Table<ProactiveDecisionLog, string>
  actionDecisionLogs!: Table<ActionDecisionLog, string>
  proactiveSessions!: Table<ProactiveSession, string>
  feedPosts!: Table<FeedPost, string>
  replyPresentations!: Table<ReplyPresentation, string>
  promptLogs!: Table<PromptLog, string>
  stateExtractionRuns!: Table<StateExtractionRun, string>
  relationshipSignals!: Table<RelationshipSignal, string>
  storyArcDefinitions!: Table<StoryArcDefinition, string>
  storyArcRuntimeStates!: Table<StoryArcRuntimeState, string>
  agenticRunTraces!: Table<AgenticRunTrace, string>
  runSnapshots!: Table<RunSnapshot, string>

  constructor(databaseName: string, dependencies: Pick<DexieOptions, 'indexedDB' | 'IDBKeyRange'> = {}) {
    super(databaseName, {
      indexedDB: dependencies.indexedDB,
      IDBKeyRange: dependencies.IDBKeyRange,
    })
    this.version(1).stores({
      messages: 'id, createdAt, role, source, relatedEventId',
      memories: 'id, kind, createdAt, lastUsedAt',
      relationship: 'key',
      herDayEvents: 'id, status, [timeWindow.start+timeWindow.end]',
      proactiveCandidates: 'id, eventId, status, createdAt',
      proactiveSessions: 'id, candidateId, eventId, createdAt',
      feedPosts: 'id, eventId, liked, createdAt',
      replyPresentations: 'id, messageId',
      promptLogs: 'id, kind, status, startedAt',
    })
    this.version(2).stores({
      proactiveDecisionLogs: 'id, reason, createdAt, bestCandidateId',
    })
    this.version(3).stores({
      userProfiles: 'id, updatedAt',
      userScheduleItems: 'id, kind, status, [timeWindow.start+timeWindow.end]',
      storyArcs: 'id, status, requiredStage, updatedAt',
      environmentSignals: 'id, kind, startsAt, relevance',
    })
    this.version(4).stores({
      characterLoreCandidates: 'id, status, createdAt, updatedAt',
    })
    this.version(5).stores({
      actionDecisionLogs: 'id, phase, action, toolName, createdAt',
    })
    this.version(6).stores({
      externalSignalRuns: 'id, providerId, status, startedAt',
      proactiveSourceRuns: 'id, sourceId, status, startedAt',
    })
    this.version(7).stores({
      proactiveOutboxItems: 'id, candidateId, eventId, deliveryStatus, scheduledFor, expiresAt',
      stateExtractionRuns: 'id, status, createdAt',
      relationshipSignals: 'id, kind, createdAt',
      storyArcDefinitions: 'id, requiredStage',
      storyArcRuntimeStates: 'id, storyArcId, status, updatedAt',
      agenticRunTraces: 'id, kind, status, startedAt',
    })
    this.version(8).stores({
      heroineLifeStates: 'id, activeEventId, updatedAt, enteredAt',
    })
    this.version(9).stores({
      heroineLifeStateHistory: 'id, activeEventId, updatedAt, enteredAt, transitionReason',
    })
    this.version(10).stores({
      touchReactionDecks: 'id, basedOnLifeStateId, basedOnRelationshipStage, validFrom, validUntil, scene',
      touchInputLogs: 'id, deckId, hotspotId, gesture, outcome, createdAt',
    })
    this.version(11).stores({
      runSnapshots: 'id, action, source, status, startedAt',
    })
  }
}

class DexieEntityStore<T extends { id: string }> implements EntityStore<T> {
  private readonly table: Table<T, string>
  private readonly sorter?: (left: T, right: T) => number

  constructor(table: Table<T, string>, sorter?: (left: T, right: T) => number) {
    this.table = table
    this.sorter = sorter
  }

  async save(item: T): Promise<void> {
    await this.table.put(structuredClone(item))
  }

  async get(id: string): Promise<T | undefined> {
    const item = await this.table.get(id)
    return item ? structuredClone(item) : undefined
  }

  async list(): Promise<T[]> {
    const items = await this.table.toArray()
    if (this.sorter) {
      items.sort(this.sorter)
    }
    return items.map((item) => structuredClone(item))
  }

  async delete(id: string): Promise<void> {
    await this.table.delete(id)
  }

  async clear(): Promise<void> {
    await this.table.clear()
  }
}

class DexieRelationshipStore implements RelationshipStore {
  private readonly table: Table<RelationshipRecord, string>

  constructor(table: Table<RelationshipRecord, string>) {
    this.table = table
  }

  async save(state: RelationshipState): Promise<void> {
    await this.table.put({ key: 'current', state: structuredClone(state) })
  }

  async get(): Promise<RelationshipState | undefined> {
    const record = await this.table.get('current')
    return record ? structuredClone(record.state) : undefined
  }

  async clear(): Promise<void> {
    await this.table.clear()
  }
}

export class DexieStorageAdapter implements StorageAdapter {
  private readonly database: GalPetDatabase

  readonly messages: EntityStore<Message>
  readonly memories: EntityStore<Memory>
  readonly relationship: RelationshipStore
  readonly userProfiles: EntityStore<UserProfile>
  readonly userScheduleItems: EntityStore<UserScheduleItem>
  readonly storyArcs: EntityStore<StoryArcState>
  readonly environmentSignals: EntityStore<EnvironmentSignal>
  readonly externalSignalRuns: EntityStore<ExternalSignalRun>
  readonly characterLoreCandidates: EntityStore<CharacterLoreCandidate>
  readonly heroineLifeStates: EntityStore<HeroineLifeState>
  readonly heroineLifeStateHistory: EntityStore<HeroineLifeState>
  readonly touchReactionDecks: EntityStore<TouchReactionDeck>
  readonly touchInputLogs: EntityStore<TouchInputLog>
  readonly herDayEvents: EntityStore<HerDayEvent>
  readonly proactiveCandidates: EntityStore<ProactiveCandidate>
  readonly proactiveOutboxItems: EntityStore<ProactiveOutboxItem>
  readonly proactiveSourceRuns: EntityStore<ProactiveSourceRun>
  readonly proactiveDecisionLogs: EntityStore<ProactiveDecisionLog>
  readonly actionDecisionLogs: EntityStore<ActionDecisionLog>
  readonly proactiveSessions: EntityStore<ProactiveSession>
  readonly feedPosts: EntityStore<FeedPost>
  readonly replyPresentations: EntityStore<ReplyPresentation>
  readonly promptLogs: EntityStore<PromptLog>
  readonly stateExtractionRuns: EntityStore<StateExtractionRun>
  readonly relationshipSignals: EntityStore<RelationshipSignal>
  readonly storyArcDefinitions: EntityStore<StoryArcDefinition>
  readonly storyArcRuntimeStates: EntityStore<StoryArcRuntimeState>
  readonly agenticRunTraces: EntityStore<AgenticRunTrace>
  readonly runSnapshots: EntityStore<RunSnapshot>

  constructor(options: DexieStorageAdapterOptions = {}) {
    this.database = new GalPetDatabase(options.databaseName ?? 'galpet-mvp', {
      indexedDB: options.indexedDB ?? globalThis.indexedDB,
      IDBKeyRange: options.IDBKeyRange ?? globalThis.IDBKeyRange,
    })
    this.messages = new DexieEntityStore(this.database.messages)
    this.memories = new DexieEntityStore(this.database.memories)
    this.relationship = new DexieRelationshipStore(this.database.relationship)
    this.userProfiles = new DexieEntityStore(this.database.userProfiles)
    this.userScheduleItems = new DexieEntityStore(this.database.userScheduleItems)
    this.storyArcs = new DexieEntityStore(this.database.storyArcs)
    this.environmentSignals = new DexieEntityStore(this.database.environmentSignals)
    this.externalSignalRuns = new DexieEntityStore(this.database.externalSignalRuns)
    this.characterLoreCandidates = new DexieEntityStore(this.database.characterLoreCandidates)
    this.heroineLifeStates = new DexieEntityStore(this.database.heroineLifeStates)
    this.heroineLifeStateHistory = new DexieEntityStore(this.database.heroineLifeStateHistory)
    this.touchReactionDecks = new DexieEntityStore(this.database.touchReactionDecks)
    this.touchInputLogs = new DexieEntityStore(this.database.touchInputLogs)
    this.herDayEvents = new DexieEntityStore(this.database.herDayEvents)
    this.proactiveCandidates = new DexieEntityStore(this.database.proactiveCandidates)
    this.proactiveOutboxItems = new DexieEntityStore(this.database.proactiveOutboxItems)
    this.proactiveSourceRuns = new DexieEntityStore(this.database.proactiveSourceRuns)
    this.proactiveDecisionLogs = new DexieEntityStore(this.database.proactiveDecisionLogs)
    this.actionDecisionLogs = new DexieEntityStore(this.database.actionDecisionLogs)
    this.proactiveSessions = new DexieEntityStore(this.database.proactiveSessions)
    this.feedPosts = new DexieEntityStore(this.database.feedPosts)
    this.replyPresentations = new DexieEntityStore(this.database.replyPresentations)
    this.promptLogs = new DexieEntityStore(this.database.promptLogs)
    this.stateExtractionRuns = new DexieEntityStore(this.database.stateExtractionRuns)
    this.relationshipSignals = new DexieEntityStore(this.database.relationshipSignals)
    this.storyArcDefinitions = new DexieEntityStore(this.database.storyArcDefinitions)
    this.storyArcRuntimeStates = new DexieEntityStore(this.database.storyArcRuntimeStates)
    this.agenticRunTraces = new DexieEntityStore(this.database.agenticRunTraces)
    this.runSnapshots = new DexieEntityStore(
      this.database.runSnapshots,
      (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
    )
  }

  close(): void {
    this.database.close()
  }

  async deleteDatabase(): Promise<void> {
    this.close()
    await this.database.delete()
  }
}
