import { afterEach, describe, expect, it } from 'vitest'

import { createTTSChatDemoTTSAdapter } from '../../src/memory-lab/ttsChatDemoTTSAdapter'
import { memoryLabTTSApiPrefix, ttsChatDemoStyles } from '../../src/tts-chat-demo/shared'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('TTSChatDemoTTSAdapter', () => {
  it('binds the default browser fetch before calling the Memory Lab TTS endpoint', async () => {
    let fetchCalled = false
    let observedBody = ''
    globalThis.fetch = async function boundFetch(this: unknown, request, init) {
      fetchCalled = true
      expect(this).toBe(globalThis)
      observedBody = String(init?.body)
      expect(String(request)).toBe(`${memoryLabTTSApiPrefix}/reply`)
      return new Response(
        JSON.stringify({
          assistantText: '好的。',
          spokenText: '好的。',
          style: ttsChatDemoStyles.find((style) => style.id === 'soft') ?? ttsChatDemoStyles[0],
          voice: { id: 'voice-lab', label: 'Lab voice' },
          audio: { mimeType: 'audio/mpeg', base64: 'AQIDBA==', durationMs: 300 },
          timings: { aiMs: 0, ttsMs: 10, totalMs: 10 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    } as typeof fetch

    const adapter = await createTTSChatDemoTTSAdapter({
      memoryLabVoiceConfig: {
        minimaxApiKey: 'local-secret',
        voiceId: 'voice-lab',
        voiceLabel: 'Lab voice',
        baseUrl: 'https://api.minimaxi.com',
        model: 'speech-2.8-hd',
      },
      requireMemoryLabVoiceConfig: true,
    })

    const result = await adapter?.synthesize({ messageId: 'msg_1', text: '好的。', voiceStyle: 'soft' })

    expect(fetchCalled).toBe(true)
    expect(observedBody).toContain('"messages":[{"role":"assistant","content":"好的。"}]')
    expect(observedBody).toContain('"voiceId":"voice-lab"')
    expect(observedBody).toContain('"voiceConfig"')
    expect(result).toMatchObject({
      provider: 'minimax-demo',
      status: 'ready',
      requestId: 'voice-lab/soft',
      mimeType: 'audio/mpeg',
      durationMs: 300,
    })
  })
})
