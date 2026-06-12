import { describe, expect, it } from 'vitest'

import type { ReplyPresentation } from '../../src/domain/types'
import {
  formatProductPresentationLive2D,
  formatProductPresentationMouth,
  formatProductPresentationVoice,
} from '../../src/product-shell/productPresentationFormat'

describe('Product Shell presentation formatting', () => {
  it('marks skipped null voice as missing real TTS instead of exposing provider placeholders', () => {
    const presentation = makePresentation({
      voice: { provider: 'null', status: 'skipped' },
    })

    expect(formatProductPresentationVoice(presentation)).toBe('语音：skipped / 未配置真实 TTS')
    expect(formatProductPresentationMouth(presentation)).toBe('口型：fallback')
  })

  it('marks non-real ready voice as waiting for real TTS in message chrome', () => {
    const presentation = makePresentation({
      voice: { provider: 'test-tts', status: 'ready', audioBlobId: 'audio_msg_1' },
    })

    expect(formatProductPresentationVoice(presentation)).toBe('语音：ready / test-tts / 等待真实 TTS')
    expect(formatProductPresentationMouth(presentation)).toBe('口型：等待真实 TTS')
  })

  it('marks real ready voice without visemes as waiting for lip-sync evidence', () => {
    const presentation = makePresentation({
      voice: { provider: 'volcengine-http', status: 'ready', audioBlobId: 'audio_msg_1' },
    })

    expect(formatProductPresentationVoice(presentation)).toBe('语音：ready / volcengine-http')
    expect(formatProductPresentationMouth(presentation)).toBe('口型：等待口型证据')
  })

  it('does not treat Memory Lab MiniMax demo voice as product real TTS', () => {
    const presentation = makePresentation({
      voice: { provider: 'minimax-demo', status: 'skipped' },
    })

    expect(formatProductPresentationVoice(presentation)).toBe('语音：skipped / 未配置真实 TTS')
  })

  it('keeps real viseme evidence visible and flags blocked playback', () => {
    const presentation = makePresentation({
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_1',
        requestId: 'tts_req_1',
        playback: { status: 'blocked' },
        visemes: [{ t: 0, mouth: 0.6 }],
      },
    })

    expect(formatProductPresentationVoice(presentation)).toBe(
      '语音：ready / volcengine-http / req tts_req_1 / playback blocked / 播放受阻',
    )
    expect(formatProductPresentationMouth(presentation)).toBe('口型：viseme 1')
  })

  it('shows completed playback timing evidence in message chrome', () => {
    const presentation = makePresentation({
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_1',
        playback: {
          status: 'ended',
          startedAt: '2026-06-10T08:00:01.000Z',
          endedAt: '2026-06-10T08:00:02.000Z',
        },
        visemes: [{ t: 0, mouth: 0.6 }],
      },
    })

    expect(formatProductPresentationVoice(presentation)).toBe(
      '语音：ready / volcengine-http / playback ended / 播放时间线已记录',
    )
  })

  it('shows missing playback timing evidence in message chrome', () => {
    const presentation = makePresentation({
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_1',
        playback: { status: 'ended' },
        visemes: [{ t: 0, mouth: 0.6 }],
      },
    })

    expect(formatProductPresentationVoice(presentation)).toBe(
      '语音：ready / volcengine-http / playback ended / 等待播放时间线',
    )
  })

  it('marks blank Live2D motion fields as waiting for action evidence', () => {
    const presentation = makePresentation({
      voice: { provider: 'volcengine-http', status: 'ready' },
      live2d: {
        enterMotion: '',
        speakingMotion: '   ',
        exitMotion: '',
      },
    })

    expect(formatProductPresentationLive2D(presentation)).toBe('动作：等待 Live2D 动作证据')
  })

  it('keeps usable Live2D expression and speaking motion visible', () => {
    const presentation = makePresentation({
      voice: { provider: 'volcengine-http', status: 'ready' },
    })

    expect(formatProductPresentationLive2D(presentation)).toBe('动作：smile / soft_talk')
  })
})

function makePresentation(input: {
  voice: ReplyPresentation['voice']
  live2d?: Partial<ReplyPresentation['live2d']>
}): ReplyPresentation {
  return {
    id: 'presentation_1',
    messageId: 'msg_1',
    text: 'hello',
    voice: input.voice,
    live2d: {
      expression: 'smile',
      enterMotion: 'smile_in',
      speakingMotion: 'soft_talk',
      exitMotion: 'idle',
      ...input.live2d,
    },
  }
}
