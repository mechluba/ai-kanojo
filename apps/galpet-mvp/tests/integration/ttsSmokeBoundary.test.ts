import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('Volcengine TTS real smoke boundary', () => {
  it('requires the presentation smoke flow to assert settled playback timing on the voice record', () => {
    const smokeSource = readFileSync(join(process.cwd(), 'tests', 'integration', 'ttsSmoke.test.ts'), 'utf8')

    expect(smokeSource).toContain("provider: 'volcengine-http'")
    expect(smokeSource).toContain('startedAt: expect.any(String)')
    expect(smokeSource).toContain('endedAt: expect.any(String)')
    expect(smokeSource).toContain('toBeGreaterThanOrEqual')
  })
})
