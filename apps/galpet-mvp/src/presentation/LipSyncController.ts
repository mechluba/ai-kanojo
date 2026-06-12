import type { VisemeFrame } from '../domain/types'

export type LipSyncInput = {
  audioBytes?: Uint8Array
  durationMs?: number
  visemes?: VisemeFrame[]
}

export type LipSyncController = {
  build(input: LipSyncInput): VisemeFrame[]
}

export class AmplitudeLipSyncController implements LipSyncController {
  build(input: LipSyncInput): VisemeFrame[] {
    if (input.visemes?.length) {
      return input.visemes.map((frame) => ({ ...frame }))
    }

    if (!input.audioBytes?.length) {
      return []
    }

    const frameCount = Math.min(input.audioBytes.length, 24)
    const durationMs = input.durationMs ?? frameCount * 80
    const stride = input.audioBytes.length / frameCount
    return Array.from({ length: frameCount }, (_, index) => {
      const byteIndex = Math.min(input.audioBytes!.length - 1, Math.floor(index * stride))
      return {
        t: Math.round((durationMs / frameCount) * index),
        mouth: roundMouth(input.audioBytes![byteIndex] / 255),
      }
    })
  }
}

function roundMouth(value: number): number {
  return Number(value.toFixed(3))
}
