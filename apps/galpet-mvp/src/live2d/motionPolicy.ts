import type { ReplyPresentation } from '../domain/types'

const allowedSpeakingMotions = ['soft_talk', 'shy_talk', 'playful_talk'] as const

const fallbackSpeakingMotionByExpression: Record<ReplyPresentation['live2d']['expression'], (typeof allowedSpeakingMotions)[number]> = {
  neutral: 'soft_talk',
  smile: 'soft_talk',
  shy: 'shy_talk',
  concerned: 'soft_talk',
  sad: 'soft_talk',
  playful: 'playful_talk',
}

export function toLocalSpeakingMotion(
  motionHint: string,
  expression: ReplyPresentation['live2d']['expression'],
): (typeof allowedSpeakingMotions)[number] {
  return isAllowedSpeakingMotion(motionHint) ? motionHint : fallbackSpeakingMotionByExpression[expression]
}

function isAllowedSpeakingMotion(motionHint: string): motionHint is (typeof allowedSpeakingMotions)[number] {
  return (allowedSpeakingMotions as readonly string[]).includes(motionHint)
}
