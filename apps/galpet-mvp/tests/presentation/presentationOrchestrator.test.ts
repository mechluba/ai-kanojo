import { describe, expect, it } from 'vitest'

import { PresentationOrchestrator } from '../../src/presentation/PresentationOrchestrator'
import type { Live2DController } from '../../src/live2d/Live2DController'
import type { TTSAdapter } from '../../src/presentation/TTSAdapter'
import { InMemoryAudioAssetStore, type AudioAssetStore } from '../../src/presentation/AudioAssetStore'

describe('PresentationOrchestrator', () => {
  it('turns a heroine reply into TTS audio state and a Live2D performance', async () => {
    const performed: unknown[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(plan)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          requestId: 'req-presentation-1',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 1200,
        } as Awaited<ReturnType<TTSAdapter['synthesize']>> & { requestId: string }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_1',
      text: '那今天就慢一点。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation).toMatchObject({
      messageId: 'msg_1',
      text: '那今天就慢一点。',
      voice: { provider: 'test-tts', status: 'ready', requestId: 'req-presentation-1', durationMs: 1200 },
      live2d: {
        expression: 'concerned',
        enterMotion: 'concerned_in',
        speakingMotion: 'soft_talk',
        exitMotion: 'idle',
      },
    })
    expect(performed).toMatchObject([
      {
        expression: 'concerned',
        enterMotion: 'concerned_in',
        speakingMotion: 'soft_talk',
        exitMotion: 'idle',
        mouth: 'audio',
      },
    ])
  })

  it('maps unsafe model motion hints to a local Live2D speaking motion', async () => {
    const performed: unknown[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(plan)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 1200,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_unsafe_motion_1',
      text: '动作名要由本地决定。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: '../../arbitrary-model-motion.motion3.json',
    })

    expect(presentation.live2d.speakingMotion).toBe('soft_talk')
    expect(performed).toMatchObject([
      {
        speakingMotion: 'soft_talk',
        mouth: 'audio',
      },
    ])
  })

  it('keeps allowed local Live2D speaking motion hints', async () => {
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 1200,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_allowed_motion_1',
      text: '这个动作在本地白名单里。',
      emotion: 'playful',
      voiceStyle: 'bright',
      motionHint: 'playful_talk',
    })

    expect(presentation.live2d.speakingMotion).toBe('playful_talk')
  })

  it('stores synthesized audio, exposes an audio URL, and plays it once it is ready', async () => {
    const played: string[] = []
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3, 4]),
          mimeType: 'audio/mpeg',
          durationMs: 900,
        }
      },
    }
    const options = {
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay(input: { audioUrl: string }) {
          played.push(input.audioUrl)
          return { status: 'playing' }
        },
      },
    }
    const orchestrator = new PresentationOrchestrator(options)

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_1',
      text: '我把这句话说出来。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice).toMatchObject({
      status: 'ready',
      audioBlobId: 'audio_msg_audio_1',
      audioUrl: 'blob:galpet/msg_audio_1',
      durationMs: 900,
    })
    expect(played).toEqual(['blob:galpet/msg_audio_1'])
  })

  it('returns Live2D to idle after audio playback ends without delaying presentation readiness', async () => {
    const events: string[] = []
    let finishPlayback!: () => void
    const playbackEnded = new Promise<void>((resolve) => {
      finishPlayback = resolve
    })
    const live2d: Live2DController = {
      async perform(plan) {
        events.push(`live2d:${plan.speakingMotion}:${plan.mouth}`)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3, 4]),
          mimeType: 'audio/mpeg',
          durationMs: 900,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay(input: { audioUrl: string }) {
          events.push(`audio:${input.audioUrl}`)
          return { status: 'playing' as const, ended: playbackEnded }
        },
      },
    })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_end_1',
      text: '播完以后要回到待机。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice.status).toBe('ready')
    expect(events).toEqual(['live2d:soft_talk:audio', 'audio:blob:galpet/msg_audio_end_1'])

    finishPlayback()
    await playbackEnded
    await Promise.resolve()
    await Promise.resolve()

    expect(presentation.voice.playback).toEqual({
      status: 'ended',
      error: undefined,
      startedAt: expect.any(String),
      endedAt: expect.any(String),
    })
    expect(Date.parse(presentation.voice.playback?.startedAt ?? '')).not.toBeNaN()
    expect(Date.parse(presentation.voice.playback?.endedAt ?? '')).not.toBeNaN()
    expect(new Date(presentation.voice.playback?.endedAt ?? '').getTime()).toBeGreaterThanOrEqual(
      new Date(presentation.voice.playback?.startedAt ?? '').getTime(),
    )
    expect(events).toEqual([
      'live2d:soft_talk:audio',
      'audio:blob:galpet/msg_audio_end_1',
      'live2d:idle:fallback',
    ])
  })

  it('reports successful playback ending through the playback update callback', async () => {
    const updates: Array<{
      presentationId: string
      messageId: string
      playback: { status: string; error?: string }
    }> = []
    let finishPlayback!: () => void
    const playbackEnded = new Promise<void>((resolve) => {
      finishPlayback = resolve
    })
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 500,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay() {
          return { status: 'playing' as const, ended: playbackEnded }
        },
      },
      onPlaybackSettled(update) {
        updates.push({
          presentationId: update.presentationId,
          messageId: update.messageId,
          playback: update.playback,
        })
      },
    })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_ended_update_1',
      text: '播完以后也要更新状态。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    finishPlayback()
    await playbackEnded
    await Promise.resolve()

    const expectedPlayback = {
      status: 'ended',
      error: undefined,
      startedAt: expect.any(String),
      endedAt: expect.any(String),
    }
    expect(presentation.voice.playback).toEqual(expectedPlayback)
    expect(updates).toEqual([
      {
        presentationId: presentation.id,
        messageId: 'msg_audio_ended_update_1',
        playback: expectedPlayback,
      },
    ])
  })

  it('uses message-id audio cache instead of calling TTS again for repeated preparation', async () => {
    let syntheses = 0
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        syntheses += 1
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([8, 9, 10]),
          mimeType: 'audio/mpeg',
          durationMs: 700,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const first = await orchestrator.prepare({
      messageId: 'msg_cached_1',
      text: '缓存第一遍。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })
    const second = await orchestrator.prepare({
      messageId: 'msg_cached_1',
      text: '缓存第二遍。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(syntheses).toBe(1)
    expect(second.voice.audioBlobId).toBe(first.voice.audioBlobId)
    expect(second.voice.audioUrl).toBe(first.voice.audioUrl)
  })

  it('rebuilds lip-sync frames from cached audio when a cached asset has no visemes', async () => {
    let syntheses = 0
    const savedVisemes: unknown[] = []
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        syntheses += 1
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([99]),
          mimeType: 'audio/mpeg',
        }
      },
    }
    const audioStore: AudioAssetStore = {
      async getByMessageId(messageId) {
        return {
          id: `audio_${messageId}`,
          messageId,
          provider: 'volcengine-http',
          audioBytes: new Uint8Array([0, 128, 255]),
          mimeType: 'audio/mpeg',
          audioUrl: `blob:galpet/${messageId}`,
          durationMs: 300,
        }
      },
      async save(input) {
        savedVisemes.push(input.visemes)
        return {
          id: `audio_${input.messageId}`,
          messageId: input.messageId,
          provider: input.provider,
          requestId: input.requestId,
          audioBytes: input.audioBytes,
          mimeType: input.mimeType,
          audioUrl: `blob:galpet/${input.messageId}`,
          durationMs: input.durationMs,
          visemes: input.visemes,
        }
      },
      async clear() {
        return undefined
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d, audioStore })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_cached_without_visemes',
      text: '旧缓存也该补口型。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(syntheses).toBe(0)
    expect(presentation.voice.visemes).toEqual([
      { t: 0, mouth: 0 },
      { t: 100, mouth: 0.502 },
      { t: 200, mouth: 1 },
    ])
    expect(savedVisemes).toEqual([presentation.voice.visemes])
  })

  it('treats a cache read failure as a miss and still prepares synthesized audio', async () => {
    let syntheses = 0
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        syntheses += 1
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 600,
        }
      },
    }
    const audioStore: AudioAssetStore = {
      async getByMessageId() {
        throw new Error('audio cache read failed')
      },
      async save(input) {
        return {
          id: `audio_${input.messageId}`,
          messageId: input.messageId,
          provider: input.provider,
          audioBytes: input.audioBytes,
          mimeType: input.mimeType,
          audioUrl: `blob:galpet/${input.messageId}`,
          durationMs: input.durationMs,
          visemes: input.visemes,
        }
      },
      async clear() {
        return undefined
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d, audioStore })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_cache_read_error_1',
      text: '读缓存失败也重新合成。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(syntheses).toBe(1)
    expect(presentation.voice).toMatchObject({
      provider: 'test-tts',
      status: 'ready',
      audioBlobId: 'audio_msg_cache_read_error_1',
      audioUrl: 'blob:galpet/msg_cache_read_error_1',
      durationMs: 600,
    })
  })

  it('creates amplitude lip-sync fallback frames when TTS returns audio without visemes', async () => {
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([0, 64, 128, 255]),
          mimeType: 'audio/mpeg',
          durationMs: 400,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_lipsync_1',
      text: '嘴型要跟上。',
      emotion: 'playful',
      voiceStyle: 'bright',
      motionHint: 'playful_talk',
    })

    expect(presentation.voice.visemes).toEqual([
      { t: 0, mouth: 0 },
      { t: 100, mouth: 0.251 },
      { t: 200, mouth: 0.502 },
      { t: 300, mouth: 1 },
    ])
  })

  it('keeps provider visemes when TTS returns timestamped mouth frames', async () => {
    const performed: unknown[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(plan)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([0, 255]),
          mimeType: 'audio/mpeg',
          durationMs: 300,
          visemes: [
            { t: 20, mouth: 0.1, phoneme: 'a' },
            { t: 180, mouth: 0.8, phoneme: 'o' },
          ],
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_viseme_1',
      text: '原始口型。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice.visemes).toEqual([
      { t: 20, mouth: 0.1, phoneme: 'a' },
      { t: 180, mouth: 0.8, phoneme: 'o' },
    ])
    expect(performed).toMatchObject([
      {
        mouth: 'audio',
        durationMs: 300,
        visemes: [
          { t: 20, mouth: 0.1, phoneme: 'a' },
          { t: 180, mouth: 0.8, phoneme: 'o' },
        ],
      },
    ])
  })

  it('keeps text and non-speaking Live2D fallback when TTS fails', async () => {
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return { provider: 'test-tts', status: 'failed', requestId: 'req-failed-tts-1', error: 'network' }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_1',
      text: '我先把话发给你。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice.status).toBe('failed')
    expect(presentation.voice.requestId).toBe('req-failed-tts-1')
    expect(presentation.live2d.speakingMotion).toBe('idle')
  })

  it('redacts sensitive values when a TTS adapter returns a failed result with raw provider text', async () => {
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const fakeToken = `3DCL${'b'.repeat(16)}`
    const fakeVoiceType = `S_m4Y${'c'.repeat(8)}`
    const fakeAppId = '1234567890'
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'failed',
          error: `provider echoed appid=${fakeAppId} token=${fakeToken} voice=${fakeVoiceType}`,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_failed_secret_1',
      text: '语音失败也不能泄露配置。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice.error).toContain('[redacted]')
    expect(presentation.voice.error).not.toContain(fakeAppId)
    expect(presentation.voice.error).not.toContain(fakeToken)
    expect(presentation.voice.error).not.toContain(fakeVoiceType)
  })

  it('keeps text and non-speaking Live2D fallback when TTS throws', async () => {
    const performed: unknown[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(plan)
      },
    }
    const fakeSecret = `sk-${'testsecret1234567890'}`
    const tts: TTSAdapter = {
      async synthesize() {
        throw new Error(`network exploded with ${fakeSecret}`)
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_throw_1',
      text: '语音坏了也要把话发出来。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation).toMatchObject({
      messageId: 'msg_throw_1',
      text: '语音坏了也要把话发出来。',
      voice: {
        provider: 'unknown-tts',
        status: 'failed',
        error: 'Error: network exploded with [redacted]',
      },
      live2d: {
        expression: 'concerned',
        speakingMotion: 'idle',
      },
    })
    expect(performed).toMatchObject([
      {
        expression: 'concerned',
        speakingMotion: 'idle',
        mouth: 'fallback',
      },
    ])
  })

  it('keeps text and non-speaking Live2D fallback when synthesized audio cannot be cached', async () => {
    const performed: unknown[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(plan)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 500,
        }
      },
    }
    const audioStore: AudioAssetStore = {
      async getByMessageId() {
        return undefined
      },
      async save() {
        throw new Error('audio cache quota exceeded')
      },
      async clear() {
        return undefined
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d, audioStore })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_cache_error_1',
      text: '缓存坏了也要把话发出来。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation).toMatchObject({
      messageId: 'msg_audio_cache_error_1',
      text: '缓存坏了也要把话发出来。',
      voice: {
        provider: 'test-tts',
        status: 'failed',
        error: 'Error: audio cache quota exceeded',
      },
      live2d: {
        expression: 'concerned',
        speakingMotion: 'idle',
      },
    })
    expect(performed).toMatchObject([
      {
        expression: 'concerned',
        speakingMotion: 'idle',
        mouth: 'fallback',
      },
    ])
  })

  it('keeps the presentation usable when the Live2D renderer throws', async () => {
    const live2d: Live2DController = {
      async perform() {
        throw new Error('renderer crashed')
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'skipped',
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({ tts, live2d })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_live2d_error_1',
      text: '动作坏了也要把文字保住。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation).toMatchObject({
      messageId: 'msg_live2d_error_1',
      text: '动作坏了也要把文字保住。',
      voice: { provider: 'test-tts', status: 'skipped' },
      live2d: { expression: 'concerned', speakingMotion: 'idle' },
    })
  })

  it('keeps ready voice state when the audio player throws before playback starts', async () => {
    const performed: string[] = []
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(`${plan.speakingMotion}:${plan.mouth}`)
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 500,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay() {
          throw new Error('audio device failed')
        },
      },
    })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_player_error_1',
      text: '播放器坏了，语音状态也要能落库。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice).toMatchObject({
      provider: 'test-tts',
      status: 'ready',
      audioBlobId: 'audio_msg_audio_player_error_1',
      audioUrl: 'blob:galpet/msg_audio_player_error_1',
      durationMs: 500,
    })
    expect(presentation.live2d).toMatchObject({
      expression: 'smile',
      speakingMotion: 'soft_talk',
    })
    expect(performed).toEqual(['soft_talk:audio', 'idle:fallback'])
  })

  it('records blocked playback separately from synthesized voice readiness', async () => {
    const fakeSecret = `ark-${'x'.repeat(24)}`
    const live2d: Live2DController = {
      async perform() {
        return undefined
      },
    }
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 500,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay() {
          return { status: 'blocked', error: `NotAllowedError contained ${fakeSecret}` }
        },
      },
    })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_blocked_1',
      text: '播放器被浏览器拦住时也要能诊断。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice).toMatchObject({
      provider: 'test-tts',
      status: 'ready',
      playback: {
        status: 'blocked',
        error: 'NotAllowedError contained [redacted]',
      },
    })
  })

  it('records playback ending failures and reports them through the playback update callback', async () => {
    const performed: string[] = []
    const updates: Array<{
      presentationId: string
      messageId: string
      playback: { status: string; error?: string }
    }> = []
    let failPlayback!: (error: unknown) => void
    const playbackEnded = new Promise<void>((_resolve, reject) => {
      failPlayback = reject
    })
    const live2d: Live2DController = {
      async perform(plan) {
        performed.push(`${plan.speakingMotion}:${plan.mouth}`)
      },
    }
    const fakeSecret = `ark-${'y'.repeat(24)}`
    const tts: TTSAdapter = {
      async synthesize() {
        return {
          provider: 'test-tts',
          status: 'ready',
          audioBytes: new Uint8Array([1, 2, 3]),
          mimeType: 'audio/mpeg',
          durationMs: 500,
        }
      },
    }
    const orchestrator = new PresentationOrchestrator({
      tts,
      live2d,
      audioStore: new InMemoryAudioAssetStore({
        createAudioUrl: ({ messageId }) => `blob:galpet/${messageId}`,
      }),
      audioPlayer: {
        async loadAndPlay() {
          return { status: 'playing' as const, ended: playbackEnded }
        },
      },
      onPlaybackSettled(update) {
        updates.push({
          presentationId: update.presentationId,
          messageId: update.messageId,
          playback: update.playback,
        })
      },
    })

    const presentation = await orchestrator.prepare({
      messageId: 'msg_audio_ending_error_1',
      text: '播放中途坏掉，也要能诊断。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(presentation.voice.playback).toEqual({
      status: 'playing',
      error: undefined,
      startedAt: expect.any(String),
    })

    failPlayback(new Error(`audio element emitted error with ${fakeSecret}`))
    await playbackEnded.catch(() => undefined)
    await Promise.resolve()

    const expectedPlayback = {
      status: 'failed',
      error: 'Error: audio element emitted error with [redacted]',
      startedAt: expect.any(String),
      endedAt: expect.any(String),
    }
    expect(presentation.voice.playback).toEqual(expectedPlayback)
    expect(updates).toEqual([
      {
        presentationId: presentation.id,
        messageId: 'msg_audio_ending_error_1',
        playback: expectedPlayback,
      },
    ])
    expect(performed).toEqual(['soft_talk:audio', 'idle:fallback'])
  })
})
