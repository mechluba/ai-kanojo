import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('Live2D real smoke boundary', () => {
  it('requires the real renderer smoke to execute a message-bound presentation plan', () => {
    const smokeSource = readFileSync(join(process.cwd(), 'tests', 'integration', 'live2dSmoke.test.ts'), 'utf8')

    expect(smokeSource).toContain("messageId: 'smoke_msg_live2d_1'")
    expect(smokeSource).toContain('performedPlans')
    expect(smokeSource).toContain('new Live2DControllerHub({')
    expect(smokeSource).toContain('onPerform(plan)')
    expect(smokeSource).toContain("expect(performedPlans).toEqual(['smoke_msg_live2d_1:soft_talk:audio'])")
  })
})
