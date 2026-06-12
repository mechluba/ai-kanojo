import { describe, expect, it, vi } from 'vitest'

import { assertCanvasHasVisiblePixels, collectCanvasPixelEvidence } from '../../src/live2d/live2DSmokeEvidence'

describe('collectCanvasPixelEvidence', () => {
  it('rejects a canvas whose pixels are fully transparent or blank', () => {
    const canvas = createFakeWebGLCanvas({
      width: 2,
      height: 2,
      pixels: [
        0, 0, 0, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
      ],
    })

    const evidence = collectCanvasPixelEvidence(canvas)

    expect(evidence).toMatchObject({
      sampledPixels: 4,
      visiblePixels: 0,
      hasVisiblePixels: false,
    })
  })

  it('accepts a canvas with nontransparent rendered pixels', () => {
    const canvas = createFakeWebGLCanvas({
      width: 2,
      height: 2,
      pixels: [
        0, 0, 0, 0,
        120, 80, 60, 255,
        0, 0, 0, 0,
        4, 4, 4, 255,
      ],
    })

    const evidence = collectCanvasPixelEvidence(canvas)

    expect(evidence).toMatchObject({
      sampledPixels: 4,
      visiblePixels: 1,
      hasVisiblePixels: true,
      maxAlpha: 255,
    })
  })

  it('rejects a canvas with only isolated visible noise', () => {
    const canvas = createFakeWebGLCanvas({
      width: 100,
      height: 100,
      pixels: createPixelBuffer({ width: 100, height: 100, visiblePixels: 1 }),
    })

    expect(() => assertCanvasHasVisiblePixels(canvas)).toThrow('visible pixel coverage is too low')
  })
})

function createPixelBuffer(input: { width: number; height: number; visiblePixels: number }): number[] {
  const pixels = Array.from({ length: input.width * input.height * 4 }, () => 0)
  for (let index = 0; index < input.visiblePixels; index += 1) {
    const offset = index * 4
    pixels[offset] = 120
    pixels[offset + 1] = 80
    pixels[offset + 2] = 60
    pixels[offset + 3] = 255
  }
  return pixels
}

function createFakeWebGLCanvas(input: { width: number; height: number; pixels: number[] }): HTMLCanvasElement {
  const gl = {
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    drawingBufferWidth: input.width,
    drawingBufferHeight: input.height,
    readPixels: vi.fn((_x: number, _y: number, _width: number, _height: number, _format: number, _type: number, output: Uint8Array) => {
      output.set(input.pixels)
    }),
  }
  return {
    width: input.width,
    height: input.height,
    getContext: vi.fn((kind: string) => (kind === 'webgl2' || kind === 'webgl' ? gl : null)),
  } as unknown as HTMLCanvasElement
}
