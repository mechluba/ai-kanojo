import type { RelationshipState } from '../domain/types'
import type { EntityStore, RelationshipStore, StorageAdapter } from './StorageAdapter'

class InMemoryEntityStore<T extends { id: string }> implements EntityStore<T> {
  private readonly items = new Map<string, T>()
  private readonly sorter: ((left: T, right: T) => number) | undefined

  constructor(sorter?: (left: T, right: T) => number) {
    this.sorter = sorter
  }

  async save(item: T): Promise<void> {
    this.items.set(item.id, structuredClone(item))
  }

  async get(id: string): Promise<T | undefined> {
    const item = this.items.get(id)
    return item ? structuredClone(item) : undefined
  }

  async list(): Promise<T[]> {
    const items = Array.from(this.items.values())
    if (this.sorter) {
      items.sort(this.sorter)
    }
    return items.map((item) => structuredClone(item))
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id)
  }

  async clear(): Promise<void> {
    this.items.clear()
  }
}

class InMemoryRelationshipStore implements RelationshipStore {
  private state: RelationshipState | undefined

  async save(state: RelationshipState): Promise<void> {
    this.state = structuredClone(state)
  }

  async get(): Promise<RelationshipState | undefined> {
    return this.state ? structuredClone(this.state) : undefined
  }

  async clear(): Promise<void> {
    this.state = undefined
  }
}

export class InMemoryStorageAdapter implements StorageAdapter {
  readonly messages = new InMemoryEntityStore<StorageAdapter['messages'] extends EntityStore<infer T> ? T : never>()
  readonly memories = new InMemoryEntityStore<StorageAdapter['memories'] extends EntityStore<infer T> ? T : never>()
  readonly relationship = new InMemoryRelationshipStore()
  readonly userProfiles = new InMemoryEntityStore<StorageAdapter['userProfiles'] extends EntityStore<infer T> ? T : never>()
  readonly userScheduleItems = new InMemoryEntityStore<StorageAdapter['userScheduleItems'] extends EntityStore<infer T> ? T : never>()
  readonly storyArcs = new InMemoryEntityStore<StorageAdapter['storyArcs'] extends EntityStore<infer T> ? T : never>()
  readonly environmentSignals = new InMemoryEntityStore<StorageAdapter['environmentSignals'] extends EntityStore<infer T> ? T : never>()
  readonly externalSignalRuns = new InMemoryEntityStore<StorageAdapter['externalSignalRuns'] extends EntityStore<infer T> ? T : never>()
  readonly characterLoreCandidates = new InMemoryEntityStore<StorageAdapter['characterLoreCandidates'] extends EntityStore<infer T> ? T : never>()
  readonly heroineLifeStates = new InMemoryEntityStore<StorageAdapter['heroineLifeStates'] extends EntityStore<infer T> ? T : never>()
  readonly heroineLifeStateHistory = new InMemoryEntityStore<StorageAdapter['heroineLifeStateHistory'] extends EntityStore<infer T> ? T : never>()
  readonly touchReactionDecks = new InMemoryEntityStore<StorageAdapter['touchReactionDecks'] extends EntityStore<infer T> ? T : never>()
  readonly touchInputLogs = new InMemoryEntityStore<StorageAdapter['touchInputLogs'] extends EntityStore<infer T> ? T : never>()
  readonly herDayEvents = new InMemoryEntityStore<StorageAdapter['herDayEvents'] extends EntityStore<infer T> ? T : never>()
  readonly proactiveCandidates = new InMemoryEntityStore<StorageAdapter['proactiveCandidates'] extends EntityStore<infer T> ? T : never>()
  readonly proactiveOutboxItems = new InMemoryEntityStore<StorageAdapter['proactiveOutboxItems'] extends EntityStore<infer T> ? T : never>()
  readonly proactiveSourceRuns = new InMemoryEntityStore<StorageAdapter['proactiveSourceRuns'] extends EntityStore<infer T> ? T : never>()
  readonly proactiveDecisionLogs = new InMemoryEntityStore<StorageAdapter['proactiveDecisionLogs'] extends EntityStore<infer T> ? T : never>()
  readonly actionDecisionLogs = new InMemoryEntityStore<StorageAdapter['actionDecisionLogs'] extends EntityStore<infer T> ? T : never>()
  readonly proactiveSessions = new InMemoryEntityStore<StorageAdapter['proactiveSessions'] extends EntityStore<infer T> ? T : never>()
  readonly feedPosts = new InMemoryEntityStore<StorageAdapter['feedPosts'] extends EntityStore<infer T> ? T : never>()
  readonly replyPresentations = new InMemoryEntityStore<StorageAdapter['replyPresentations'] extends EntityStore<infer T> ? T : never>()
  readonly promptLogs = new InMemoryEntityStore<StorageAdapter['promptLogs'] extends EntityStore<infer T> ? T : never>()
  readonly stateExtractionRuns = new InMemoryEntityStore<StorageAdapter['stateExtractionRuns'] extends EntityStore<infer T> ? T : never>()
  readonly relationshipSignals = new InMemoryEntityStore<StorageAdapter['relationshipSignals'] extends EntityStore<infer T> ? T : never>()
  readonly storyArcDefinitions = new InMemoryEntityStore<StorageAdapter['storyArcDefinitions'] extends EntityStore<infer T> ? T : never>()
  readonly storyArcRuntimeStates = new InMemoryEntityStore<StorageAdapter['storyArcRuntimeStates'] extends EntityStore<infer T> ? T : never>()
  readonly agenticRunTraces = new InMemoryEntityStore<StorageAdapter['agenticRunTraces'] extends EntityStore<infer T> ? T : never>()
  readonly runSnapshots = new InMemoryEntityStore<StorageAdapter['runSnapshots'] extends EntityStore<infer T> ? T : never>(
    (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
  )
}
