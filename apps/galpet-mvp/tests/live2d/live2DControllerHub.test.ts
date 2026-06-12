import { describe, expect, it, vi } from 'vitest'

import { Live2DControllerHub } from '../../src/live2d/Live2DControllerHub'
import type { Live2DPerformancePlan } from '../../src/live2d/Live2DController'

describe('Live2DControllerHub', () => {
  it('keeps fallback state visible while broadcasting plans to attached real renderers', async () => {
    const onPerform = vi.fn()
    const hub = new Live2DControllerHub({ onPerform })
    const firstPlan = makePlan({ expression: 'smile', speakingMotion: 'soft_talk', mouth: 'audio' })
    const secondPlan = makePlan({ expression: 'shy', speakingMotion: 'shy_talk', mouth: 'fallback' })
    const received: Live2DPerformancePlan[] = []

    await hub.perform(firstPlan)
    const detach = hub.attach({
      async perform(plan) {
        received.push(plan)
      },
    })
    await Promise.resolve()
    await hub.perform(secondPlan)
    detach()
    await hub.perform(makePlan({ expression: 'neutral', speakingMotion: 'idle', mouth: 'fallback' }))

    expect(onPerform).toHaveBeenCalledTimes(3)
    expect(hub.getLastPlan()).toMatchObject({ expression: 'neutral', speakingMotion: 'idle' })
    expect(received).toEqual([firstPlan, secondPlan])
  })

  it('does not let one renderer failure block another renderer or fallback state', async () => {
    const onPerform = vi.fn()
    const hub = new Live2DControllerHub({ onPerform })
    const received: Live2DPerformancePlan[] = []
    const plan = makePlan({ expression: 'playful', speakingMotion: 'playful_talk', mouth: 'audio' })

    hub.attach({
      async perform() {
        throw new Error('renderer failed')
      },
    })
    hub.attach({
      async perform(nextPlan) {
        received.push(nextPlan)
      },
    })

    await expect(hub.perform(plan)).resolves.toBeUndefined()
    expect(onPerform).toHaveBeenCalledWith(plan)
    expect(received).toEqual([plan])
  })

  it('does not notify performed evidence when every attached renderer rejects the plan', async () => {
    const onPerform = vi.fn()
    const hub = new Live2DControllerHub({ onPerform })
    const plan = makePlan({ expression: 'smile', speakingMotion: 'soft_talk', mouth: 'audio' })

    hub.attach({
      async perform() {
        throw new Error('renderer failed')
      },
    })

    await expect(hub.perform(plan)).resolves.toBeUndefined()
    expect(onPerform).not.toHaveBeenCalled()
  })
})

function makePlan(input: Pick<Live2DPerformancePlan, 'expression' | 'speakingMotion' | 'mouth'>): Live2DPerformancePlan {
  return {
    expression: input.expression,
    enterMotion: `${input.expression}_in`,
    speakingMotion: input.speakingMotion,
    exitMotion: 'idle',
    mouth: input.mouth,
  }
}
