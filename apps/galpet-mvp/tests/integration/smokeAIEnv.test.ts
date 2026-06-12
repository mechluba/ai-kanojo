import { describe, expect, it } from 'vitest'

import { resolveSmokeAIEnv } from './smokeAIEnv'

describe('resolveSmokeAIEnv', () => {
  it('rejects an invalid explicit AI provider without inferring another gateway', () => {
    const result = resolveSmokeAIEnv({
      AI_PROVIDER: 'deepsek',
      ARK_API_KEY: 'ark-test-key',
      ARK_MODEL: 'doubao-test-model',
      DEEPSEEK_API_KEY: 'deepseek-test-key',
      AI_API_KEY: 'generic-test-key',
    })

    expect(result).toEqual({
      status: 'invalid',
      reason: 'AI provider must be deepseek, ark, or custom',
    })
    expect(JSON.stringify(result)).not.toContain('test-key')
  })

  it('rejects custom smoke config before a generic AI key can fall back to DeepSeek defaults', () => {
    const result = resolveSmokeAIEnv({
      AI_API_KEY: 'generic-test-key',
      AI_MODEL: 'custom-test-model',
    })

    expect(result).toEqual({
      status: 'invalid',
      reason: 'Custom AI smoke requires AI model and AI base URL',
    })
    expect(JSON.stringify(result)).not.toContain('test-key')
  })
})
