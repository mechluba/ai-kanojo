import type { ReplyPresentation, VisemeFrame } from '../domain/types'

export type Live2DPerformancePlan = ReplyPresentation['live2d'] & {
  messageId?: string
  mouth: 'audio' | 'fallback'
  durationMs?: number
  visemes?: VisemeFrame[]
}

export type Live2DController = {
  perform(plan: Live2DPerformancePlan): Promise<void>
}
