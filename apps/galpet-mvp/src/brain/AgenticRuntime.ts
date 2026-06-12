import type { ProactiveEngineResult } from './ProactiveEngine'
import type { LocalBrain, ProactiveCandidatePoolPreparation } from './LocalBrain'
import type { ExternalSignalRefreshResult } from './ExternalSignalService'
import { ExternalSignalService } from './ExternalSignalService'
import type { ProactiveOutboxDeliveryAdapter, ProactiveOutboxDeliveryRun } from './ProactiveOutboxDelivery'
import { ProactiveOutboxDelivery } from './ProactiveOutboxDelivery'
import type { IsoDateTime, Message, ProactiveSession } from '../domain/types'
import type { StorageAdapter } from '../storage/StorageAdapter'

export class AgenticRuntime {
  readonly storage: StorageAdapter
  readonly brain: LocalBrain
  private readonly externalSignals: ExternalSignalService
  private readonly outboxDelivery: ProactiveOutboxDelivery

  constructor(options: {
    storage: StorageAdapter
    brain: LocalBrain
    externalSignals?: ExternalSignalService
    outboxDelivery?: ProactiveOutboxDelivery
  }) {
    this.storage = options.storage
    this.brain = options.brain
    this.externalSignals = options.externalSignals ?? new ExternalSignalService()
    this.outboxDelivery = options.outboxDelivery ?? new ProactiveOutboxDelivery({ storage: options.storage })
  }

  receiveUserMessage(input: { text: string; now: IsoDateTime }): Promise<Message> {
    return this.brain.receiveUserMessage(input)
  }

  openProactiveOutboxItem(input: { outboxItemId: string; now: IsoDateTime }): Promise<ProactiveSession> {
    return this.brain.openProactiveOutboxItem(input)
  }

  refreshExternalSignals(input: { now: IsoDateTime }): Promise<ExternalSignalRefreshResult> {
    return this.externalSignals.refreshAndStore({
      storage: this.storage,
      now: input.now,
    })
  }

  prepareProactiveCandidatePool(input: { now: IsoDateTime }): Promise<ProactiveCandidatePoolPreparation> {
    return this.brain.prepareProactiveCandidatePool(input)
  }

  runProactiveTick(input: { now: IsoDateTime }): Promise<ProactiveEngineResult> {
    return this.brain.tick(input)
  }

  deliverPendingOutbox(input: {
    now: IsoDateTime
    adapter: ProactiveOutboxDeliveryAdapter
  }): Promise<ProactiveOutboxDeliveryRun> {
    return this.outboxDelivery.deliverPending(input)
  }
}
