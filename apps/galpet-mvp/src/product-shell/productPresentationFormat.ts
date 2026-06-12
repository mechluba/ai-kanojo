import type { ReplyPresentation } from '../domain/types'
import { isRealProductTTSProvider } from './productTTSProviders'

export function hasProductPresentationLive2DEvidence(presentation: ReplyPresentation): boolean {
  return (
    hasText(presentation.live2d.expression) &&
    hasText(presentation.live2d.enterMotion) &&
    hasText(presentation.live2d.speakingMotion) &&
    hasText(presentation.live2d.exitMotion)
  )
}

export function formatProductPresentationLive2D(presentation: ReplyPresentation): string {
  if (!hasProductPresentationLive2DEvidence(presentation)) {
    return '动作：等待 Live2D 动作证据'
  }
  return `动作：${presentation.live2d.expression} / ${presentation.live2d.speakingMotion}`
}

export function formatProductPresentationVoice(presentation: ReplyPresentation): string {
  const parts = [`语音：${presentation.voice.status}`, formatVoiceProviderForDisplay(presentation.voice)]
  if (presentation.voice.requestId) {
    parts.push(`req ${presentation.voice.requestId}`)
  }
  if (presentation.voice.playback) {
    parts.push(`playback ${presentation.voice.playback.status}`)
    const timing = formatPlaybackTimingForDisplay(presentation.voice.playback)
    if (timing) {
      parts.push(timing)
    }
  }
  if (presentation.voice.status === 'ready' && !isRealProductTTSProvider(presentation.voice.provider)) {
    parts.push('等待真实 TTS')
  }
  if (presentation.voice.status === 'failed') {
    parts.push('合成失败')
  }
  if (presentation.voice.playback?.status === 'blocked') {
    parts.push('播放受阻')
  }
  if (presentation.voice.playback?.status === 'failed') {
    parts.push('播放失败')
  }
  return parts.join(' / ')
}

function formatPlaybackTimingForDisplay(playback: NonNullable<ReplyPresentation['voice']['playback']>): string | undefined {
  if (playback.status !== 'ended') {
    return undefined
  }
  return hasCompletedPlaybackTimingEvidence(playback) ? '播放时间线已记录' : '等待播放时间线'
}

function hasCompletedPlaybackTimingEvidence(playback: NonNullable<ReplyPresentation['voice']['playback']>): boolean {
  const startedAt = toFiniteTime(playback.startedAt)
  const endedAt = toFiniteTime(playback.endedAt)
  return startedAt !== undefined && endedAt !== undefined && endedAt >= startedAt
}

function toFiniteTime(value: string | undefined): number | undefined {
  if (!value) {
    return undefined
  }
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : undefined
}

export function formatProductPresentationMouth(presentation: ReplyPresentation): string {
  if (presentation.voice.status !== 'ready') {
    return '口型：fallback'
  }
  if (!isRealProductTTSProvider(presentation.voice.provider)) {
    return '口型：等待真实 TTS'
  }

  const visemeCount = presentation.voice.visemes?.length ?? 0
  return visemeCount > 0 ? `口型：viseme ${visemeCount}` : '口型：等待口型证据'
}

function hasText(value: string): boolean {
  return value.trim().length > 0
}

function formatVoiceProviderForDisplay(voice: ReplyPresentation['voice']): string {
  if (voice.status === 'skipped' && !isRealProductTTSProvider(voice.provider)) {
    return '未配置真实 TTS'
  }
  return voice.provider
}
