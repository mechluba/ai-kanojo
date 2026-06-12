import type { VisemeFrame } from '../domain/types'
import type { Live2DController, Live2DPerformancePlan } from './Live2DController'

export type PixiLive2DRendererDependencies = {
  createApplication(input: { canvas: HTMLCanvasElement; resizeTo?: HTMLElement; preserveDrawingBuffer?: boolean }): PixiApplicationLike
  loadCubismCore?: (cubismCoreUrl: string) => Promise<void>
  loadModel(modelUrl: string): Promise<PixiLive2DModelLike>
}

export type AnimationFrameScheduler = {
  now(): number
  requestFrame(callback: FrameRequestCallback): number
  cancelFrame(id: number): void
}

type PixiApplicationLike = {
  stage: {
    addChild(model: PixiLive2DModelLike): unknown
  }
  renderer?: {
    resize(width: number, height: number): void
  }
  destroy(removeView?: boolean, options?: { children?: boolean; texture?: boolean; baseTexture?: boolean }): void
}

type PixiLive2DModelLike = {
  x: number
  y: number
  width: number
  height: number
  scale?: {
    set(x: number, y?: number): unknown
  }
  anchor?: {
    set(x: number, y?: number): unknown
  }
  motion(group: string): Promise<boolean>
  expression(id?: number | string): Promise<boolean>
  internalModel?: {
    motionManager?: {
      definitions?: Record<string, unknown>
      expressionManager?: {
        definitions?: unknown[]
      }
    }
    coreModel?: {
      setParameterValueById?(parameterId: string, value: number, weight?: number): void
    }
  }
}

type PixiLive2DControllerOptions = {
  canvas: HTMLCanvasElement
  modelUrl: string
  cubismCoreUrl?: string
  host?: HTMLElement
  preserveDrawingBuffer?: boolean
  dependencies?: PixiLive2DRendererDependencies
  scheduler?: AnimationFrameScheduler
}

type PixiModuleLike = {
  Application: new (options: Record<string, unknown>) => PixiApplicationLike
}

type Live2DModelFactoryLike = {
  from(modelUrl: string): Promise<PixiLive2DModelLike>
}

export async function createPixiLive2DController(options: PixiLive2DControllerOptions): Promise<PixiLive2DController> {
  const dependencies = options.dependencies ?? (await loadDefaultDependencies())
  if (options.cubismCoreUrl) {
    await ensureCubismCoreLoaded(options.cubismCoreUrl, dependencies.loadCubismCore)
  }
  const app = dependencies.createApplication({
    canvas: options.canvas,
    resizeTo: options.host,
    preserveDrawingBuffer: options.preserveDrawingBuffer,
  })
  const model = await dependencies.loadModel(options.modelUrl)
  model.anchor?.set(0.5, 0.5)
  app.stage.addChild(model)
  layoutModel(app, model, options.canvas, options.host)
  return new PixiLive2DController(app, model, options.scheduler ?? createBrowserFrameScheduler())
}

export class PixiLive2DController implements Live2DController {
  private readonly app: PixiApplicationLike
  private readonly model: PixiLive2DModelLike
  private readonly scheduler: AnimationFrameScheduler
  private mouthAnimationFrameId: number | undefined

  constructor(
    app: PixiApplicationLike,
    model: PixiLive2DModelLike,
    scheduler: AnimationFrameScheduler,
  ) {
    this.app = app
    this.model = model
    this.scheduler = scheduler
  }

  async perform(plan: Live2DPerformancePlan): Promise<void> {
    await this.applyExpression(plan)
    await this.applyMotion(plan)
    this.applyMouth(plan)
  }

  destroy(): void {
    this.cancelMouthAnimation()
    this.app.destroy(true, { children: true, texture: true, baseTexture: true })
  }

  private async applyExpression(plan: Live2DPerformancePlan): Promise<void> {
    const expressionId = selectExpressionId(this.model, plan.expression)
    if (!expressionId) {
      return
    }

    try {
      await this.model.expression(expressionId)
    } catch {
      return
    }
  }

  private async applyMotion(plan: Live2DPerformancePlan): Promise<void> {
    const motionGroup = selectMotionGroup(this.model, plan)
    if (!motionGroup) {
      return
    }

    try {
      const performed = await this.model.motion(motionGroup)
      if (!performed) {
        throw new Error('motion returned false')
      }
    } catch (error) {
      throw new Error(`Live2D motion failed: ${motionGroup}`, { cause: error })
    }
  }

  private applyMouth(plan: Live2DPerformancePlan): void {
    this.cancelMouthAnimation()
    if (plan.mouth !== 'audio' || !plan.visemes?.length) {
      setMouthOpenY(this.model, 0)
      return
    }

    const frames = plan.visemes
    const durationMs = plan.durationMs ?? frames.at(-1)?.t ?? 0
    const startedAt = this.scheduler.now()
    const tick = () => {
      const elapsedMs = this.scheduler.now() - startedAt
      setMouthOpenY(this.model, sampleVisemeMouth(frames, elapsedMs))
      if (elapsedMs < durationMs) {
        this.mouthAnimationFrameId = this.scheduler.requestFrame(tick)
      } else {
        this.mouthAnimationFrameId = undefined
        setMouthOpenY(this.model, 0)
      }
    }

    tick()
  }

  private cancelMouthAnimation(): void {
    if (this.mouthAnimationFrameId !== undefined) {
      this.scheduler.cancelFrame(this.mouthAnimationFrameId)
      this.mouthAnimationFrameId = undefined
    }
  }
}

async function loadDefaultDependencies(): Promise<PixiLive2DRendererDependencies> {
  const pixi = (await import('pixi.js')) as unknown as PixiModuleLike
  setGlobalPixi(pixi)
  const live2d = (await import('pixi-live2d-display/cubism4')) as unknown as { Live2DModel: Live2DModelFactoryLike }

  return {
    createApplication({ canvas, resizeTo, preserveDrawingBuffer }) {
      return new pixi.Application({
        view: canvas,
        resizeTo,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        preserveDrawingBuffer,
      })
    },
    loadCubismCore: loadCubismCoreScript,
    loadModel(modelUrl) {
      return live2d.Live2DModel.from(modelUrl)
    },
  }
}

async function ensureCubismCoreLoaded(cubismCoreUrl: string, loadCubismCore = loadCubismCoreScript): Promise<void> {
  if ((globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore) {
    return
  }

  await loadCubismCore(cubismCoreUrl)
  if (!(globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore) {
    throw new Error('Cubism Core runtime was not installed')
  }
}

type CubismCoreScriptStatus = 'loading' | 'loaded' | 'error'
type CubismCoreScriptLoadOptions = {
  timeoutMs?: number
}

const defaultCubismCoreLoadTimeoutMs = 15_000

export function loadCubismCoreScript(cubismCoreUrl: string, options: CubismCoreScriptLoadOptions = {}): Promise<void> {
  const timeoutMs = normalizeCubismCoreLoadTimeoutMs(options.timeoutMs)
  return new Promise((resolve, reject) => {
    const existing = [...document.querySelectorAll('script[data-galpet-cubism-core]')].find(
      (script) => script instanceof HTMLScriptElement && script.dataset.galpetCubismCore === cubismCoreUrl,
    )
    if (existing) {
      const status = getCubismCoreScriptStatus(existing)
      if (status === 'loaded') {
        resolve()
        return
      }
      if (status === 'error') {
        reject(new Error('Cubism Core load failed'))
        return
      }
      waitForCubismCoreScript(existing, timeoutMs).then(resolve, reject)
      return
    }

    const script = document.createElement('script')
    script.dataset.galpetCubismCore = cubismCoreUrl
    markCubismCoreScriptStatus(script, 'loading')
    script.src = cubismCoreUrl
    script.async = true
    waitForCubismCoreScript(script, timeoutMs).then(resolve, reject)
    document.head.appendChild(script)
  })
}

function waitForCubismCoreScript(script: Element, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false

    const finish = (status: CubismCoreScriptStatus, error?: Error) => {
      if (settled) {
        return
      }
      settled = true
      script.removeEventListener('load', handleLoad)
      script.removeEventListener('error', handleError)
      window.clearTimeout(timeoutId)
      markCubismCoreScriptStatus(script, status)
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }

    const handleLoad = () => finish('loaded')
    const handleError = () => finish('error', new Error('Cubism Core load failed'))

    script.addEventListener('load', handleLoad, { once: true })
    script.addEventListener('error', handleError, { once: true })
    const timeoutId = window.setTimeout(() => finish('error', new Error('Cubism Core load timed out')), timeoutMs)
  })
}

function normalizeCubismCoreLoadTimeoutMs(timeoutMs: number | undefined): number {
  return typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : defaultCubismCoreLoadTimeoutMs
}

function getCubismCoreScriptStatus(script: Element): CubismCoreScriptStatus {
  const status = script instanceof HTMLScriptElement ? script.dataset.galpetCubismCoreStatus : undefined
  if (status === 'loaded' || status === 'error' || status === 'loading') {
    return status
  }

  const readyState = (script as HTMLScriptElement & { readyState?: string }).readyState
  if (readyState === 'complete' || readyState === 'loaded') {
    return 'loaded'
  }
  return 'loading'
}

function markCubismCoreScriptStatus(script: Element, status: CubismCoreScriptStatus): void {
  if (script instanceof HTMLScriptElement) {
    script.dataset.galpetCubismCoreStatus = status
  }
}

function setGlobalPixi(pixi: PixiModuleLike): void {
  ;(globalThis as { PIXI?: unknown }).PIXI = pixi
}

function layoutModel(
  app: PixiApplicationLike,
  model: PixiLive2DModelLike,
  canvas: HTMLCanvasElement,
  host: HTMLElement | undefined,
): void {
  const width = Math.max(host?.clientWidth ?? 0, canvas.clientWidth, canvas.width, 320)
  const height = Math.max(host?.clientHeight ?? 0, canvas.clientHeight, canvas.height, 320)
  app.renderer?.resize(width, height)
  const modelWidth = Math.max(model.width, 1)
  const modelHeight = Math.max(model.height, 1)
  const scale = Math.min((width * 0.78) / modelWidth, (height * 0.96) / modelHeight)
  model.scale?.set(scale)
  model.x = width / 2
  model.y = height * 0.96
}

function selectExpressionId(model: PixiLive2DModelLike, expression: Live2DPerformancePlan['expression']): string | undefined {
  const expressionNames = getExpressionNames(model)
  const matchedExpression = findByNormalizedMatch(expressionNames, [expression])
  if (matchedExpression) {
    return matchedExpression
  }

  return expression === 'neutral' ? undefined : expression
}

function getExpressionNames(model: PixiLive2DModelLike): string[] {
  const definitions = model.internalModel?.motionManager?.expressionManager?.definitions ?? []
  return definitions.flatMap((definition) => {
    const name = getStringProperty(definition, 'Name') ?? getStringProperty(definition, 'name') ?? getStringProperty(definition, 'Id') ?? getStringProperty(definition, 'id')
    return name ? [name] : []
  })
}

function selectMotionGroup(model: PixiLive2DModelLike, plan: Live2DPerformancePlan): string | undefined {
  const groups = Object.keys(model.internalModel?.motionManager?.definitions ?? {})
  const candidates = getMotionGroupCandidates(plan)
  return findByNormalizedMatch(groups, candidates)
}

function getMotionGroupCandidates(plan: Live2DPerformancePlan): string[] {
  if (plan.speakingMotion === 'idle') {
    return ['idle']
  }

  if (plan.speakingMotion === 'playful_talk') {
    return ['playful_talk', 'playful', 'tapbody', 'tap_body', 'tap', 'body', 'talk', 'idle']
  }

  if (plan.speakingMotion === 'shy_talk') {
    return ['shy_talk', 'shy', 'talk', 'speak', 'idle']
  }

  return [plan.speakingMotion, 'talk', 'speak', 'idle']
}

function findByNormalizedMatch(values: string[], candidates: string[]): string | undefined {
  const normalizedCandidates = candidates.map(normalizeLookupText)
  const exact = normalizedCandidates
    .map((candidate) => values.find((value) => normalizeLookupText(value) === candidate))
    .find((value) => value !== undefined)
  if (exact) {
    return exact
  }

  for (const candidate of normalizedCandidates) {
    const partial = values.find((value) => normalizeLookupText(value).includes(candidate))
    if (partial) {
      return partial
    }
  }

  return undefined
}

function normalizeLookupText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function getStringProperty(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== 'object' || !(key in value)) {
    return undefined
  }

  const property = (value as Record<string, unknown>)[key]
  return typeof property === 'string' && property.trim() ? property.trim() : undefined
}

function sampleVisemeMouth(frames: VisemeFrame[], elapsedMs: number): number {
  if (elapsedMs <= frames[0].t) {
    return clampMouth(frames[0].mouth)
  }

  for (let index = 1; index < frames.length; index += 1) {
    const previous = frames[index - 1]
    const next = frames[index]
    if (elapsedMs <= next.t) {
      const span = Math.max(next.t - previous.t, 1)
      const progress = (elapsedMs - previous.t) / span
      return clampMouth(previous.mouth + (next.mouth - previous.mouth) * progress)
    }
  }

  return clampMouth(frames.at(-1)?.mouth ?? 0)
}

function setMouthOpenY(model: PixiLive2DModelLike, value: number): void {
  model.internalModel?.coreModel?.setParameterValueById?.('ParamMouthOpenY', clampMouth(value), 1)
}

function clampMouth(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function createBrowserFrameScheduler(): AnimationFrameScheduler {
  return {
    now: () => performance.now(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (id) => cancelAnimationFrame(id),
  }
}
