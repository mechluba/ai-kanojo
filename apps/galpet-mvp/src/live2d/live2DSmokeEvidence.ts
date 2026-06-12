export type CanvasPixelEvidence = {
  width: number
  height: number
  sampledPixels: number
  visiblePixels: number
  visibleRatio: number
  maxAlpha: number
  maxColor: number
  hasVisiblePixels: boolean
}

const defaultMinimumVisiblePixels = 64
const defaultMinimumVisibleRatio = 0.0001

type WebGLContextLike = {
  RGBA: number
  UNSIGNED_BYTE: number
  drawingBufferWidth: number
  drawingBufferHeight: number
  readPixels(
    x: number,
    y: number,
    width: number,
    height: number,
    format: number,
    type: number,
    pixels: Uint8Array,
  ): void
}

export function collectCanvasPixelEvidence(canvas: HTMLCanvasElement): CanvasPixelEvidence {
  const webgl = getWebGLContext(canvas)
  if (webgl) {
    return collectWebGLPixelEvidence(webgl)
  }

  const context2d = canvas.getContext('2d')
  if (context2d) {
    const imageData = context2d.getImageData(0, 0, canvas.width, canvas.height)
    return collectPixelEvidence(canvas.width, canvas.height, imageData.data)
  }

  throw new Error('Live2D smoke could not read canvas pixels')
}

export function assertCanvasHasVisiblePixels(canvas: HTMLCanvasElement): CanvasPixelEvidence {
  const evidence = collectCanvasPixelEvidence(canvas)
  if (!evidence.hasVisiblePixels) {
    throw new Error(`Live2D smoke rendered a blank canvas: ${evidence.visiblePixels}/${evidence.sampledPixels} visible pixels`)
  }
  if (
    evidence.visiblePixels < defaultMinimumVisiblePixels ||
    evidence.visibleRatio < defaultMinimumVisibleRatio
  ) {
    throw new Error(
      `Live2D smoke visible pixel coverage is too low: ${evidence.visiblePixels}/${evidence.sampledPixels} visible pixels`,
    )
  }
  return evidence
}

function collectWebGLPixelEvidence(webgl: WebGLContextLike): CanvasPixelEvidence {
  const width = Math.max(webgl.drawingBufferWidth, 0)
  const height = Math.max(webgl.drawingBufferHeight, 0)
  const pixels = new Uint8Array(width * height * 4)
  webgl.readPixels(0, 0, width, height, webgl.RGBA, webgl.UNSIGNED_BYTE, pixels)
  return collectPixelEvidence(width, height, pixels)
}

function collectPixelEvidence(width: number, height: number, pixels: Uint8ClampedArray | Uint8Array): CanvasPixelEvidence {
  let visiblePixels = 0
  let maxAlpha = 0
  let maxColor = 0
  const sampledPixels = Math.floor(pixels.length / 4)
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index] ?? 0
    const green = pixels[index + 1] ?? 0
    const blue = pixels[index + 2] ?? 0
    const alpha = pixels[index + 3] ?? 0
    const color = red + green + blue
    maxAlpha = Math.max(maxAlpha, alpha)
    maxColor = Math.max(maxColor, color)
    if (alpha > 8 && color > 12) {
      visiblePixels += 1
    }
  }

  return {
    width,
    height,
    sampledPixels,
    visiblePixels,
    visibleRatio: sampledPixels > 0 ? visiblePixels / sampledPixels : 0,
    maxAlpha,
    maxColor,
    hasVisiblePixels: visiblePixels > 0,
  }
}

function getWebGLContext(canvas: HTMLCanvasElement): WebGLContextLike | undefined {
  const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
  if (!context || !('readPixels' in context)) {
    return undefined
  }
  return context as unknown as WebGLContextLike
}
