import type { IsoDateTime } from '../domain/types'
import { AgenticTraceBuilder } from './AgenticTrace'
import type { AgenticRuntime } from './AgenticRuntime'
import type { ProactiveEngineResult } from './ProactiveEngine'
import type { ProactiveOutboxDeliveryAdapter, ProactiveOutboxDeliveryRun } from './ProactiveOutboxDelivery'

export type ProactiveSchedulerRunResult = {
  status: 'ok' | 'skipped' | 'error'
  reason: string
  proactiveResult?: ProactiveEngineResult
  delivery?: ProactiveOutboxDeliveryRun
  error?: string
}

export type ProactiveSchedulerTrigger = 'startup' | 'interval' | 'manual'

export type ProactiveSchedulerRun =
  | {
      status: 'ran'
      trigger: ProactiveSchedulerTrigger | string
      lastRunAt: IsoDateTime
      nextRunAt: IsoDateTime
      result: ProactiveEngineResult
    }
  | {
      status: 'skipped'
      trigger: ProactiveSchedulerTrigger | string
      reason: 'cooldown' | 'in_flight'
      lastRunAt?: IsoDateTime
      nextRunAt?: IsoDateTime
    }

export type ProactiveSchedulerSnapshot = {
  due: boolean
  inFlight: boolean
  lastRunAt?: IsoDateTime
  nextRunAt?: IsoDateTime
}

const defaultPollingIntervalMs = 15 * 60 * 1000

export class ProactiveScheduler {
  private readonly runtime?: AgenticRuntime
  private readonly delivery?: ProactiveOutboxDeliveryAdapter
  private readonly intervalMs: number
  private lastRunAt?: IsoDateTime
  private inFlight = false

  constructor(options: {
    runtime?: AgenticRuntime
    delivery?: ProactiveOutboxDeliveryAdapter
    intervalMs?: number
    lastRunAt?: IsoDateTime
  }) {
    this.runtime = options.runtime
    this.delivery = options.delivery
    this.intervalMs = options.intervalMs ?? defaultPollingIntervalMs
    this.lastRunAt = options.lastRunAt
  }

  hydrateLastRunAt(lastRunAt: IsoDateTime | undefined): void {
    this.lastRunAt = lastRunAt
  }

  reset(): void {
    this.lastRunAt = undefined
    this.inFlight = false
  }

  getSnapshot(now: IsoDateTime): ProactiveSchedulerSnapshot {
    const nextRunAt = this.lastRunAt ? addMs(this.lastRunAt, this.intervalMs) : undefined
    return {
      due: !nextRunAt || Date.parse(now) >= Date.parse(nextRunAt),
      inFlight: this.inFlight,
      lastRunAt: this.lastRunAt,
      nextRunAt,
    }
  }

  async runDue(input: {
    now: IsoDateTime
    trigger: string
    tick: (now: IsoDateTime) => Promise<ProactiveEngineResult>
  }): Promise<ProactiveSchedulerRun> {
    if (this.inFlight) {
      return {
        status: 'skipped',
        trigger: input.trigger,
        reason: 'in_flight',
        lastRunAt: this.lastRunAt,
        nextRunAt: this.lastRunAt ? addMs(this.lastRunAt, this.intervalMs) : undefined,
      }
    }

    const snapshot = this.getSnapshot(input.now)
    if (!snapshot.due) {
      return {
        status: 'skipped',
        trigger: input.trigger,
        reason: 'cooldown',
        lastRunAt: snapshot.lastRunAt,
        nextRunAt: snapshot.nextRunAt,
      }
    }

    this.inFlight = true
    try {
      const result = await input.tick(input.now)
      this.lastRunAt = input.now
      return {
        status: 'ran',
        trigger: input.trigger,
        lastRunAt: this.lastRunAt,
        nextRunAt: addMs(this.lastRunAt, this.intervalMs),
        result,
      }
    } finally {
      this.inFlight = false
    }
  }

  async run(input: { now: IsoDateTime }): Promise<ProactiveSchedulerRunResult> {
    if (!this.runtime || !this.delivery) {
      throw new Error('ProactiveScheduler.run requires runtime and delivery adapter')
    }
    const trace = new AgenticTraceBuilder('scheduler_tick', [], input.now)
    if (this.lastRunAt && Date.parse(input.now) - Date.parse(this.lastRunAt) < this.intervalMs) {
      trace.addStep({
        label: 'Scheduler interval gate',
        stage: 'input_gate',
        status: 'blocked',
        inputIds: [],
        outputIds: [],
        reason: 'polling_interval',
      })
      trace.setOutputs([])
      await this.runtime.storage.agenticRunTraces.save(trace.finish(input.now))
      return { status: 'skipped', reason: 'polling_interval' }
    }

    this.lastRunAt = input.now
    try {
      const storedExternalSignals = await this.runtime.storage.environmentSignals.list()
      trace.addStep({
        label: 'ExternalSignalService read stored signals',
        stage: 'tool_execution',
        status: 'ok',
        inputIds: [],
        outputIds: storedExternalSignals.map((signal) => signal.id),
        reason: `using ${storedExternalSignals.length} stored external signals; collection is a separate scheduled task`,
      })

      const preparedPool = await this.runtime.prepareProactiveCandidatePool({ now: input.now })
      trace.addStep({
        label: 'LocalBrain.prepareProactiveCandidatePool',
        stage: 'tool_execution',
        status: preparedPool.status === 'error'
          ? 'error'
          : preparedPool.status === 'skipped'
            ? 'skipped'
            : preparedPool.events.length > 0 ? 'ok' : 'blocked',
        inputIds: preparedPool.sourceRunIds,
        outputIds: preparedPool.events.map((event) => event.id),
        reason: preparedPool.reason ?? `prepared proactive event pool with ${preparedPool.events.length} events`,
      })
      if (preparedPool.status === 'error') {
        const failureReason: ProactiveEngineResult['reason'] = preparedPool.reason === 'ai_day_planning_failed'
          ? preparedPool.reason
          : 'ai_day_planning_failed'
        const proactiveResult: ProactiveEngineResult = {
          candidates: [],
          reason: failureReason,
        }
        trace.setOutputs([])
        await this.runtime.storage.agenticRunTraces.save(trace.finish(input.now))
        return {
          status: 'error',
          reason: proactiveResult.reason,
          proactiveResult,
        }
      }

      const proactiveResult = await this.runtime.runProactiveTick({ now: input.now })
      trace.addStep({
        label: 'LocalBrain.tick',
        stage: 'decision_center',
        status: proactiveResult.reason === 'candidate_ready' ? 'ok' : 'blocked',
        inputIds: [],
        outputIds: proactiveResult.candidates.map((candidate) => candidate.id),
        reason: proactiveResult.reason,
      })

      const delivery = await this.runtime.deliverPendingOutbox({
        now: input.now,
        adapter: this.delivery,
      })
      trace.addStep({
        label: 'ProactiveOutboxDelivery deliver',
        stage: 'outbox',
        status: delivery.failedItems.length > 0 ? 'error' : 'ok',
        inputIds: [],
        outputIds: [
          ...delivery.deliveredItems.map((item) => item.id),
          ...delivery.failedItems.map((item) => item.id),
          ...delivery.expiredItems.map((item) => item.id),
        ],
        reason: `delivered=${delivery.deliveredItems.length}, failed=${delivery.failedItems.length}, expired=${delivery.expiredItems.length}`,
      })

      trace.setOutputs([
        ...proactiveResult.candidates.map((candidate) => candidate.id),
        ...delivery.deliveredItems.map((item) => item.id),
        ...delivery.failedItems.map((item) => item.id),
        ...delivery.expiredItems.map((item) => item.id),
      ])
      await this.runtime.storage.agenticRunTraces.save(trace.finish(input.now))
      return {
        status: delivery.failedItems.length > 0 ? 'error' : 'ok',
        reason: proactiveResult.reason,
        proactiveResult,
        delivery,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'scheduler tick failed'
      trace.addStep({
        label: 'Scheduler error',
        stage: 'tool_execution',
        status: 'error',
        inputIds: [],
        outputIds: [],
        reason: 'scheduler_error',
        error: message,
      })
      trace.setOutputs([])
      await this.runtime.storage.agenticRunTraces.save(trace.finish(input.now))
      return { status: 'error', reason: 'scheduler_error', error: message }
    }
  }
}

function addMs(value: IsoDateTime, ms: number): IsoDateTime {
  return new Date(Date.parse(value) + ms).toISOString()
}
