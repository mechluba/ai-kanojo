import { describe, expect, it } from 'vitest'

import { FallbackLive2DController } from '../../src/live2d/FallbackLive2DController'
import { InMemoryAudioAssetStore } from '../../src/presentation/AudioAssetStore'
import { PresentationOrchestrator } from '../../src/presentation/PresentationOrchestrator'
import { VolcengineHttpTTSAdapter } from '../../src/presentation/VolcengineHttpTTSAdapter'

const appId = process.env.VOLCENGINE_TTS_APP_ID ?? process.env.VITE_VOLCENGINE_TTS_APP_ID
const token = process.env.VOLCENGINE_TTS_TOKEN ?? process.env.VITE_VOLCENGINE_TTS_TOKEN
const voiceType = process.env.VOLCENGINE_TTS_VOICE_TYPE ?? process.env.VITE_VOLCENGINE_TTS_VOICE_TYPE
const endpoint = process.env.VOLCENGINE_TTS_ENDPOINT ?? process.env.VITE_VOLCENGINE_TTS_ENDPOINT

describe.skipIf(!appId || !token || !voiceType)('Volcengine TTS smoke test', () => {
  it('runs one real text-to-speech synthesis call', async () => {
    const adapter = new VolcengineHttpTTSAdapter({
      appId: appId ?? '',
      token: token ?? '',
      voiceType: voiceType ?? '',
      cluster: process.env.VOLCENGINE_TTS_CLUSTER ?? process.env.VITE_VOLCENGINE_TTS_CLUSTER ?? 'volcano_icl',
      endpoint,
    })

    const result = await adapter.synthesize({
      messageId: 'smoke_msg_1',
      text: '今天也辛苦啦。',
      voiceStyle: 'soft',
    })

    expect(result.status).toBe('ready')
    expect(result.audioBytes?.length ?? 0).toBeGreaterThan(0)
  }, 60_000)

  it('runs real TTS through presentation, cache, lip-sync, timed playback, and Live2D fallback', async () => {
    const audioStore = new InMemoryAudioAssetStore()
    const live2dPlans: string[] = []
    const playedUrls: string[] = []
    let finishPlayback!: () => void
    const playbackEnded = new Promise<void>((resolve) => {
      finishPlayback = resolve
    })
    const presentation = new PresentationOrchestrator({
      tts: new VolcengineHttpTTSAdapter({
        appId: appId ?? '',
        token: token ?? '',
        voiceType: voiceType ?? '',
        cluster: process.env.VOLCENGINE_TTS_CLUSTER ?? process.env.VITE_VOLCENGINE_TTS_CLUSTER ?? 'volcano_icl',
        endpoint,
      }),
      live2d: new FallbackLive2DController({
        onPerform(plan) {
          live2dPlans.push(`${plan.speakingMotion}:${plan.mouth}`)
        },
      }),
      audioStore,
      audioPlayer: {
        async loadAndPlay(input) {
          playedUrls.push(input.audioUrl)
          return { status: 'playing' as const, ended: playbackEnded }
        },
      },
    })

    const result = await presentation.prepare({
      messageId: 'smoke_msg_2',
      text: '这是一条真实语音合成测试。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(result.voice.status).toBe('ready')
    expect(result.voice.audioBlobId).toBe('audio_smoke_msg_2')
    expect(result.voice.audioUrl?.length ?? 0).toBeGreaterThan(0)
    expect(result.voice.visemes?.length ?? 0).toBeGreaterThan(0)
    expect(result.live2d.speakingMotion).toBe('soft_talk')
    expect(playedUrls).toEqual([result.voice.audioUrl])
    expect(live2dPlans).toEqual(['soft_talk:audio'])
    await expect(audioStore.getByMessageId('smoke_msg_2')).resolves.toMatchObject({
      id: 'audio_smoke_msg_2',
      provider: 'volcengine-http',
    })

    finishPlayback()
    await playbackEnded
    await Promise.resolve()
    expect(result.voice.playback).toEqual({
      status: 'ended',
      startedAt: expect.any(String),
      endedAt: expect.any(String),
      error: undefined,
    })
    expect(new Date(result.voice.playback?.endedAt ?? '').getTime()).toBeGreaterThanOrEqual(
      new Date(result.voice.playback?.startedAt ?? '').getTime(),
    )
    expect(live2dPlans).toEqual(['soft_talk:audio', 'idle:fallback'])
  }, 60_000)
})
