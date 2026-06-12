import { describe, expect, it } from 'vitest'

import { NullTTSAdapter } from '../../src/presentation/NullTTSAdapter'
import { VolcengineHttpTTSAdapter } from '../../src/presentation/VolcengineHttpTTSAdapter'

describe('TTS adapters', () => {
  it('skips synthesis without pretending audio exists when using NullTTSAdapter', async () => {
    const adapter = new NullTTSAdapter()

    await expect(adapter.synthesize({ messageId: 'msg_1', text: '你好', voiceStyle: 'soft' })).resolves.toMatchObject({
      provider: 'null',
      status: 'skipped',
    })
  })

  it('builds a Volcengine HTTP TTS request without exposing secrets through committed config', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(JSON.stringify({ code: 3000, data: { audio: 'AQID' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_1', text: '你好', voiceStyle: 'soft' })

    expect(result.status).toBe('ready')
    expect(result).toMatchObject({ requestId: 'req-1' })
    expect(result.audioBytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(requests[0].url).toBe('https://openspeech.bytedance.com/api/v1/tts')
    expect(requests[0].init.headers).toMatchObject({
      Authorization: 'Bearer; token',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      app: { appid: 'app-id', token: 'token', cluster: 'volcano_icl' },
      audio: { voice_type: 'voice-id', encoding: 'mp3' },
      request: { reqid: 'req-1', text: '你好', operation: 'query' },
    })
  })

  it('normalizes blank Volcengine endpoint and cluster to safe adapter defaults', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      cluster: '   ',
      endpoint: '   ',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} })
        return new Response(JSON.stringify({ code: 3000, data: { audio: 'AQID' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
      createRequestId: () => 'req-1',
    })

    await adapter.synthesize({ messageId: 'msg_blank_endpoint_1', text: '你好', voiceStyle: 'soft' })

    expect(requests[0].url).toBe('https://openspeech.bytedance.com/api/v1/tts')
    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      app: { cluster: 'volcano_icl' },
    })
  })

  it('accepts Volcengine success responses where data is a base64 audio string', async () => {
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      fetcher: async () =>
        new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'BAUG' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_1', text: '你好', voiceStyle: 'soft' })

    expect(result).toMatchObject({
      provider: 'volcengine-http',
      status: 'ready',
      mimeType: 'audio/mpeg',
    })
    expect(result.audioBytes).toEqual(new Uint8Array([4, 5, 6]))
  })

  it('accepts numeric string success codes and duration values from Volcengine-compatible gateways', async () => {
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      fetcher: async () =>
        new Response(JSON.stringify({ code: '3000', message: 'Success', data: { audio: 'BAUG', duration: '1260' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_numeric_string_1', text: '你好', voiceStyle: 'soft' })

    expect(result).toMatchObject({
      provider: 'volcengine-http',
      status: 'ready',
      durationMs: 1260,
    })
    expect(result.audioBytes).toEqual(new Uint8Array([4, 5, 6]))
  })

  it('returns a failed result when a Volcengine success response contains invalid base64 audio', async () => {
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      maxRetries: 0,
      fetcher: async () =>
        new Response(JSON.stringify({ code: 3000, message: 'Success', data: '@@@not-base64@@@' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      createRequestId: () => 'req-1',
    })

    await expect(adapter.synthesize({ messageId: 'msg_bad_audio_1', text: '你好', voiceStyle: 'soft' })).resolves.toMatchObject({
      provider: 'volcengine-http',
      status: 'failed',
      error: 'Volcengine TTS response audio was not valid base64',
    })
  })

  it('retries a transient Volcengine failure before returning synthesized audio', async () => {
    let attempts = 0
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      maxRetries: 1,
      retryDelayMs: 0,
      fetcher: async () => {
        attempts += 1
        if (attempts === 1) {
          return new Response(JSON.stringify({ error: 'temporary overload' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          })
        }

        return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'BwgJ' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_retry_1', text: '你好', voiceStyle: 'soft' })

    expect(attempts).toBe(2)
    expect(result).toMatchObject({ provider: 'volcengine-http', status: 'ready' })
    expect(result.audioBytes).toEqual(new Uint8Array([7, 8, 9]))
  })

  it('returns a failed Volcengine result when the TTS request is aborted by timeout', async () => {
    let receivedAbortSignal = false
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      timeoutMs: 10,
      maxRetries: 0,
      fetcher: async (_url, init) => {
        receivedAbortSignal = init?.signal instanceof AbortSignal
        throw new DOMException('Aborted', 'AbortError')
      },
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_timeout_1', text: '你好', voiceStyle: 'soft' })

    expect(receivedAbortSignal).toBe(true)
    expect(result).toMatchObject({
      provider: 'volcengine-http',
      status: 'failed',
      requestId: 'req-1',
      error: 'Volcengine TTS request timed out',
    })
  })

  it('includes sanitized provider error details in Volcengine HTTP failures', async () => {
    const fakeToken = ['3DCL', 'bbbbbbbbbbbbbbbb'].join('')
    const fakeVoiceType = ['S_m4Y', 'cccccccc'].join('')
    const fakeAppId = '1234567890'
    const adapter = new VolcengineHttpTTSAdapter({
      appId: fakeAppId,
      token: fakeToken,
      voiceType: fakeVoiceType,
      maxRetries: 0,
      fetcher: async () =>
        new Response(
          JSON.stringify({
            code: 4001,
            message: `invalid voice appid=${fakeAppId} token=${fakeToken} voice=${fakeVoiceType}`,
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_http_error_1', text: '你好', voiceStyle: 'soft' })

    expect(result).toMatchObject({
      provider: 'volcengine-http',
      status: 'failed',
      requestId: 'req-1',
      error: 'Volcengine TTS request failed with status 400: 4001 invalid voice appid=[redacted] token=[redacted] voice=[redacted]',
    })
  })

  it('redacts sensitive values from Volcengine provider failure messages', async () => {
    const fakeAppId = '1234567890'
    const fakeToken = `3DCL${'b'.repeat(16)}`
    const fakeVoiceType = `S_m4Y${'c'.repeat(8)}`
    const adapter = new VolcengineHttpTTSAdapter({
      appId: fakeAppId,
      token: fakeToken,
      voiceType: fakeVoiceType,
      fetcher: async () =>
        new Response(
          JSON.stringify({
            code: 3001,
            message: `provider echoed appid=${fakeAppId} token=${fakeToken} voice=${fakeVoiceType}`,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_secret_error_1', text: '你好', voiceStyle: 'soft' })

    expect(result.status).toBe('failed')
    expect(result.error).toContain('[redacted]')
    expect(result.error).not.toContain(fakeAppId)
    expect(result.error).not.toContain(fakeToken)
    expect(result.error).not.toContain(fakeVoiceType)
  })

  it('parses official Volcengine addition duration and frontend timestamps into visemes', async () => {
    const requests: Array<{ init: RequestInit }> = []
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      fetcher: async (_url, init) => {
        requests.push({ init: init ?? {} })
        return new Response(
          JSON.stringify({
            code: 3000,
            message: 'Success',
            data: 'AQID',
            addition: {
              duration: '1260',
              frontend: JSON.stringify({
                phonemes: [
                  { phone: 'sil', start_time: 0, end_time: 80 },
                  { phone: 'n', start_time: 80, end_time: 160 },
                  { phone: 'i3', start_time: 160, end_time: 300 },
                ],
              }),
            },
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        )
      },
      createRequestId: () => 'req-1',
    })

    const result = await adapter.synthesize({ messageId: 'msg_1', text: '你好', voiceStyle: 'soft' })

    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      request: {
        reqid: 'req-1',
        text: '你好',
        operation: 'query',
        with_timestamp: 1,
      },
    })
    expect(result).toMatchObject({
      provider: 'volcengine-http',
      status: 'ready',
      durationMs: 1260,
      visemes: [
        { t: 0, mouth: 0, phoneme: 'sil' },
        { t: 80, mouth: 0.78, phoneme: 'n' },
        { t: 160, mouth: 0.78, phoneme: 'i3' },
        { t: 300, mouth: 0, phoneme: 'i3' },
      ],
    })
  })

  it('requests official Volcengine frontend timestamps for lip sync', async () => {
    const requests: Array<{ init: RequestInit }> = []
    const adapter = new VolcengineHttpTTSAdapter({
      appId: 'app-id',
      token: 'token',
      voiceType: 'voice-id',
      fetcher: async (_url, init) => {
        requests.push({ init: init ?? {} })
        return new Response(JSON.stringify({ code: 3000, message: 'Success', data: 'AQID' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
      createRequestId: () => 'req-1',
    })

    await adapter.synthesize({ messageId: 'msg_lip_sync_request_1', text: '今天也要一起努力。', voiceStyle: 'soft' })

    expect(JSON.parse(String(requests[0].init.body))).toMatchObject({
      request: {
        with_frontend: '1',
        frontend_type: 'unitTson',
      },
    })
  })
})
