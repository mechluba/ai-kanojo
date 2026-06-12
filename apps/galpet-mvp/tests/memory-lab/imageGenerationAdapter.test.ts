import { describe, expect, it, vi } from 'vitest'

import {
  MemoryLabImageGenerationAdapter,
  defaultMemoryLabImageConfig,
  memoryLabImageApiPrefix,
} from '../../src/memory-lab/imageGenerationAdapter'

describe('MemoryLabImageGenerationAdapter', () => {
  it('does not ship a built-in Ark image API key in default config', () => {
    expect(defaultMemoryLabImageConfig.apiKey).toBe('')
  })

  it('generates a character selfie through the same-origin image proxy without logging the API key', async () => {
    const fetcher = vi.fn(async (request, init) => {
      expect(String(request)).toBe(`${memoryLabImageApiPrefix}/generate`)
      expect(String(init?.body)).toContain('"apiKey":"local-ark-secret"')
      return new Response(
        JSON.stringify({
          provider: 'volcengine-ark',
          status: 'ready',
          requestId: 'req_image_1',
          imageUrl: 'https://example.test/nakojo-dessert-selfie.png',
          durationMs: 321,
          prompt: '古河渚在甜品店自拍',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })
    const adapter = new MemoryLabImageGenerationAdapter({
      fetcher,
      config: {
        ...defaultMemoryLabImageConfig,
        apiKey: 'local-ark-secret',
      },
    })

    const result = await adapter.generateSelfie({
      messageId: 'msg_1',
      scene: 'dessert_shop',
      prompt: '古河渚在甜品店自拍',
    })

    expect(result).toMatchObject({
      provider: 'volcengine-ark',
      status: 'ready',
      requestId: 'req_image_1',
      imageUrl: 'https://example.test/nakojo-dessert-selfie.png',
    })
    expect(JSON.stringify(result)).not.toContain('local-ark-secret')
  })
})
