import { describe, expect, it } from 'vitest'

import type { Live2DPerformancePlan } from '../../src/live2d/Live2DController'
import { createProductShellRuntime } from '../../src/product-shell/productRuntime'

describe('createProductShellRuntime', () => {
  it('does not expose a static Live2D renderer mode because ProductShell owns live renderer state', () => {
    const runtime = createProductShellRuntime({})

    expect('live2dRendererMode' in runtime).toBe(false)

    runtime.close()
  })

  it('exposes a Live2D hub that can attach a real renderer without losing fallback state updates', async () => {
    const fallbackPlans: Live2DPerformancePlan[] = []
    const realRendererPlans: Live2DPerformancePlan[] = []
    const runtime = createProductShellRuntime({}, {
      onLive2DPlan(plan) {
        fallbackPlans.push(plan)
      },
    })
    const plan = {
      expression: 'smile',
      enterMotion: 'smile_in',
      speakingMotion: 'soft_talk',
      exitMotion: 'idle',
      mouth: 'audio',
    } satisfies Live2DPerformancePlan

    const detach = runtime.live2d.attach({
      async perform(nextPlan) {
        realRendererPlans.push(nextPlan)
      },
    })
    await runtime.live2d.perform(plan)
    detach()
    runtime.close()

    expect(fallbackPlans).toEqual([plan])
    expect(realRendererPlans).toEqual([plan])
  })
})
