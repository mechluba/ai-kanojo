import type {
  RunSnapshot,
  RuntimeLogStatus,
  RuntimeLogStep,
  StateMutationLog,
  ToolCallLog,
} from '../domain/types'
import { createId } from '../domain/ids'
import type { StorageAdapter } from '../storage/StorageAdapter'

const secretKeyPattern = /api[-_]?key|authorization|token|secret|password/i
const suppressedFallbackText = '[suppressed fallback text after failed run]'

export function createRuntimeRunId(action: string): string {
  return `run_${action}_${createId('runtime').replace(/^runtime_/, '')}`
}

export function redactRuntimeLogValue<T>(value: T): T {
  return visit(value, (key, current) => {
    if (key && secretKeyPattern.test(key)) {
      return '[redacted]'
    }
    return current
  }) as T
}

export function summarizeRuntimeLogValue<T>(value: T): T {
  return visit(value, (_key, current) => {
    if (current instanceof Uint8Array) {
      return `[Uint8Array ${current.byteLength} bytes]`
    }
    if (current instanceof ArrayBuffer) {
      return `[ArrayBuffer ${current.byteLength} bytes]`
    }
    return current
  }) as T
}

export class RuntimeLogger {
  private readonly runs = new Map<string, RunSnapshot>()
  private readonly storage: StorageAdapter
  private readonly now: () => string

  constructor(input: { storage: StorageAdapter; now?: () => string }) {
    this.storage = input.storage
    this.now = input.now ?? (() => new Date().toISOString())
  }

  startRun(input: Pick<RunSnapshot, 'action' | 'source' | 'trigger'>): RunSnapshot {
    const run: RunSnapshot = {
      id: createRuntimeRunId(input.action),
      action: input.action,
      source: input.source,
      status: 'pending',
      startedAt: this.now(),
      trigger: input.trigger,
      steps: [],
      toolCalls: [],
      stateMutations: [],
      suppressedTexts: [],
    }
    this.runs.set(run.id, run)
    return run
  }

  startStep(
    runId: string,
    input: Pick<RuntimeLogStep, 'stage' | 'label' | 'inputIds'> & Partial<RuntimeLogStep>,
  ): RuntimeLogStep {
    const run = this.requireRun(runId)
    const step: RuntimeLogStep = {
      id: createId('runtime_step'),
      runId,
      stage: input.stage,
      label: input.label,
      status: 'pending',
      startedAt: this.now(),
      inputIds: input.inputIds,
      outputIds: input.outputIds ?? [],
      reason: input.reason,
      metadata: input.metadata ? sanitizeRuntimeValue(input.metadata) : undefined,
    }
    run.steps.push(step)
    return step
  }

  finishStep(
    runId: string,
    stepId: string,
    input: {
      status: RuntimeLogStatus
      outputIds?: string[]
      reason?: string
      error?: string
      metadata?: Record<string, unknown>
      durationMs?: number
    },
  ): void {
    const run = this.requireRun(runId)
    const step = run.steps.find((item) => item.id === stepId)
    if (!step) {
      throw new Error(`Runtime step not found: ${stepId}`)
    }
    step.status = input.status
    step.finishedAt = this.now()
    step.durationMs = input.durationMs ?? Math.max(0, Date.parse(step.finishedAt) - Date.parse(step.startedAt))
    step.outputIds = input.outputIds ?? step.outputIds
    step.reason = input.reason ?? step.reason
    step.error = input.error
    step.metadata = input.metadata ? sanitizeRuntimeValue(input.metadata) : step.metadata
  }

  addToolCall(
    runId: string,
    input: Omit<ToolCallLog, 'id' | 'runId' | 'startedAt'> & {
      kind: ToolCallLog['kind']
      toolName: string
      status: RuntimeLogStatus
      startedAt?: string
    },
  ): ToolCallLog {
    const run = this.requireRun(runId)
    const startedAt = input.startedAt ?? this.now()
    const finishedAt = input.finishedAt ?? this.now()
    const call: ToolCallLog = {
      id: createId('tool_call'),
      runId,
      kind: input.kind,
      toolName: input.toolName,
      provider: input.provider,
      requestId: input.requestId,
      status: input.status,
      startedAt,
      finishedAt,
      durationMs: input.durationMs ?? Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
      request: input.request === undefined ? undefined : sanitizeRuntimeValue(input.request),
      response: input.response === undefined ? undefined : sanitizeRuntimeValue(input.response),
      error: input.error,
      stepId: input.stepId,
    }
    run.toolCalls.push(call)
    return call
  }

  addStateMutation(runId: string, input: Omit<StateMutationLog, 'id' | 'runId' | 'createdAt'>): StateMutationLog {
    const run = this.requireRun(runId)
    const mutation: StateMutationLog = {
      id: createId('state_mutation'),
      runId,
      createdAt: this.now(),
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      before: input.before === undefined ? undefined : sanitizeRuntimeValue(input.before),
      after: input.after === undefined ? undefined : sanitizeRuntimeValue(input.after),
      reason: input.reason,
    }
    run.stateMutations.push(mutation)
    return mutation
  }

  suppressText(runId: string, input: {
    source: 'fallback_reply' | 'failed_tts' | 'failed_ai' | 'redaction'
    originalText: string
    reason: string
  }): void {
    const run = this.requireRun(runId)
    run.suppressedTexts.push({
      id: createId('suppressed_text'),
      runId,
      source: input.source,
      originalText: input.originalText,
      replacementText: suppressedFallbackText,
      reason: input.reason,
      createdAt: this.now(),
    })
  }

  async finishRun(runId: string, input: { status: RuntimeLogStatus; error?: string }): Promise<RunSnapshot> {
    const run = this.requireRun(runId)
    run.status = input.status
    run.error = input.error
    run.finishedAt = this.now()
    run.durationMs = Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt))
    await this.storage.runSnapshots.save(run)
    return run
  }

  async saveRun(runId: string): Promise<RunSnapshot> {
    const run = this.requireRun(runId)
    await this.storage.runSnapshots.save(run)
    return run
  }

  private requireRun(runId: string): RunSnapshot {
    const run = this.runs.get(runId)
    if (!run) {
      throw new Error(`Runtime run not found: ${runId}`)
    }
    return run
  }
}

function sanitizeRuntimeValue<T>(value: T): T {
  return redactRuntimeLogValue(summarizeRuntimeLogValue(value))
}

function visit(value: unknown, mapLeaf: (key: string | undefined, value: unknown) => unknown, key?: string): unknown {
  const mapped = mapLeaf(key, value)
  if (mapped !== value) {
    return mapped
  }
  if (Array.isArray(value)) {
    return value.map((item) => visit(item, mapLeaf))
  }
  if (value && typeof value === 'object' && !(value instanceof Uint8Array) && !(value instanceof ArrayBuffer)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([entryKey, entryValue]) => [
        entryKey,
        visit(entryValue, mapLeaf, entryKey),
      ]),
    )
  }
  return value
}
