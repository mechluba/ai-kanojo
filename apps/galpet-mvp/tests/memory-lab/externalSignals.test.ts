import { describe, expect, it } from 'vitest'

import {
  refreshMemoryLabExternalSignals,
  type MemoryLabExternalSignalConfig,
} from '../../src/memory-lab/externalSignals'

describe('Memory Lab external signals', () => {
  it('maps Open-Meteo and RSS responses to external_api environment signals with run provenance', async () => {
    const config: MemoryLabExternalSignalConfig = {
      weather: {
        enabled: true,
        latitude: 31.2304,
        longitude: 121.4737,
        timezone: 'Asia/Shanghai',
        label: 'Shanghai',
      },
      rss: {
        enabled: true,
        feeds: [{ id: 'tech_test', label: '科技新闻', url: 'https://example.test/rss.xml', tags: ['news', 'tech'] }],
      },
    }
    const fetcher: typeof fetch = async (url) => {
      const textUrl = String(url)
      if (textUrl.includes('api.open-meteo.com')) {
        return new Response(JSON.stringify({
          current: {
            time: '2026-06-11T10:00',
            temperature_2m: 24.2,
            precipitation: 1.4,
            rain: 1.4,
            weather_code: 61,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response([
        '<rss><channel><item>',
        '<title>AI 产品新闻</title>',
        '<description>今天有新的 AI 产品发布。</description>',
        '<pubDate>Thu, 11 Jun 2026 02:00:00 GMT</pubDate>',
        '</item></channel></rss>',
      ].join(''), { status: 200, headers: { 'Content-Type': 'application/xml' } })
    }

    const result = await refreshMemoryLabExternalSignals({
      now: '2026-06-11T02:30:00.000Z',
      config,
      fetcher,
    })

    expect(result.runs).toHaveLength(2)
    expect(result.runs).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: 'open_meteo_weather', status: 'ok' }),
      expect.objectContaining({ providerId: 'rss_tech_test', status: 'ok' }),
    ]))
    expect(result.signals).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'weather',
        origin: 'external_api',
        originDetail: 'Open-Meteo Shanghai',
        tags: expect.arrayContaining(['weather', 'rain']),
      }),
      expect.objectContaining({
        kind: 'news',
        title: 'AI 产品新闻',
        origin: 'external_api',
        originDetail: '科技新闻',
        tags: expect.arrayContaining(['news', 'tech']),
      }),
    ]))
    expect(result.signals.every((signal) => Boolean(signal.sourceRunId))).toBe(true)
  })

  it('records provider errors without fabricating environment signals', async () => {
    const result = await refreshMemoryLabExternalSignals({
      now: '2026-06-11T02:30:00.000Z',
      config: {
        weather: {
          enabled: true,
          latitude: 31.2304,
          longitude: 121.4737,
          timezone: 'Asia/Shanghai',
          label: 'Shanghai',
        },
        rss: { enabled: false, feeds: [] },
      },
      fetcher: async () => new Response('bad gateway', { status: 502 }),
    })

    expect(result.signals).toEqual([])
    expect(result.runs).toMatchObject([
      {
        providerId: 'open_meteo_weather',
        status: 'error',
        outputSignalIds: [],
      },
    ])
  })
})
