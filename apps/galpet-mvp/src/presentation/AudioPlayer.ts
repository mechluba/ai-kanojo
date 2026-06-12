export type AudioPlaybackInput = {
  audioUrl: string
  mimeType?: string
}

export type AudioPlaybackResult = {
  status: 'playing' | 'blocked' | 'failed' | 'skipped'
  startedAt?: string
  ended?: Promise<void>
  error?: string
}

export type AudioPlayer = {
  loadAndPlay(input: AudioPlaybackInput): Promise<AudioPlaybackResult>
}

type PlayableAudioElement = {
  src: string
  preload: string
  play(): Promise<void> | void
  addEventListener?(type: 'ended' | 'error', listener: () => void, options?: { once?: boolean }): void
  removeEventListener?(type: 'ended' | 'error', listener: () => void): void
}

type BrowserAudioPlayerOptions = {
  createAudioElement?: () => PlayableAudioElement
}

export class BrowserAudioPlayer implements AudioPlayer {
  private readonly createAudioElement: () => PlayableAudioElement

  constructor(options: BrowserAudioPlayerOptions = {}) {
    this.createAudioElement = options.createAudioElement ?? createBrowserAudioElement
  }

  async loadAndPlay(input: AudioPlaybackInput): Promise<AudioPlaybackResult> {
    if (!input.audioUrl) {
      return { status: 'skipped' }
    }

    const audio = this.createAudioElement()
    audio.preload = 'auto'
    audio.src = input.audioUrl

    try {
      await audio.play()
      return { status: 'playing', startedAt: new Date().toISOString(), ended: waitForAudioEnded(audio) }
    } catch (error) {
      return {
        status: isAutoplayBlocked(error) ? 'blocked' : 'failed',
        error: getPlaybackErrorMessage(error),
      }
    }
  }
}

function createBrowserAudioElement(): PlayableAudioElement {
  return document.createElement('audio')
}

function isAutoplayBlocked(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotAllowedError'
}

function getPlaybackErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message
  }
  if (typeof error === 'string') {
    return error
  }
  return 'Audio playback failed'
}

function waitForAudioEnded(audio: PlayableAudioElement): Promise<void> {
  if (!audio.addEventListener) {
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      audio.removeEventListener?.('ended', onEnded)
      audio.removeEventListener?.('error', onError)
    }
    const onEnded = () => {
      cleanup()
      resolve()
    }
    const onError = () => {
      cleanup()
      reject(new Error('Audio playback failed before ending'))
    }

    audio.addEventListener?.('ended', onEnded, { once: true })
    audio.addEventListener?.('error', onError, { once: true })
  })
}
