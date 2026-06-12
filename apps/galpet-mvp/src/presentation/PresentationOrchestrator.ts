import { createId } from '../domain/ids'
import { toSafeErrorMessage } from '../domain/errorText'
import type { ReplyPresentation } from '../domain/types'
import type { Live2DController } from '../live2d/Live2DController'
import { toLocalSpeakingMotion } from '../live2d/motionPolicy'
import { InMemoryAudioAssetStore, type AudioAsset, type AudioAssetStore } from './AudioAssetStore'
import type { AudioPlaybackResult, AudioPlayer } from './AudioPlayer'
import { AmplitudeLipSyncController, type LipSyncController } from './LipSyncController'
import type { TTSAdapter, TTSResult } from './TTSAdapter'

type PresentationOrchestratorOptions = {
  tts: TTSAdapter
  live2d: Live2DController
  audioStore?: AudioAssetStore
  audioPlayer?: AudioPlayer
  lipSync?: LipSyncController
  onPlaybackSettled?: (update: PlaybackSettledUpdate) => boolean | void | Promise<boolean | void>
}

export type PlaybackSettledUpdate = {
  presentationId: string
  messageId: string
  playback: NonNullable<ReplyPresentation['voice']['playback']>
  presentation: ReplyPresentation
}

export type PreparePresentationInput = {
  messageId: string
  text: string
  voiceText?: string
  emotion: ReplyPresentation['live2d']['expression']
  voiceStyle: string
  motionHint: string
}

export class PresentationOrchestrator {
  private readonly tts: TTSAdapter
  private readonly live2d: Live2DController
  private readonly audioStore: AudioAssetStore
  private readonly audioPlayer: AudioPlayer | undefined
  private readonly lipSync: LipSyncController
  private readonly onPlaybackSettled: ((update: PlaybackSettledUpdate) => boolean | void | Promise<boolean | void>) | undefined

  constructor(options: PresentationOrchestratorOptions) {
    this.tts = options.tts
    this.live2d = options.live2d
    this.audioStore = options.audioStore ?? new InMemoryAudioAssetStore()
    this.audioPlayer = options.audioPlayer
    this.lipSync = options.lipSync ?? new AmplitudeLipSyncController()
    this.onPlaybackSettled = options.onPlaybackSettled
  }

  async prepare(input: PreparePresentationInput): Promise<ReplyPresentation> {
    const ttsResult = await this.synthesizeOrLoadCached(input)
    const speakingMotion = ttsResult.status === 'ready' ? toLocalSpeakingMotion(input.motionHint, input.emotion) : 'idle'
    const live2d = {
      expression: input.emotion,
      enterMotion: `${input.emotion}_in`,
      speakingMotion,
      exitMotion: 'idle',
    }

    await this.performLive2D({
      ...live2d,
      messageId: input.messageId,
      mouth: ttsResult.status === 'ready' ? 'audio' : 'fallback',
      durationMs: ttsResult.status === 'ready' ? ttsResult.durationMs : undefined,
      visemes: ttsResult.status === 'ready' ? ttsResult.visemes : undefined,
    })
    let playback: AudioPlaybackResult | undefined
    if (ttsResult.status === 'ready' && ttsResult.audioUrl) {
      playback = await this.tryLoadAndPlayAudio(ttsResult)
      if (playback && playback.status !== 'playing') {
        await this.performLive2D(toIdlePlan(live2d.expression, input.messageId))
      }
    }

    const presentation: ReplyPresentation = {
      id: createId('presentation'),
      messageId: input.messageId,
      text: input.text,
      voiceText: input.voiceText,
      voice: {
        provider: ttsResult.provider,
        requestId: ttsResult.requestId,
        status: ttsResult.status,
        audioBlobId: ttsResult.audioBlobId,
        audioUrl: ttsResult.audioUrl,
        durationMs: ttsResult.durationMs,
        visemes: ttsResult.visemes,
        error: ttsResult.error,
        playback: toVoicePlayback(playback),
      },
      live2d,
    }

    if (playback?.status === 'playing') {
      this.scheduleIdleAfterPlayback(playback.ended, live2d.expression, presentation)
    }

    return presentation
  }

  private async synthesizeOrLoadCached(input: PreparePresentationInput): Promise<PresentationTTSResult> {
    const cached = await this.loadCachedAudio(input.messageId)
    if (cached) {
      return this.toTTSResultFromCachedAsset(cached)
    }

    let ttsResult: TTSResult
    try {
      ttsResult = await this.tts.synthesize({
        messageId: input.messageId,
        text: input.voiceText?.trim() || input.text,
        voiceStyle: input.voiceStyle,
      })
    } catch (error) {
      return {
        provider: 'unknown-tts',
        status: 'failed',
        error: toSafeErrorMessage(error),
      }
    }
    if (ttsResult.status !== 'ready' || !ttsResult.audioBytes || !ttsResult.mimeType) {
      return withSafeTTSError(ttsResult)
    }

    try {
      const visemes = this.lipSync.build({
        audioBytes: ttsResult.audioBytes,
        durationMs: ttsResult.durationMs,
        visemes: ttsResult.visemes,
      })
      const asset = await this.audioStore.save({
        messageId: input.messageId,
        provider: ttsResult.provider,
        requestId: ttsResult.requestId,
        audioBytes: ttsResult.audioBytes,
        mimeType: ttsResult.mimeType,
        durationMs: ttsResult.durationMs,
        visemes,
      })

      return toTTSResultFromAsset(asset)
    } catch (error) {
      return {
        provider: ttsResult.provider,
        status: 'failed',
        error: toSafeErrorMessage(error),
      }
    }
  }

  private async loadCachedAudio(messageId: string): Promise<AudioAsset | undefined> {
    try {
      return await this.audioStore.getByMessageId(messageId)
    } catch {
      return undefined
    }
  }

  private async toTTSResultFromCachedAsset(asset: AudioAsset): Promise<PresentationTTSResult> {
    if (asset.visemes?.length) {
      return toTTSResultFromAsset(asset)
    }

    const visemes = this.lipSync.build({
      audioBytes: asset.audioBytes,
      durationMs: asset.durationMs,
    })
    if (visemes.length === 0) {
      return toTTSResultFromAsset(asset)
    }

    try {
      const updatedAsset = await this.audioStore.save({
        messageId: asset.messageId,
        provider: asset.provider,
        requestId: asset.requestId,
        audioBytes: asset.audioBytes,
        mimeType: asset.mimeType,
        durationMs: asset.durationMs,
        visemes,
      })
      return toTTSResultFromAsset(updatedAsset)
    } catch {
      return {
        ...toTTSResultFromAsset(asset),
        visemes,
      }
    }
  }

  private scheduleIdleAfterPlayback(
    ended: Promise<void> | undefined,
    expression: ReplyPresentation['live2d']['expression'],
    presentation: ReplyPresentation,
  ): void {
    if (!ended) {
      return
    }

    void ended.then(
      async () => {
        const playback = {
          status: 'ended' as const,
          startedAt: presentation.voice.playback?.startedAt,
          endedAt: nowIsoDate(),
          error: undefined,
        }
        presentation.voice.playback = playback
        const accepted = await this.notifyPlaybackSettled({
          presentationId: presentation.id,
          messageId: presentation.messageId,
          playback,
          presentation,
        })
        if (accepted) {
          await this.performLive2D(toIdlePlan(expression, presentation.messageId))
        }
      },
      async (error) => {
        const playback = {
          status: 'failed' as const,
          startedAt: presentation.voice.playback?.startedAt,
          endedAt: nowIsoDate(),
          error: toSafeErrorMessage(error),
        }
        presentation.voice.playback = playback
        const accepted = await this.notifyPlaybackSettled({
          presentationId: presentation.id,
          messageId: presentation.messageId,
          playback,
          presentation,
        })
        if (accepted) {
          await this.performLive2D(toIdlePlan(expression, presentation.messageId))
        }
      },
    )
  }

  private async notifyPlaybackSettled(update: PlaybackSettledUpdate): Promise<boolean> {
    try {
      return (await this.onPlaybackSettled?.(update)) !== false
    } catch {
      return true
    }
  }

  private async performLive2D(plan: Parameters<Live2DController['perform']>[0]): Promise<void> {
    try {
      await this.live2d.perform(plan)
    } catch {
      return
    }
  }

  private async tryLoadAndPlayAudio(ttsResult: PresentationTTSResult): Promise<Awaited<ReturnType<AudioPlayer['loadAndPlay']>> | undefined> {
    if (!this.audioPlayer || !ttsResult.audioUrl) {
      return undefined
    }

    try {
      const playback = await this.audioPlayer.loadAndPlay({
        audioUrl: ttsResult.audioUrl,
        mimeType: ttsResult.mimeType,
      })
      if (playback.status === 'playing' && !playback.startedAt) {
        return { ...playback, startedAt: nowIsoDate() }
      }
      return playback
    } catch (error) {
      return { status: 'failed', error: toSafeErrorMessage(error) }
    }
  }
}

type PresentationTTSResult = TTSResult & {
  audioBlobId?: string
  audioUrl?: string
}

function toTTSResultFromAsset(asset: AudioAsset): PresentationTTSResult {
  return {
    provider: asset.provider,
    requestId: asset.requestId,
    status: 'ready',
    audioBytes: asset.audioBytes,
    mimeType: asset.mimeType,
    audioBlobId: asset.id,
    audioUrl: asset.audioUrl,
    durationMs: asset.durationMs,
    visemes: asset.visemes,
  }
}

function withSafeTTSError(result: TTSResult): TTSResult {
  return result.error ? { ...result, error: toSafeErrorMessage(result.error) } : result
}

function toVoicePlayback(playback: AudioPlaybackResult | undefined): ReplyPresentation['voice']['playback'] {
  if (!playback) {
    return undefined
  }

  return {
    status: playback.status,
    startedAt: playback.startedAt,
    error: playback.error ? toSafeErrorMessage(playback.error) : undefined,
  }
}

function nowIsoDate(): string {
  return new Date().toISOString()
}

function toIdlePlan(expression: ReplyPresentation['live2d']['expression'], messageId?: string) {
  return {
    messageId,
    expression,
    enterMotion: 'idle',
    speakingMotion: 'idle',
    exitMotion: 'idle',
    mouth: 'fallback' as const,
  }
}
