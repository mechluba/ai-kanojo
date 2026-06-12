import { toSafeErrorMessage } from '../domain/errorText'
import { createId } from '../domain/ids'
import type { EnvironmentSignal, ExternalSignalRun, IsoDateTime } from '../domain/types'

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

export type MemoryLabExternalSignalConfig = {
  weather: {
    enabled: boolean
    latitude: number
    longitude: number
    timezone: string
    label: string
  }
  rss: {
    enabled: boolean
    feeds: Array<{ id: string; label: string; url: string; tags: string[] }>
  }
}

export const memoryLabExternalApiPrefix = '/__memory_lab_external'

export const defaultMemoryLabExternalSignalConfig: MemoryLabExternalSignalConfig = {
  weather: {
    enabled: true,
    latitude: 31.2304,
    longitude: 121.4737,
    timezone: 'Asia/Shanghai',
    label: 'Shanghai',
  },
  rss: {
    enabled: true,
    feeds: [
      { id: 'tech_oschina', label: '科技新闻', url: 'https://www.oschina.net/news/rss', tags: ['news', 'tech'] },
      { id: 'game_gcores', label: '游戏新闻', url: 'https://www.gcores.com/rss', tags: ['news', 'game'] },
      { id: 'bilibili_ranking', label: 'B站热门', url: 'https://rsshub.app/bilibili/ranking/0/3/1', tags: ['trend', 'bilibili'] },
    ],
  },
}

export async function refreshMemoryLabExternalSignals(input: {
  now: IsoDateTime
  config?: MemoryLabExternalSignalConfig
  fetcher?: typeof fetch
}): Promise<ExternalSignalRefreshResult> {
  const config = input.config ?? defaultMemoryLabExternalSignalConfig
  const providers: ExternalSignalProvider[] = [
    ...(config.weather.enabled ? [createOpenMeteoProvider(config.weather)] : []),
    ...(config.rss.enabled ? config.rss.feeds.map(createRssProvider) : []),
  ]
  const results = await Promise.all(providers.map((provider) => refreshExternalSignalProvider(provider, {
    now: input.now,
    fetcher: input.fetcher,
  })))

  return {
    signals: results.flatMap((result) => result.signals),
    runs: results.map((result) => result.run),
  }
}

async function refreshExternalSignalProvider(
  provider: ExternalSignalProvider,
  input: ExternalSignalProviderInput,
): Promise<{ signals: EnvironmentSignal[]; run: ExternalSignalRun }> {
  const startedAt = new Date().toISOString()
  const start = readClock()
  const runId = createId('external_run')
  try {
    const signals = (await provider.refresh(input))
      .map((signal) => ({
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
        durationMs: elapsedMs(start),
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
        durationMs: elapsedMs(start),
        input: { now: input.now },
        outputSignalIds: [],
        error: toSafeErrorMessage(error),
      },
    }
  }
}

function createOpenMeteoProvider(config: MemoryLabExternalSignalConfig['weather']): ExternalSignalProvider {
  return {
    id: 'open_meteo_weather',
    label: `Open-Meteo ${config.label}`,
    async refresh(input) {
      const fetcher = input.fetcher ?? globalThis.fetch.bind(globalThis)
      const url = new URL('https://api.open-meteo.com/v1/forecast')
      url.searchParams.set('latitude', String(config.latitude))
      url.searchParams.set('longitude', String(config.longitude))
      url.searchParams.set('timezone', config.timezone)
      url.searchParams.set('forecast_days', '2')
      url.searchParams.set('current', 'temperature_2m,precipitation,rain,weather_code')
      url.searchParams.set('hourly', 'precipitation_probability')
      const response = await fetchWithTimeout(fetcher, url.toString(), 8_000)
      if (!response.ok) {
        throw new Error(`Open-Meteo request failed with status ${response.status}`)
      }
      const body = await response.json() as OpenMeteoResponse
      const current = body.current
      if (!current) {
        throw new Error('Open-Meteo response missing current weather')
      }
      const precip = current.precipitation ?? current.rain ?? 0
      const weatherTitle = precip > 0 ? `${config.label} 当前有降水` : `${config.label} 当前天气`
      return [{
        id: `env_weather_${sanitizeId(config.label)}_${current.time?.slice(0, 13).replace(/\W/g, '') || 'current'}`,
        kind: 'weather',
        title: weatherTitle,
        summary: `温度 ${formatNumber(current.temperature_2m)}C，降水 ${formatNumber(precip)}mm，天气码 ${current.weather_code ?? 'unknown'}。`,
        startsAt: toIsoFromProviderTime(current.time, input.now),
        endsAt: new Date(Date.parse(input.now) + 2 * 60 * 60 * 1000).toISOString(),
        relevance: precip > 0 ? 0.88 : 0.52,
        tags: ['weather', precip > 0 ? 'rain' : 'daily', config.label],
      }]
    },
  }
}

function createRssProvider(feed: MemoryLabExternalSignalConfig['rss']['feeds'][number]): ExternalSignalProvider {
  return {
    id: `rss_${feed.id}`,
    label: feed.label,
    async refresh(input) {
      const fetcher = input.fetcher ?? globalThis.fetch.bind(globalThis)
      const url = `${memoryLabExternalApiPrefix}/rss?url=${encodeURIComponent(feed.url)}`
      const response = await fetchWithTimeout(fetcher, url, 8_000)
      if (!response.ok) {
        throw new Error(`RSS request failed with status ${response.status}`)
      }
      const xml = await response.text()
      return parseRssItems(xml, feed, input.now).slice(0, 3)
    },
  }
}

function parseRssItems(
  xml: string,
  feed: MemoryLabExternalSignalConfig['rss']['feeds'][number],
  now: string,
): EnvironmentSignal[] {
  const Parser = getDOMParserConstructor()
  const parser = new Parser()
  const document = parser.parseFromString(xml, 'application/xml')
  const items = Array.from(document.querySelectorAll('item, entry'))
  if (items.length === 0) {
    throw new Error(`RSS feed ${feed.label} had no items`)
  }
  return items.map((item, index) => {
    const title = readXmlText(item, 'title') || `${feed.label} ${index + 1}`
    const summary = readXmlText(item, 'description') || readXmlText(item, 'summary') || readXmlText(item, 'content') || title
    const published = readXmlText(item, 'pubDate') || readXmlText(item, 'published') || readXmlText(item, 'updated')
    const startsAt = Number.isNaN(Date.parse(published)) ? now : new Date(Date.parse(published)).toISOString()
    const kind = feed.tags.includes('trend') ? 'trend' : 'news'
    return {
      id: `env_${feed.id}_${sanitizeId(title).slice(0, 40)}`,
      kind,
      title: trimText(title, 80),
      summary: trimText(stripTags(summary), 220),
      startsAt,
      endsAt: new Date(Date.parse(now) + 24 * 60 * 60 * 1000).toISOString(),
      relevance: 0.66,
      tags: [...feed.tags, feed.label],
    }
  })
}

type OpenMeteoResponse = {
  current?: {
    time?: string
    temperature_2m?: number
    precipitation?: number
    rain?: number
    weather_code?: number
  }
}

type XmlTextNodeLike = {
  textContent?: string | null
}

type XmlElementLike = {
  querySelector(selector: string): XmlTextNodeLike | null
}

type XmlDocumentLike = {
  querySelectorAll(selector: string): ArrayLike<XmlElementLike> | Iterable<XmlElementLike>
}

type DOMParserConstructorLike = new () => {
  parseFromString(xml: string, mimeType: string): XmlDocumentLike
}

function getDOMParserConstructor(): DOMParserConstructorLike {
  const Parser = (globalThis as unknown as { DOMParser?: DOMParserConstructorLike }).DOMParser
  if (!Parser) {
    throw new Error('DOMParser is unavailable for RSS parsing')
  }
  return Parser
}

function readXmlText(element: XmlElementLike, selector: string): string {
  return element.querySelector(selector)?.textContent?.trim() ?? ''
}

function toIsoFromProviderTime(value: string | undefined, fallback: string): string {
  if (!value) {
    return fallback
  }
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? fallback : new Date(timestamp).toISOString()
}

function stripTags(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function trimText(text: string, maxLength: number): string {
  return text.trim().slice(0, maxLength)
}

function sanitizeId(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '_').replace(/^_+|_+$/g, '') || 'signal'
}

function formatNumber(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : 'unknown'
}

async function fetchWithTimeout(fetcher: typeof fetch, url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetcher(url, { signal: controller.signal })
  } catch (error) {
    if (isAbortError(error)) {
      throw new Error(`External signal request timed out after ${timeoutMs}ms`, { cause: error })
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function readClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function elapsedMs(start: number): number {
  return Math.max(0, Math.round(readClock() - start))
}
