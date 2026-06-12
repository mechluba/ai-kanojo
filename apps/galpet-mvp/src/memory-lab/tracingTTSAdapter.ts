import { toSafeErrorMessage } from '../domain/errorText'
import type { SynthesizeSpeechInput, TTSAdapter, TTSResult } from '../presentation/TTSAdapter'

export type TracedTTSCall = {
  id: string
  kind: 'tts'
  request: SynthesizeSpeechInput
  response?: TTSResult
  error?: string
  provider?: string
  requestId?: string
  status: 'ok' | 'error' | 'failed' | 'skipped'
  startedAt: string
  finishedAt: string
  durationMs: number
}

export class TracingTTSAdapter implements TTSAdapter {
  private readonly delegate: TTSAdapter
  private readonly calls: TracedTTSCall[] = []

  constructor(delegate: TTSAdapter) {
    this.delegate = delegate
  }

  listCalls(): TracedTTSCall[] {
    return structuredClone(this.calls)
  }

  async synthesize(input: SynthesizeSpeechInput): Promise<TTSResult> {
    const start = readTraceClock()
    const startedAt = new Date().toISOString()
    try {
      const response = await this.delegate.synthesize(input)
      this.calls.push({
        id: `tts_call_${this.calls.length + 1}`,
        kind: 'tts',
        request: input,
        response,
        provider: response.provider,
        requestId: response.requestId,
        status: response.status === 'ready' ? 'ok' : response.status,
        error: response.error,
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: getElapsedTraceMs(start),
      })
      return response
    } catch (error) {
      this.calls.push({
        id: `tts_call_${this.calls.length + 1}`,
        kind: 'tts',
        request: input,
        status: 'error',
        error: toSafeErrorMessage(error),
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: getElapsedTraceMs(start),
      })
      throw error
    }
  }
}

function readTraceClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function getElapsedTraceMs(start: number): number {
  return Math.max(0, Math.round(readTraceClock() - start))
}
