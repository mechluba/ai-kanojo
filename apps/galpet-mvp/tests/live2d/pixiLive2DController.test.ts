import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createPixiLive2DController, loadCubismCoreScript } from '../../src/live2d/PixiLive2DController'
import type { Live2DPerformancePlan } from '../../src/live2d/Live2DController'

describe('createPixiLive2DController', () => {
  beforeEach(() => {
    delete (globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore
    document.querySelectorAll('script[data-galpet-cubism-core]').forEach((script) => script.remove())
  })

  it('loads a Cubism model into a Pixi stage and performs expression, motion, and mouth frames', async () => {
    const canvas = document.createElement('canvas')
    const app = createFakePixiApp()
    const model = createFakeLive2DModel({
      motions: { Idle: [], soft_talk: [] },
      expressions: [{ Name: 'smile' }],
    })
    const loadCubismCore = vi.fn(async () => undefined)
    const scheduler = createManualFrameScheduler()
    const controller = await createPixiLive2DController({
      canvas,
      modelUrl: '/live2d/haizi/haizi.model3.json',
      cubismCoreUrl: '/live2d/live2dcubismcore.min.js',
      dependencies: {
        createApplication: vi.fn(() => app),
        loadModel: vi.fn(async () => model),
        loadCubismCore: async (cubismCoreUrl) => {
          await loadCubismCore(cubismCoreUrl)
          ;(globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore = {}
        },
      },
      scheduler,
    })
    const plan = makePlan({
      expression: 'smile',
      speakingMotion: 'soft_talk',
      mouth: 'audio',
      durationMs: 240,
      visemes: [
        { t: 0, mouth: 0 },
        { t: 120, mouth: 0.8 },
        { t: 240, mouth: 0 },
      ],
    })

    await controller.perform(plan)
    scheduler.advanceTo(120)
    controller.destroy()

    expect(app.stage.addChild).toHaveBeenCalledWith(model)
    expect(loadCubismCore).toHaveBeenCalledWith('/live2d/live2dcubismcore.min.js')
    expect(model.anchor.set).toHaveBeenCalledWith(0.5, 0.5)
    expect(model.expression).toHaveBeenCalledWith('smile')
    expect(model.motion).toHaveBeenCalledWith('soft_talk')
    expect(model.internalModel.coreModel.setParameterValueById).toHaveBeenCalledWith('ParamMouthOpenY', 0.8, 1)
    expect(app.destroy).toHaveBeenCalledWith(true, { children: true, texture: true, baseTexture: true })
  })

  it('rejects a Cubism Core script that loads without installing the runtime', async () => {
    const loadModel = vi.fn(async () => createFakeLive2DModel({ motions: {}, expressions: [] }))

    await expect(createPixiLive2DController({
      canvas: document.createElement('canvas'),
      modelUrl: '/live2d/haizi/haizi.model3.json',
      cubismCoreUrl: '/live2d/broken-core.js',
      dependencies: {
        createApplication: vi.fn(() => createFakePixiApp()),
        loadModel,
        loadCubismCore: vi.fn(async () => undefined),
      },
      scheduler: createManualFrameScheduler(),
    })).rejects.toThrow('Cubism Core runtime was not installed')
    expect(loadModel).not.toHaveBeenCalled()
  })

  it('passes preserveDrawingBuffer through when smoke evidence needs readable canvas pixels', async () => {
    const createApplication = vi.fn(() => createFakePixiApp())

    await createPixiLive2DController({
      canvas: document.createElement('canvas'),
      modelUrl: '/live2d/haizi/haizi.model3.json',
      preserveDrawingBuffer: true,
      dependencies: {
        createApplication,
        loadModel: vi.fn(async () => createFakeLive2DModel({ motions: {}, expressions: [] })),
      },
      scheduler: createManualFrameScheduler(),
    })

    expect(createApplication).toHaveBeenCalledWith(expect.objectContaining({
      preserveDrawingBuffer: true,
    }))
  })

  it('does not wait forever when a previous Cubism Core script already loaded without installing the runtime', async () => {
    const script = document.createElement('script')
    script.dataset.galpetCubismCore = '/live2d/broken-core.js'
    script.dataset.galpetCubismCoreStatus = 'loaded'
    document.head.appendChild(script)

    const result = await Promise.race([
      loadCubismCoreScript('/live2d/broken-core.js').then(() => 'resolved'),
      wait(20).then(() => 'timeout'),
    ])

    expect(result).toBe('resolved')
  })

  it('rejects a reused Cubism Core script that loaded without installing the runtime before model loading', async () => {
    const script = document.createElement('script')
    script.dataset.galpetCubismCore = '/live2d/broken-core.js'
    script.dataset.galpetCubismCoreStatus = 'loaded'
    document.head.appendChild(script)
    const loadModel = vi.fn(async () => createFakeLive2DModel({ motions: {}, expressions: [] }))

    await expect(createPixiLive2DController({
      canvas: document.createElement('canvas'),
      modelUrl: '/live2d/haizi/haizi.model3.json',
      cubismCoreUrl: '/live2d/broken-core.js',
      dependencies: {
        createApplication: vi.fn(() => createFakePixiApp()),
        loadModel,
        loadCubismCore: loadCubismCoreScript,
      },
      scheduler: createManualFrameScheduler(),
    })).rejects.toThrow('Cubism Core runtime was not installed')
    expect(loadModel).not.toHaveBeenCalled()
  })

  it('does not wait forever when a previous Cubism Core script already failed', async () => {
    const script = document.createElement('script')
    script.dataset.galpetCubismCore = '/live2d/broken-core.js'
    script.dataset.galpetCubismCoreStatus = 'error'
    document.head.appendChild(script)

    await expect(loadCubismCoreScript('/live2d/broken-core.js')).rejects.toThrow('Cubism Core load failed')
  })

  it('times out a Cubism Core script that never fires load or error', async () => {
    const result = await Promise.race([
      loadCubismCoreScript('/live2d/hanging-core.js', { timeoutMs: 5 })
        .then(() => ({ message: 'resolved', status: 'loaded' }))
        .catch((error: unknown) => {
          const script = document.querySelector('script[data-galpet-cubism-core="/live2d/hanging-core.js"]')
          return {
            message: error instanceof Error ? error.message : String(error),
            status: script instanceof HTMLScriptElement ? script.dataset.galpetCubismCoreStatus : 'missing',
          }
        }),
      wait(30).then(() => ({ message: 'still-loading', status: 'loading' })),
    ])

    expect(result).toEqual({
      message: 'Cubism Core load timed out',
      status: 'error',
    })
  })

  it('maps local speaking motions to available model motion groups before falling back to idle', async () => {
    const model = createFakeLive2DModel({
      motions: { Idle: [], TapBody: [] },
      expressions: [],
    })
    const controller = await createPixiLive2DController({
      canvas: document.createElement('canvas'),
      modelUrl: '/live2d/haizi/haizi.model3.json',
      dependencies: {
        createApplication: vi.fn(() => createFakePixiApp()),
        loadModel: vi.fn(async () => model),
      },
      scheduler: createManualFrameScheduler(),
    })

    await controller.perform(makePlan({ expression: 'neutral', speakingMotion: 'playful_talk', mouth: 'fallback' }))

    expect(model.motion).toHaveBeenCalledWith('TapBody')
  })

  it('rejects the performance plan when a selected model motion fails', async () => {
    const model = createFakeLive2DModel({
      motions: { Idle: [], soft_talk: [] },
      expressions: [],
    })
    model.motion.mockRejectedValueOnce(new Error('motion missing bytes'))
    const controller = await createPixiLive2DController({
      canvas: document.createElement('canvas'),
      modelUrl: '/live2d/haizi/haizi.model3.json',
      dependencies: {
        createApplication: vi.fn(() => createFakePixiApp()),
        loadModel: vi.fn(async () => model),
      },
      scheduler: createManualFrameScheduler(),
    })

    await expect(controller.perform(makePlan({ expression: 'neutral', speakingMotion: 'soft_talk', mouth: 'fallback' })))
      .rejects.toThrow('Live2D motion failed: soft_talk')
    expect(model.internalModel.coreModel.setParameterValueById).not.toHaveBeenCalled()
  })
})

function createFakePixiApp() {
  return {
    stage: {
      addChild: vi.fn(),
    },
    renderer: {
      resize: vi.fn(),
    },
    destroy: vi.fn(),
  }
}

function createFakeLive2DModel(input: {
  motions: Record<string, unknown[]>
  expressions: Array<Record<string, string>>
}) {
  return {
    x: 0,
    y: 0,
    width: 500,
    height: 800,
    scale: {
      set: vi.fn(),
    },
    anchor: {
      set: vi.fn(),
    },
    motion: vi.fn(async () => true),
    expression: vi.fn(async () => true),
    internalModel: {
      motionManager: {
        definitions: input.motions,
        expressionManager: {
          definitions: input.expressions,
        },
      },
      coreModel: {
        setParameterValueById: vi.fn(),
      },
    },
  }
}

function createManualFrameScheduler() {
  let now = 0
  let nextId = 1
  const callbacks = new Map<number, FrameRequestCallback>()
  return {
    now: () => now,
    requestFrame(callback: FrameRequestCallback) {
      const id = nextId
      nextId += 1
      callbacks.set(id, callback)
      return id
    },
    cancelFrame(id: number) {
      callbacks.delete(id)
    },
    advanceTo(nextNow: number) {
      now = nextNow
      const pending = [...callbacks.entries()]
      callbacks.clear()
      pending.forEach(([, callback]) => callback(nextNow))
    },
  }
}

function makePlan(
  input: Pick<Live2DPerformancePlan, 'expression' | 'speakingMotion' | 'mouth'> &
    Partial<Pick<Live2DPerformancePlan, 'durationMs' | 'visemes'>>,
): Live2DPerformancePlan {
  return {
    expression: input.expression,
    enterMotion: `${input.expression}_in`,
    speakingMotion: input.speakingMotion,
    exitMotion: 'idle',
    mouth: input.mouth,
    durationMs: input.durationMs,
    visemes: input.visemes,
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
