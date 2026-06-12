import { createId } from '../domain/ids'
import type { AgenticRunTrace, AgenticStepTrace } from '../domain/types'

export class AgenticTraceBuilder {
  private readonly startedAt: string
  private readonly startMs: number
  private readonly steps: AgenticStepTrace[] = []
  private readonly kind: AgenticRunTrace['kind']
  private readonly rootInputIds: string[]
  private status: AgenticRunTrace['status'] = 'ok'
  private error: string | undefined
  private outputIds: string[] = []

  constructor(
    kind: AgenticRunTrace['kind'],
    rootInputIds: string[],
    startedAt: string,
  ) {
    this.kind = kind
    this.rootInputIds = rootInputIds
    this.startedAt = startedAt
    this.startMs = Date.parse(startedAt)
  }

  addStep(input: Omit<AgenticStepTrace, 'id' | 'startedAt' | 'finishedAt' | 'durationMs'> & {
    startedAt?: string
    finishedAt?: string
    durationMs?: number
  }): void {
    this.steps.push({
      id: createId('agent_step'),
      startedAt: input.startedAt ?? this.startedAt,
      finishedAt: input.finishedAt ?? input.startedAt ?? this.startedAt,
      durationMs: input.durationMs ?? 0,
      ...input,
    })
    if (input.status === 'error') {
      this.status = 'error'
      this.error = input.error ?? this.error
    } else if ((input.status === 'blocked' || input.status === 'skipped') && this.status === 'ok') {
      this.status = 'blocked'
    }
  }

  setOutputs(outputIds: string[]): void {
    this.outputIds = outputIds
  }

  finish(finishedAt: string): AgenticRunTrace {
    return {
      id: createId('agent_run'),
      kind: this.kind,
      status: this.status,
      startedAt: this.startedAt,
      finishedAt,
      durationMs: Math.max(0, Math.round(Date.parse(finishedAt) - this.startMs)),
      rootInputIds: this.rootInputIds,
      outputIds: this.outputIds,
      steps: this.steps,
      ...(this.error ? { error: this.error } : {}),
      origin: 'runtime_chat',
      originDetail: 'Agentic runtime trace',
      createdBy: 'AgenticTraceBuilder',
    }
  }
}
