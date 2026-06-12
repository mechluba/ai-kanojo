import { describe, expect, it } from 'vitest'

import { Live2DControllerHub } from '../../src/live2d/Live2DControllerHub'
import { createPixiLive2DController } from '../../src/live2d/PixiLive2DController'
import { assertCanvasHasVisiblePixels } from '../../src/live2d/live2DSmokeEvidence'

const modelUrl = process.env.GALPET_LIVE2D_MODEL_URL ?? process.env.VITE_GALPET_LIVE2D_MODEL_URL
const cubismCoreUrl = process.env.GALPET_LIVE2D_CUBISM_CORE_URL ?? process.env.VITE_GALPET_LIVE2D_CUBISM_CORE_URL
const hasLive2DConfig = Boolean(modelUrl && cubismCoreUrl)

describe.skipIf(!hasLive2DConfig)('Live2D browser smoke test', () => {
  it('renders visible pixels and executes a message-bound presentation plan through the real Pixi Live2D renderer', async () => {
    const host = document.createElement('div')
    host.style.width = '420px'
    host.style.height = '520px'
    document.body.appendChild(host)

    const canvas = document.createElement('canvas')
    canvas.width = 420
    canvas.height = 520
    host.appendChild(canvas)

    if (!hasUsableWebGL()) {
      throw new Error('Live2D smoke requires a real browser WebGL runtime; jsdom/fallback renderers are not valid smoke evidence.')
    }

    const controller = await createPixiLive2DController({
      canvas,
      cubismCoreUrl: cubismCoreUrl ?? '',
      host,
      modelUrl: modelUrl ?? '',
      preserveDrawingBuffer: true,
    })
    const performedPlans: string[] = []
    const live2d = new Live2DControllerHub({
      onPerform(plan) {
        performedPlans.push(`${plan.messageId}:${plan.speakingMotion}:${plan.mouth}`)
      },
    })
    const detach = live2d.attach(controller)

    try {
      await live2d.perform({
        messageId: 'smoke_msg_live2d_1',
        expression: 'smile',
        speakingMotion: 'soft_talk',
        mouth: 'audio',
        durationMs: 240,
        visemes: [
          { t: 0, mouth: 0.1 },
          { t: 80, mouth: 1 },
          { t: 180, mouth: 0.2 },
        ],
      })
      await nextAnimationFrame()
      const pixelEvidence = await waitForVisibleCanvas(canvas)

      expect(canvas.width).toBeGreaterThan(0)
      expect(canvas.height).toBeGreaterThan(0)
      expect(pixelEvidence.visiblePixels).toBeGreaterThan(0)
      expect((globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore).toBeTruthy()
      expect(performedPlans).toEqual(['smoke_msg_live2d_1:soft_talk:audio'])
    } finally {
      detach()
      controller.destroy()
      host.remove()
    }
  }, 60_000)
})

function hasUsableWebGL(): boolean {
  const canvas = document.createElement('canvas')
  try {
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

async function nextAnimationFrame(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

async function waitForVisibleCanvas(canvas: HTMLCanvasElement) {
  let lastError: unknown
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await nextAnimationFrame()
    try {
      return assertCanvasHasVisiblePixels(canvas)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Live2D smoke did not render visible canvas pixels')
}
