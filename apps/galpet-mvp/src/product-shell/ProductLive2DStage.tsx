import { useEffect, useRef, useState } from 'react'

import { toSafeErrorMessage } from '../domain/errorText'
import type { Live2DControllerHub } from '../live2d/Live2DControllerHub'
import { createPixiLive2DController, type PixiLive2DController } from '../live2d/PixiLive2DController'
import { assertCanvasHasVisiblePixels } from '../live2d/live2DSmokeEvidence'

export type ProductLive2DRendererMode = 'fallback' | 'loading' | 'real' | 'failed'

type ProductLive2DStageProps = {
  modelUrl: string
  cubismCoreUrl: string
  live2d: Live2DControllerHub
  onRendererModeChange: (mode: ProductLive2DRendererMode, detail?: string) => void
}

export function ProductLive2DStage({ modelUrl, cubismCoreUrl, live2d, onRendererModeChange }: ProductLive2DStageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [mode, setMode] = useState<ProductLive2DRendererMode>('fallback')

  useEffect(() => {
    let cancelled = false
    let detach: (() => void) | undefined
    let controller: PixiLive2DController | undefined

    function updateMode(nextMode: ProductLive2DRendererMode, detail?: string) {
      setMode(nextMode)
      onRendererModeChange(nextMode, detail)
    }

    async function mountRenderer() {
      if (!modelUrl || !cubismCoreUrl || !canvasRef.current) {
        updateMode('fallback')
        return
      }

      updateMode('loading')
      let mountedController: PixiLive2DController | undefined
      try {
        mountedController = await createPixiLive2DController({
          canvas: canvasRef.current,
          cubismCoreUrl,
          host: hostRef.current ?? undefined,
          modelUrl,
          preserveDrawingBuffer: true,
        })
        await waitForLive2DVisibleCanvas(canvasRef.current)
        if (cancelled) {
          mountedController.destroy()
          return
        }

        controller = mountedController
        detach = live2d.attach(mountedController)
        updateMode('real')
      } catch (error) {
        mountedController?.destroy()
        if (!cancelled) {
          updateMode('failed', toSafeLive2DRendererError(error))
        }
      }
    }

    void mountRenderer()

    return () => {
      cancelled = true
      detach?.()
      controller?.destroy()
    }
  }, [cubismCoreUrl, live2d, modelUrl, onRendererModeChange])

  return (
    <div className={`pet-live2d-stage pet-live2d-stage--${mode}`} ref={hostRef} aria-label="live2d renderer">
      <canvas className="pet-live2d-stage__canvas" ref={canvasRef} aria-hidden={mode !== 'real'} />
      {mode !== 'real' ? (
        <div className="pet-avatar" aria-hidden="true">
          <div className="pet-avatar__hair" />
          <div className="pet-avatar__face">
            <span />
            <span />
          </div>
        </div>
      ) : null}
      <span className="pet-live2d-stage__status">{formatProductLive2DStageStatus(mode)}</span>
    </div>
  )
}

async function waitForLive2DVisibleCanvas(canvas: HTMLCanvasElement): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await nextLive2DFrame()
    try {
      assertCanvasHasVisiblePixels(canvas)
      return
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Live2D renderer did not produce visible canvas pixels')
}

function nextLive2DFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve())
      return
    }
    window.setTimeout(() => resolve(), 16)
  })
}

function toSafeLive2DRendererError(error: unknown): string {
  return toSafeErrorMessage(error)
    .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, '[asset-url]')
    .replace(/(?:^|\s)(?:\/?[A-Za-z0-9_.-]+)+\/[A-Za-z0-9_.-]+\.(?:model3\.json|moc3|png|jpg|jpeg|webp|motion3\.json|exp3\.json|js)\b/gi, ' [asset-url]')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatProductLive2DStageStatus(mode: ProductLive2DRendererMode): string {
  if (mode === 'real') {
    return '真实 Live2D'
  }
  if (mode === 'loading') {
    return '加载真实 Live2D'
  }
  if (mode === 'failed') {
    return 'Live2D 加载失败'
  }
  return 'Live2D fallback'
}
