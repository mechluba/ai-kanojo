import { toSafeErrorMessage } from '../domain/errorText'
import type { ReplyPresentation } from '../domain/types'
import type { Live2DController, Live2DPerformancePlan } from '../live2d/Live2DController'
import { toLocalSpeakingMotion } from '../live2d/motionPolicy'
import type { AudioAssetStore } from '../presentation/AudioAssetStore'
import type { AudioPlaybackResult, AudioPlayer } from '../presentation/AudioPlayer'
import type { PreparePresentationInput, PresentationOrchestrator } from '../presentation/PresentationOrchestrator'
import type { StorageAdapter } from '../storage/StorageAdapter'
import { isRealProductTTSProvider } from './productTTSProviders'

export type ProductVoiceActionResult = {
  status:
    | AudioPlaybackResult['status']
    | NonNullable<ReplyPresentation['voice']['playback']>['status']
    | ReplyPresentation['voice']['status']
    | 'missing'
    | 'unavailable'
  error?: string
}

export type ReplayProductPresentationVoiceInput = {
  presentationId: string
  storage: StorageAdapter
  audioStore: AudioAssetStore
  audioPlayer: AudioPlayer
  live2d: Live2DController
  onPlaybackSettled?: () => void | Promise<void>
}

export type SynthesizeProductPresentationVoiceInput = {
  presentationId: string
  storage: StorageAdapter
  presentation?: Pick<PresentationOrchestrator, 'prepare'>
  ttsMode: 'real' | 'skipped'
}

type ReplayAudioInput = {
  audioUrl?: string
  mimeType?: string
}

type SynthesisPresentationHints = Pick<PreparePresentationInput, 'emotion' | 'voiceStyle' | 'motionHint'>

const productShellEmotionValues = ['neutral', 'smile', 'shy', 'concerned', 'sad', 'playful'] as const
const defaultSynthesisHints: SynthesisPresentationHints = {
  emotion: 'neutral',
  voiceStyle: 'soft',
  motionHint: 'soft_talk',
}

export async function replayProductPresentationVoice(
  input: ReplayProductPresentationVoiceInput,
): Promise<ProductVoiceActionResult> {
  const presentation = await input.storage.replyPresentations.get(input.presentationId)
  if (!presentation) {
    return { status: 'missing' }
  }
  if (!canReplayProductPresentationVoice(presentation)) {
    return { status: 'unavailable' }
  }

  const cachedAudio = await loadReplayAudio(input.audioStore, presentation)
  if (!cachedAudio.audioUrl) {
    const playback = { status: 'failed' as const, error: 'Cached voice audio missing' }
    await saveReplayPlayback(input.storage, presentation, playback)
    return playback
  }

  await performLive2D(input.live2d, toReplayLive2DPlan(presentation))
  const playback = await playReplayAudio(input.audioPlayer, cachedAudio)
  const replayPlayback = toReplayPlayback(playback)
  await saveReplayPlayback(input.storage, presentation, replayPlayback)

  if (playback.status === 'playing') {
    scheduleReplayPlaybackSettled({
      ended: playback.ended,
      live2d: input.live2d,
      onPlaybackSettled: input.onPlaybackSettled,
      presentation,
      playbackStartedAt: replayPlayback.startedAt,
      storage: input.storage,
    })
  } else {
    await performLive2D(input.live2d, toIdleLive2DPlan(presentation))
  }

  return toReplayPlayback(playback)
}

export async function synthesizeProductPresentationVoice(
  input: SynthesizeProductPresentationVoiceInput,
): Promise<ProductVoiceActionResult> {
  const presentation = await input.storage.replyPresentations.get(input.presentationId)
  if (!presentation) {
    return { status: 'missing' }
  }
  if (!canSynthesizeProductPresentationVoice(presentation, input.ttsMode) || !input.presentation) {
    return { status: 'unavailable' }
  }

  const presentationHints = toSynthesisPresentationHints(presentation)
  const nextPresentation = await input.presentation.prepare({
    messageId: presentation.messageId,
    text: presentation.text,
    ...presentationHints,
  })
  await input.storage.replyPresentations.save(nextPresentation)
  await replacePresentationReference(input.storage, presentation.messageId, nextPresentation.id)

  return {
    status: nextPresentation.voice.status,
    error: nextPresentation.voice.error,
  }
}

export function canReplayProductPresentationVoice(presentation: ReplyPresentation): boolean {
  return (
    presentation.voice.status === 'ready' &&
    isRealProductTTSProvider(presentation.voice.provider) &&
    (presentation.voice.visemes?.length ?? 0) > 0 &&
    Boolean(presentation.voice.audioBlobId || presentation.voice.audioUrl)
  )
}

export function canSynthesizeProductPresentationVoice(
  presentation: ReplyPresentation,
  ttsMode: 'real' | 'skipped',
): boolean {
  return (
    ttsMode === 'real' &&
    (
      presentation.voice.status !== 'ready' ||
      !isRealProductTTSProvider(presentation.voice.provider) ||
      (presentation.voice.visemes?.length ?? 0) === 0
    )
  )
}

async function loadReplayAudio(
  audioStore: AudioAssetStore,
  presentation: ReplyPresentation,
): Promise<ReplayAudioInput> {
  try {
    const asset = await audioStore.getByMessageId(presentation.messageId)
    if (asset) {
      return { audioUrl: asset.audioUrl, mimeType: asset.mimeType }
    }
  } catch {
    return { audioUrl: presentation.voice.audioUrl }
  }

  return { audioUrl: presentation.voice.audioUrl }
}

async function playReplayAudio(audioPlayer: AudioPlayer, input: ReplayAudioInput): Promise<AudioPlaybackResult> {
  if (!input.audioUrl) {
    return { status: 'failed', error: 'Cached voice audio missing' }
  }

  try {
    const playback = await audioPlayer.loadAndPlay({ audioUrl: input.audioUrl, mimeType: input.mimeType })
    if (playback.status === 'playing' && !playback.startedAt) {
      return { ...playback, startedAt: nowIsoDate() }
    }
    return playback
  } catch (error) {
    return { status: 'failed', error: toSafeErrorMessage(error) }
  }
}

function toReplayPlayback(playback: AudioPlaybackResult): NonNullable<ReplyPresentation['voice']['playback']> {
  return {
    status: playback.status,
    startedAt: playback.startedAt,
    error: playback.error ? toSafeErrorMessage(playback.error) : undefined,
  }
}

async function saveReplayPlayback(
  storage: StorageAdapter,
  presentation: ReplyPresentation,
  playback: NonNullable<ReplyPresentation['voice']['playback']>,
): Promise<boolean> {
  const saved = await storage.replyPresentations.get(presentation.id)
  if (!saved || saved.messageId !== presentation.messageId) {
    return false
  }

  await storage.replyPresentations.save({
    ...saved,
    voice: {
      ...saved.voice,
      playback,
    },
  })
  return true
}

function scheduleReplayPlaybackSettled(input: {
  ended: Promise<void> | undefined
  live2d: Live2DController
  onPlaybackSettled?: () => void | Promise<void>
  playbackStartedAt?: string
  presentation: ReplyPresentation
  storage: StorageAdapter
}): void {
  if (!input.ended) {
    return
  }

  void input.ended.then(
    async () => {
      await saveReplayPlayback(input.storage, input.presentation, {
        status: 'ended',
        startedAt: input.playbackStartedAt,
        endedAt: nowIsoDate(),
        error: undefined,
      })
      await input.onPlaybackSettled?.()
      await performLive2D(input.live2d, toIdleLive2DPlan(input.presentation))
    },
    async (error) => {
      await saveReplayPlayback(input.storage, input.presentation, {
        status: 'failed',
        startedAt: input.playbackStartedAt,
        endedAt: nowIsoDate(),
        error: toSafeErrorMessage(error),
      })
      await input.onPlaybackSettled?.()
      await performLive2D(input.live2d, toIdleLive2DPlan(input.presentation))
    },
  )
}

function nowIsoDate(): string {
  return new Date().toISOString()
}

async function performLive2D(live2d: Live2DController, plan: Live2DPerformancePlan): Promise<void> {
  try {
    await live2d.perform(plan)
  } catch {
    return
  }
}

function toReplayLive2DPlan(presentation: ReplyPresentation): Live2DPerformancePlan {
  return {
    ...presentation.live2d,
    messageId: presentation.messageId,
    speakingMotion: toLocalSpeakingMotion(presentation.live2d.speakingMotion, presentation.live2d.expression),
    mouth: 'audio',
  }
}

function toIdleLive2DPlan(presentation: ReplyPresentation): Live2DPerformancePlan {
  return {
    ...presentation.live2d,
    messageId: presentation.messageId,
    enterMotion: 'idle',
    speakingMotion: 'idle',
    exitMotion: 'idle',
    mouth: 'fallback',
  }
}

function toSynthesisPresentationHints(presentation: ReplyPresentation): SynthesisPresentationHints {
  const emotion = toKnownPresentationEmotion(presentation.live2d.expression)
  if (!emotion) {
    return defaultSynthesisHints
  }

  return {
    emotion,
    voiceStyle: inferVoiceStyleFromEmotion(emotion),
    motionHint: toLocalSpeakingMotion(presentation.live2d.speakingMotion, emotion),
  }
}

function toKnownPresentationEmotion(value: string): ReplyPresentation['live2d']['expression'] | undefined {
  return productShellEmotionValues.includes(value as ReplyPresentation['live2d']['expression'])
    ? value as ReplyPresentation['live2d']['expression']
    : undefined
}

function inferVoiceStyleFromEmotion(expression: ReplyPresentation['live2d']['expression']): string {
  if (expression === 'playful') {
    return 'bright'
  }
  if (expression === 'concerned' || expression === 'sad') {
    return 'soft'
  }

  return expression
}

async function replacePresentationReference(
  storage: StorageAdapter,
  messageId: string,
  presentationId: string,
): Promise<void> {
  const message = await storage.messages.get(messageId)
  if (message) {
    await storage.messages.save({
      ...message,
      presentationId,
    })
  }

  const sessions = await storage.proactiveSessions.list()
  await Promise.all(
    sessions.map(async (session) => {
      const openingMessages = session.openingMessages.map((openingMessage) =>
        openingMessage.id === messageId ? { ...openingMessage, presentationId } : openingMessage,
      )
      const changed = openingMessages.some((openingMessage, index) => openingMessage !== session.openingMessages[index])
      if (!changed) {
        return
      }

      await storage.proactiveSessions.save({
        ...session,
        openingMessages,
      })
    }),
  )
}
