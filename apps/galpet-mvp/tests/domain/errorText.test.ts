import { describe, expect, it } from 'vitest'

import { toSafeErrorMessage } from '../../src/domain/errorText'

describe('safe error text', () => {
  it('redacts secret-shaped values before they reach prompt logs or UI', () => {
    const fakeDeepSeekKey = `sk-${'a'.repeat(24)}`
    const fakeArkKey = `ark-${'a'.repeat(8)}-${'b'.repeat(4)}-${'c'.repeat(4)}-${'d'.repeat(4)}-${'e'.repeat(12)}`
    const fakeTtsToken = `3DCL${'b'.repeat(16)}`
    const fakeVoiceType = `S_m4Y${'c'.repeat(8)}`
    const fakeAppId = '1234567890'

    const text = toSafeErrorMessage(
      new Error(
        `failed with ${fakeDeepSeekKey}, ${fakeArkKey}, ${fakeTtsToken}, voice=${fakeVoiceType}, appid="${fakeAppId}"`,
      ),
    )

    expect(text).not.toContain(fakeDeepSeekKey)
    expect(text).not.toContain(fakeArkKey)
    expect(text).not.toContain(fakeTtsToken)
    expect(text).not.toContain(fakeVoiceType)
    expect(text).not.toContain(fakeAppId)
    expect(text).toContain('[redacted]')
  })
})
