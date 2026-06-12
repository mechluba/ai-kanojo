import type {
  AIClient,
  ExtractMemoriesInput,
  GenerateFeedBackflowInput,
  GenerateFeedPostInput,
  GenerateProactiveSessionInput,
  GenerateProactiveTeaserInput,
  GenerateReplyInput,
  PlanHerDayInput,
  PlanPassiveReplyInput,
} from '../ai/AIClient'
import type {
  AIReplyOutput,
  DayPlanningOutput,
  FeedPostOutput,
  MemoryExtractionOutput,
  PassiveReplyPlanOutput,
  ProactiveSessionOutput,
  ProactiveTeaserOutput,
} from '../ai/schemas'
import { toSafeErrorMessage } from '../domain/errorText'
import type { PromptLog } from '../domain/types'

export type TracedAIKind = PromptLog['kind']

export type TracedAICall = {
  id: string
  kind: TracedAIKind
  request: unknown
  response?: unknown
  error?: string
  errorCode?: string
  cause?: string
  requestId?: string
  requestUrl?: string
  status: 'pending' | 'ok' | 'error'
  startedAt: string
  finishedAt: string
  durationMs: number
}

export class TracingAIClient implements AIClient {
  private readonly delegate: AIClient
  private readonly calls: TracedAICall[] = []

  readonly extractMemories?: (input: ExtractMemoriesInput) => Promise<MemoryExtractionOutput>
  readonly planPassiveReply?: (input: PlanPassiveReplyInput) => Promise<PassiveReplyPlanOutput>

  constructor(delegate: AIClient) {
    this.delegate = delegate
    if (delegate.extractMemories) {
      this.extractMemories = (input) => this.trace('memory_extraction', input, () => delegate.extractMemories!(input))
    }
    if (delegate.planPassiveReply) {
      this.planPassiveReply = (input) => this.trace('passive_planner', input, () => delegate.planPassiveReply!(input))
    }
  }

  listCalls(): TracedAICall[] {
    return structuredClone(this.calls)
  }

  resetCalls(): void {
    this.calls.length = 0
  }

  async generateReply(input: GenerateReplyInput): Promise<AIReplyOutput> {
    return this.trace('reply', input, () => this.delegate.generateReply(input))
  }

  async planHerDay(input: PlanHerDayInput): Promise<DayPlanningOutput> {
    return this.trace('day_planning', input, () => this.delegate.planHerDay(input))
  }

  async generateProactiveTeaser(input: GenerateProactiveTeaserInput): Promise<ProactiveTeaserOutput> {
    return this.trace('proactive_teaser', input, () => this.delegate.generateProactiveTeaser(input))
  }

  async generateProactiveSession(input: GenerateProactiveSessionInput): Promise<ProactiveSessionOutput> {
    return this.trace('proactive_session', input, () => this.delegate.generateProactiveSession(input))
  }

  async generateFeedPost(input: GenerateFeedPostInput): Promise<FeedPostOutput> {
    return this.trace('feed_post', input, () => this.delegate.generateFeedPost(input))
  }

  async generateFeedBackflow(input: GenerateFeedBackflowInput): Promise<AIReplyOutput> {
    return this.trace('feed_backflow', input, () => this.delegate.generateFeedBackflow(input))
  }

  private async trace<Output>(kind: TracedAIKind, request: unknown, run: () => Promise<Output>): Promise<Output> {
    const start = readTraceClock()
    const startedAt = new Date().toISOString()
    const call: TracedAICall = {
      id: `ai_call_${this.calls.length + 1}`,
      kind,
      request,
      status: 'pending',
      startedAt,
      finishedAt: startedAt,
      durationMs: 0,
    }
    this.calls.push(call)
    try {
      const response = await run()
      call.response = response
      call.status = 'ok'
      call.finishedAt = new Date().toISOString()
      call.durationMs = getElapsedTraceMs(start)
      return response
    } catch (error) {
      call.error = error instanceof Error ? error.message : toSafeErrorMessage(error)
      call.errorCode = getErrorStringField(error, 'code')
      call.cause = getErrorCause(error)
      call.requestId = getErrorRequestId(error)
      call.requestUrl = getErrorStringField(error, 'requestUrl')
      call.status = 'error'
      call.finishedAt = new Date().toISOString()
      call.durationMs = getElapsedTraceMs(start)
      throw error
    }
  }
}

function getErrorRequestId(error: unknown): string | undefined {
  return getErrorStringField(error, 'requestId', 160)
}

function getErrorStringField(error: unknown, field: string, maxLength = 500): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined
  }
  const value = (error as Record<string, unknown>)[field]
  return typeof value === 'string' && value.trim() ? toSafeErrorMessage(value).trim().slice(0, maxLength) : undefined
}

function getErrorCause(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined
  }
  const cause = (error as { cause?: unknown }).cause
  if (!cause) {
    return undefined
  }
  return cause instanceof Error
    ? toSafeErrorMessage(`${cause.name}: ${cause.message}`)
    : toSafeErrorMessage(cause)
}

function readTraceClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function getElapsedTraceMs(start: number): number {
  return Math.max(0, Math.round(readTraceClock() - start))
}
