import { describe, expect, it } from 'vitest'

import { DeepSeekClient } from '../../src/ai/DeepSeekClient'

describe('DeepSeekClient', () => {
  it('requests JSON output from the chat completions API and validates the reply', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: '我刚刚看见一片很漂亮的云。',
                    emotion: 'smile',
                    voiceStyle: 'bright',
                    motionHint: 'happy_talk',
                    relationshipDeltaSuggestion: { affection: 1 },
                    memoryCandidateHints: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      },
    })

    const reply = await client.generateReply({
      systemPrompt: 'You are GalPet. Return JSON only.',
      messages: [{ role: 'user', content: '你今天怎么样？' }],
    })

    expect(reply.text).toContain('云')
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe('https://api.deepseek.com/chat/completions')
    expect(requests[0].init.headers).toMatchObject({
      Authorization: 'Bearer test-key',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      response_format: { type: 'json_object' },
      stream: false,
    })
  })

  it('throws when the model returns invalid JSON', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'not json' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toThrow('DeepSeek response was not valid JSON')
  })

  it('uses the configured provider label in request errors', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      fetcher: async () => new Response(JSON.stringify({ error: 'overloaded' }), { status: 503 }),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toThrow('Ark request failed with status 503')
  })

  it('includes sanitized provider error details in HTTP request errors', async () => {
    const echoedSecret = ['ark', 'aaaaaaaa', 'bbbb', 'cccc', 'dddd', 'eeeeeeeeeeee'].join('-')
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'InvalidParameter',
              message: `model is required; echoed ${echoedSecret}`,
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toThrow('Ark request failed with status 400: InvalidParameter model is required; echoed [redacted]')
  })

  it('includes provider request ids from OpenAI-compatible HTTP error headers', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      maxRetries: 0,
      fetcher: async () =>
        new Response(JSON.stringify({ error: { message: 'model not found' } }), {
          status: 400,
          headers: {
            'content-type': 'application/json',
            'x-request-id': 'request_123',
          },
        }),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toMatchObject({
      requestId: 'request_123',
      message: 'Ark request failed with status 400: model not found; request id request_123',
    })
  })

  it('includes Volcengine log ids from Ark-compatible HTTP error headers', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      maxRetries: 0,
      fetcher: async () =>
        new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'x-tt-logid': 'ttlogid_456',
          },
        }),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toMatchObject({
      requestId: 'ttlogid_456',
      message: 'Ark request failed with status 429: quota exceeded; request id ttlogid_456',
    })
  })

  it('uses the configured provider label in invalid model JSON errors', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'not json' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toThrow('Ark response was not valid JSON')
  })

  it('normalizes a trailing slash in OpenAI-compatible base URLs', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      baseUrl: 'https://ark-gateway.example.test/api/v3/',
      providerLabel: 'Ark',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: 'base url ok',
                    emotion: 'smile',
                    voiceStyle: 'soft',
                    motionHint: 'soft_talk',
                    relationshipDeltaSuggestion: {},
                    memoryCandidateHints: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      },
    })

    await client.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: 'hello' }],
    })

    expect(requests[0].url).toBe('https://ark-gateway.example.test/api/v3/chat/completions')
  })

  it('falls back to the default OpenAI-compatible base URL when configured with blank text', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      baseUrl: '   ',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: 'blank base url recovered',
                    emotion: 'smile',
                    voiceStyle: 'soft',
                    motionHint: 'soft_talk',
                    relationshipDeltaSuggestion: {},
                    memoryCandidateHints: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      },
    })

    await client.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: 'hello' }],
    })

    expect(requests[0].url).toBe('https://api.deepseek.com/chat/completions')
  })

  it('runs a structured memory extraction request', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    memories: [
                      {
                        kind: 'preference',
                        summary: '用户喜欢雨天散步',
                        confidence: 0.84,
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      },
    })

    const extraction = await client.extractMemories({
      systemPrompt: 'Extract durable user memories. Return JSON only.',
      messages: [{ role: 'user', content: '我喜欢雨天散步。' }],
    })

    expect(extraction.memories).toMatchObject([{ kind: 'preference', summary: '用户喜欢雨天散步' }])
    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Extract durable user memories. Return JSON only.' },
        { role: 'user', content: '我喜欢雨天散步。' },
      ],
    })
  })

  it('parses a JSON object even when the model wraps it in a fenced block', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: [
                    '```json',
                    JSON.stringify({
                      text: '我有点绕远路了，但这句是能用的。',
                      emotion: 'gentle',
                      voiceStyle: 'soft',
                      motionHint: 'soft_talk',
                      relationshipDeltaSuggestion: {},
                      memoryCandidateHints: [],
                    }),
                    '```',
                  ].join('\n'),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    })

    const reply = await client.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: '你还好吗？' }],
    })

    expect(reply).toMatchObject({
      text: '我有点绕远路了，但这句是能用的。',
      emotion: 'smile',
    })
  })

  it('parses OpenAI-compatible text content parts from Ark-style gateways', async () => {
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      providerLabel: 'Ark',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: [
                    {
                      type: 'text',
                      text: JSON.stringify({
                        text: '我把兼容网关拆成的小纸条重新拼起来了。',
                        emotion: 'smile',
                        voiceStyle: 'soft',
                        motionHint: 'soft_talk',
                        relationshipDeltaSuggestion: {},
                        memoryCandidateHints: [],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    })

    const reply = await client.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: '你能兼容 Ark 返回吗？' }],
    })

    expect(reply.text).toContain('兼容网关')
  })

  it('retries one transient server failure before validating the reply', async () => {
    let attempts = 0
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      maxRetries: 1,
      fetcher: async () => {
        attempts += 1
        if (attempts === 1) {
          return new Response(JSON.stringify({ error: 'temporary overload' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          })
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: '刚刚网络卡了一下，但我回来了。',
                    emotion: 'smile',
                    voiceStyle: 'soft',
                    motionHint: 'soft_talk',
                    relationshipDeltaSuggestion: {},
                    memoryCandidateHints: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      },
    })

    const reply = await client.generateReply({
      systemPrompt: 'Return JSON only.',
      messages: [{ role: 'user', content: '还在吗？' }],
    })

    expect(attempts).toBe(2)
    expect(reply.text).toContain('我回来了')
  })

  it('normalizes aborted requests as DeepSeek timeout errors', async () => {
    let receivedAbortSignal = false
    const client = new DeepSeekClient({
      apiKey: 'test-key',
      timeoutMs: 10,
      fetcher: async (_url, init) => {
        receivedAbortSignal = init?.signal instanceof AbortSignal
        throw new DOMException('Aborted', 'AbortError')
      },
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toMatchObject({
      provider: 'deepseek',
      code: 'timeout',
    })
    expect(receivedAbortSignal).toBe(true)
  })

  it('includes the request URL and raw transport cause in network failures without leaking the API key', async () => {
    const client = new DeepSeekClient({
      apiKey: 'secret-test-key',
      baseUrl: '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com',
      maxRetries: 0,
      fetcher: async () => {
        throw new TypeError('Failed to fetch')
      },
    })

    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.toMatchObject({
      code: 'network_error',
      requestUrl: '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions',
      message:
        'DeepSeek network request failed at /__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com/chat/completions: TypeError: Failed to fetch',
    })
    await expect(
      client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      }),
    ).rejects.not.toThrow('secret-test-key')
  })

  it('calls the default browser fetch with the global fetch receiver', async () => {
    const originalFetch = globalThis.fetch
    const fetchReceivers: unknown[] = []
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value(this: unknown) {
        fetchReceivers.push(this)
        return Promise.resolve(
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      text: 'fetch binding ok',
                      emotion: 'smile',
                      voiceStyle: 'soft',
                      motionHint: 'soft_talk',
                      relationshipDeltaSuggestion: {},
                      memoryCandidateHints: [],
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        )
      },
    })

    try {
      const client = new DeepSeekClient({
        apiKey: 'test-key',
        maxRetries: 0,
      })

      const reply = await client.generateReply({
        systemPrompt: 'Return JSON only.',
        messages: [{ role: 'user', content: 'hello' }],
      })

      expect(reply.text).toBe('fetch binding ok')
      expect(fetchReceivers).toEqual([globalThis])
    } finally {
      Object.defineProperty(globalThis, 'fetch', {
        configurable: true,
        writable: true,
        value: originalFetch,
      })
    }
  })
})
