import { toSafeErrorMessage } from '../domain/errorText'
import { createId } from '../domain/ids'
import type { EnvironmentSignal, ExternalSignalRun, IsoDateTime } from '../domain/types'
import type { StorageAdapter } from '../storage/StorageAdapter'

export type ExternalSignalProviderInput = {
  now: IsoDateTime
  fetcher?: typeof fetch
}

export type ExternalSignalProvider = {
  id: string
  label: string
  refresh(input: ExternalSignalProviderInput): Promise<EnvironmentSignal[]>
}

export type ExternalSignalRefreshResult = {
  signals: EnvironmentSignal[]
  runs: ExternalSignalRun[]
}

export class ExternalSignalService {
  private readonly providers: ExternalSignalProvider[]
  private readonly fetcher?: typeof fetch

  constructor(options?: {
    providers?: ExternalSignalProvider[]
    fetcher?: typeof fetch
  }) {
    this.providers = options?.providers ?? []
    this.fetcher = options?.fetcher
  }

  async refresh(input: { now: IsoDateTime }): Promise<ExternalSignalRefreshResult> {
    const results = await Promise.all(this.providers.map((provider) => refreshProvider(provider, {
      now: input.now,
      fetcher: this.fetcher,
    })))
    return {
      signals: results.flatMap((result) => result.signals),
      runs: results.map((result) => result.run),
    }
  }

  async refreshAndStore(input: {
    storage: StorageAdapter
    now: IsoDateTime
  }): Promise<ExternalSignalRefreshResult> {
    const result = await this.refresh({ now: input.now })
    await Promise.all([
      ...result.runs.map((run) => input.storage.externalSignalRuns.save(run)),
      ...result.signals.map((signal) => input.storage.environmentSignals.save(signal)),
    ])
    return result
  }
}

async function refreshProvider(
  provider: ExternalSignalProvider,
  input: ExternalSignalProviderInput,
): Promise<{ signals: EnvironmentSignal[]; run: ExternalSignalRun }> {
  const startedAt = new Date().toISOString()
  const startMs = readClock()
  const runId = createId('external_run')
  try {
    const signals = (await provider.refresh(input)).map((signal) => ({
      ...signal,
      origin: 'external_api' as const,
      originDetail: provider.label,
      sourceRunId: runId,
      createdBy: provider.id,
    }))
    return {
      signals,
      run: {
        id: runId,
        providerId: provider.id,
        providerLabel: provider.label,
        status: 'ok',
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: elapsedMs(startMs),
        input: { now: input.now },
        outputSignalIds: signals.map((signal) => signal.id),
      },
    }
  } catch (error) {
    return {
      signals: [],
      run: {
        id: runId,
        providerId: provider.id,
        providerLabel: provider.label,
        status: 'error',
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: elapsedMs(startMs),
        input: { now: input.now },
        outputSignalIds: [],
        error: toSafeErrorMessage(error),
      },
    }
  }
}

function readClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function elapsedMs(startMs: number): number {
  return Math.max(0, Math.round(readClock() - startMs))
}
