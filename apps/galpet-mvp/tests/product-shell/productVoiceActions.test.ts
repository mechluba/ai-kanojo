import { describe, expect, it, vi } from 'vitest'

import type { ReplyPresentation } from '../../src/domain/types'
import { InMemoryAudioAssetStore } from '../../src/presentation/AudioAssetStore'
import type { AudioPlayer } from '../../src/presentation/AudioPlayer'
import type { PresentationOrchestrator } from '../../src/presentation/PresentationOrchestrator'
import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'
import {
  canReplayProductPresentationVoice,
  canSynthesizeProductPresentationVoice,
  replayProductPresentationVoice,
  synthesizeProductPresentationVoice,
} from '../../src/product-shell/productVoiceActions'

describe('Product Shell voice actions', () => {
  it('replays a ready presentation from cached audio and persists playback state', async () => {
    const storage = new InMemoryStorageAdapter()
    const audioStore = new InMemoryAudioAssetStore({
      createAudioUrl: ({ messageId }) => `blob:test/${messageId}`,
    })
    await audioStore.save({
      messageId: 'msg_voice_1',
      provider: 'volcengine-http',
      audioBytes: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/mpeg',
    })
    await storage.replyPresentations.save(makePresentation({
      id: 'presentation_voice_1',
      messageId: 'msg_voice_1',
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_voice_1',
        visemes: [{ t: 0, mouth: 0.4 }],
      },
    }))
    const played: string[] = []
    const live2dPlans: string[] = []
    const audioPlayer: AudioPlayer = {
      async loadAndPlay(input) {
        played.push(input.audioUrl)
        return { status: 'playing', ended: Promise.resolve() }
      },
    }

    const result = await replayProductPresentationVoice({
      presentationId: 'presentation_voice_1',
      storage,
      audioStore,
      audioPlayer,
      live2d: {
        async perform(plan) {
          live2dPlans.push(`${plan.speakingMotion}:${plan.mouth}`)
        },
      },
    })

    expect(result.status).toBe('playing')
    expect(played).toEqual(['blob:test/msg_voice_1'])
    expect(live2dPlans).toEqual(['soft_talk:audio'])
    await expect(storage.replyPresentations.get('presentation_voice_1')).resolves.toMatchObject({
      voice: { playback: { status: 'playing', startedAt: expect.any(String) } },
    })
  })

  it('persists replay playback ending timing before returning Live2D to idle', async () => {
    const storage = new InMemoryStorageAdapter()
    const audioStore = new InMemoryAudioAssetStore({
      createAudioUrl: ({ messageId }) => `blob:test/${messageId}`,
    })
    await audioStore.save({
      messageId: 'msg_voice_ended_1',
      provider: 'volcengine-http',
      audioBytes: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/mpeg',
    })
    await storage.replyPresentations.save(makePresentation({
      id: 'presentation_voice_ended_1',
      messageId: 'msg_voice_ended_1',
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_voice_ended_1',
        visemes: [{ t: 0, mouth: 0.4 }],
      },
    }))
    let finishPlayback!: () => void
    const playbackEnded = new Promise<void>((resolve) => {
      finishPlayback = resolve
    })
    const live2dPlans: string[] = []

    await replayProductPresentationVoice({
      presentationId: 'presentation_voice_ended_1',
      storage,
      audioStore,
      audioPlayer: {
        async loadAndPlay() {
          return { status: 'playing', ended: playbackEnded }
        },
      },
      live2d: {
        async perform(plan) {
          live2dPlans.push(`${plan.speakingMotion}:${plan.mouth}`)
        },
      },
    })
    const playingPresentation = await storage.replyPresentations.get('presentation_voice_ended_1')
    const startedAt = playingPresentation?.voice.playback?.startedAt

    finishPlayback()
    await playbackEnded
    await Promise.resolve()

    await expect(storage.replyPresentations.get('presentation_voice_ended_1')).resolves.toMatchObject({
      voice: {
        playback: {
          status: 'ended',
          startedAt,
          endedAt: expect.any(String),
        },
      },
    })
    expect(live2dPlans).toEqual(['soft_talk:audio', 'idle:fallback'])
  })

  it('marks a ready presentation failed when cached audio is missing', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.replyPresentations.save(makePresentation({
      id: 'presentation_missing_audio',
      messageId: 'msg_missing_audio',
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_missing_audio',
        visemes: [{ t: 0, mouth: 0.4 }],
      },
    }))

    const result = await replayProductPresentationVoice({
      presentationId: 'presentation_missing_audio',
      storage,
      audioStore: new InMemoryAudioAssetStore(),
      audioPlayer: {
        async loadAndPlay() {
          throw new Error('should not play')
        },
      },
      live2d: {
        async perform() {
          throw new Error('should not perform')
        },
      },
    })

    expect(result.status).toBe('failed')
    await expect(storage.replyPresentations.get('presentation_missing_audio')).resolves.toMatchObject({
      voice: { playback: { status: 'failed', error: 'Cached voice audio missing' } },
    })
  })

  it('does not treat non-real ready voice as replayable and allows real resynthesis', () => {
    const testVoicePresentation = makePresentation({
      id: 'presentation_test_voice',
      messageId: 'msg_test_voice',
      voice: { provider: 'test-tts', status: 'ready', audioBlobId: 'audio_msg_test_voice' },
    })
    const realVoicePresentation = makePresentation({
      id: 'presentation_real_voice',
      messageId: 'msg_real_voice',
      voice: { provider: 'volcengine-http', status: 'ready', audioBlobId: 'audio_msg_real_voice' },
    })
    const realVoiceWithoutVisemes = makePresentation({
      id: 'presentation_real_voice_without_visemes',
      messageId: 'msg_real_voice_without_visemes',
      voice: { provider: 'volcengine-http', status: 'ready', audioBlobId: 'audio_msg_real_voice_without_visemes' },
    })
    const realVoiceWithVisemes = makePresentation({
      id: 'presentation_real_voice_with_visemes',
      messageId: 'msg_real_voice_with_visemes',
      voice: {
        provider: 'volcengine-http',
        status: 'ready',
        audioBlobId: 'audio_msg_real_voice_with_visemes',
        visemes: [{ t: 0, mouth: 0.4 }],
      },
    })

    expect(canReplayProductPresentationVoice(testVoicePresentation)).toBe(false)
    expect(canSynthesizeProductPresentationVoice(testVoicePresentation, 'real')).toBe(true)
    expect(canReplayProductPresentationVoice(realVoicePresentation)).toBe(false)
    expect(canReplayProductPresentationVoice(realVoiceWithVisemes)).toBe(true)
    expect(canSynthesizeProductPresentationVoice(realVoiceWithoutVisemes, 'real')).toBe(true)
    expect(canSynthesizeProductPresentationVoice(realVoiceWithVisemes, 'real')).toBe(false)
  })

  it('synthesizes voice for an old skipped presentation without replacing the message text', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.messages.save({
      id: 'msg_old_voice',
      role: 'heroine',
      source: 'chat',
      text: '旧回复后来也该有声音。',
      createdAt: '2026-06-10T10:00:00.000Z',
      presentationId: 'presentation_old_skipped',
    })
    await storage.proactiveSessions.save({
      id: 'session_old_voice',
      candidateId: 'candidate_old_voice',
      eventId: 'event_old_voice',
      openingMessages: [
        {
          id: 'msg_old_voice',
          role: 'heroine',
          source: 'proactive',
          text: '旧回复后来也该有声音。',
          createdAt: '2026-06-10T10:00:00.000Z',
          presentationId: 'presentation_old_skipped',
        },
      ],
      choices: [],
      media: [],
      expressionHints: [],
      voiceStyleHints: [],
      createdAt: '2026-06-10T10:00:00.000Z',
    })
    await storage.replyPresentations.save(makePresentation({
      id: 'presentation_old_skipped',
      messageId: 'msg_old_voice',
      voice: { provider: 'null', status: 'skipped' },
    }))
    const prepare = vi.fn<PresentationOrchestrator['prepare']>(async () =>
      makePresentation({
        id: 'presentation_resynthesized',
        messageId: 'msg_old_voice',
        voice: { provider: 'volcengine-http', status: 'ready', audioBlobId: 'audio_msg_old_voice' },
      }),
    )

    const result = await synthesizeProductPresentationVoice({
      presentationId: 'presentation_old_skipped',
      storage,
      presentation: { prepare } as Pick<PresentationOrchestrator, 'prepare'>,
      ttsMode: 'real',
    })

    expect(result.status).toBe('ready')
    expect(prepare).toHaveBeenCalledWith({
      messageId: 'msg_old_voice',
      text: '旧回复后来也该有声音。',
      emotion: 'smile',
      voiceStyle: 'smile',
      motionHint: 'soft_talk',
    })
    await expect(storage.messages.get('msg_old_voice')).resolves.toMatchObject({
      text: '旧回复后来也该有声音。',
      presentationId: 'presentation_resynthesized',
    })
    const session = await storage.proactiveSessions.get('session_old_voice')
    expect(session?.openingMessages[0]).toMatchObject({
      text: '旧回复后来也该有声音。',
      presentationId: 'presentation_resynthesized',
    })
  })

  it('uses local safe presentation hints when resynthesizing a record without Live2D evidence', async () => {
    const storage = new InMemoryStorageAdapter()
    await storage.messages.save({
      id: 'msg_blank_live2d',
      role: 'heroine',
      source: 'chat',
      text: '这条旧回复的动作记录坏掉了。',
      createdAt: '2026-06-10T10:00:00.000Z',
      presentationId: 'presentation_blank_live2d',
    })
    await storage.replyPresentations.save(makePresentation({
      id: 'presentation_blank_live2d',
      messageId: 'msg_blank_live2d',
      voice: { provider: 'volcengine-http', status: 'ready', audioBlobId: 'audio_msg_blank_live2d' },
      live2d: {
        expression: '' as ReplyPresentation['live2d']['expression'],
        enterMotion: '',
        speakingMotion: '',
        exitMotion: '',
      },
    }))
    const prepare = vi.fn<PresentationOrchestrator['prepare']>(async () =>
      makePresentation({
        id: 'presentation_safe_resynthesized',
        messageId: 'msg_blank_live2d',
        voice: {
          provider: 'volcengine-http',
          status: 'ready',
          audioBlobId: 'audio_msg_blank_live2d',
          visemes: [{ t: 0, mouth: 0.4 }],
        },
      }),
    )

    await synthesizeProductPresentationVoice({
      presentationId: 'presentation_blank_live2d',
      storage,
      presentation: { prepare } as Pick<PresentationOrchestrator, 'prepare'>,
      ttsMode: 'real',
    })

    expect(prepare).toHaveBeenCalledWith({
      messageId: 'msg_blank_live2d',
      text: '旧回复后来也该有声音。',
      emotion: 'neutral',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })
  })
})

function makePresentation(input: {
  id: string
  messageId: string
  voice: ReplyPresentation['voice']
  live2d?: Partial<ReplyPresentation['live2d']>
}): ReplyPresentation {
  return {
    id: input.id,
    messageId: input.messageId,
    text: '旧回复后来也该有声音。',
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
