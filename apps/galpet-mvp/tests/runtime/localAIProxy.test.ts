import { describe, expect, it } from 'vitest'

import { makeLocalAIProxyBaseUrl, shouldUseLocalAIProxy } from '../../src/runtime/localAIProxy'

describe('local AI proxy helpers', () => {
  it('encodes an OpenAI-compatible base URL into a same-origin proxy base URL', () => {
    expect(makeLocalAIProxyBaseUrl('https://api.deepseek.com/')).toBe(
      '/__galpet_ai_proxy/https%3A%2F%2Fapi.deepseek.com',
    )
  })

  it('enables the proxy in Vite dev mode unless explicitly disabled', () => {
    expect(shouldUseLocalAIProxy({ DEV: true })).toBe(true)
    expect(shouldUseLocalAIProxy({ DEV: true, VITE_GALPET_AI_PROXY: 'false' })).toBe(false)
  })
})
