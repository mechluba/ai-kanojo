import { describe, expect, it, vi } from 'vitest'

import type { AIClient } from '../../src/ai/AIClient'
import { TracingAIClient } from '../../src/memory-lab/tracingAIClient'

describe('TracingAIClient', () => {
  it('exposes a pending AI call before the provider promise settles', async () => {
    let resolvePlan!: () => void
    const delegate: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async extractMemories() {
        return { memories: [] }
      },
      async planHerDay() {
        return new Promise((resolve) => {
          resolvePlan = () => resolve({ events: [] })
        })
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const client = new TracingAIClient(delegate)
    const request = { systemPrompt: 'plan json', messages: [] }

    const promise = client.planHerDay(request)

    expect(client.listCalls()).toMatchObject([
      {
        kind: 'day_planning',
        request,
        status: 'pending',
      },
    ])

    resolvePlan()
    await expect(promise).resolves.toEqual({ events: [] })
    expect(client.listCalls()).toMatchObject([
      {
        kind: 'day_planning',
        request,
        status: 'ok',
        response: { events: [] },
      },
    ])
  })

  it('records successful and failed AI calls with request payloads and elapsed duration', async () => {
    const originalPerformance = globalThis.performance
    const now = vi.fn()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(145)
      .mockReturnValueOnce(200)
      .mockReturnValueOnce(219)
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: { now },
    })

    const failingError = Object.assign(new Error('planner unavailable'), {
      code: 'network_error',
      requestId: 'req_day_plan_1',
      requestUrl: '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions',
      cause: new TypeError('Failed to fetch'),
    })
    const delegate: AIClient = {
      async generateReply(input) {
        expect(input.messages[0]?.content).toBe('hello')
        return {
          text: '我听到了。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
          relationshipDeltaSuggestion: {},
          memoryCandidateHints: [],
        }
      },
      async extractMemories() {
        return { memories: [] }
      },
      async planHerDay() {
        throw failingError
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }

    try {
      const client = new TracingAIClient(delegate)
      const replyRequest = { systemPrompt: 'reply json', messages: [{ role: 'user' as const, content: 'hello' }] }
      await client.generateReply(replyRequest)
      await expect(client.planHerDay({ systemPrompt: 'plan json', messages: [] })).rejects.toThrow(
        'planner unavailable',
      )

      expect(client.listCalls()).toMatchObject([
        {
          kind: 'reply',
          status: 'ok',
          durationMs: 45,
          request: replyRequest,
          response: { text: '我听到了。' },
        },
        {
          kind: 'day_planning',
          status: 'error',
          durationMs: 19,
          requestId: 'req_day_plan_1',
          requestUrl: '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions',
          errorCode: 'network_error',
          cause: 'TypeError: Failed to fetch',
          error: 'planner unavailable',
        },
      ])
      expect(client.listCalls()[0]?.startedAt).toEqual(expect.any(String))
      expect(client.listCalls()[0]?.finishedAt).toEqual(expect.any(String))
    } finally {
      Object.defineProperty(globalThis, 'performance', {
        configurable: true,
        value: originalPerformance,
      })
    }
  })
})
