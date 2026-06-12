import type { VisemeFrame } from '../domain/types'

export type AudioAsset = {
  id: string
  messageId: string
  provider: string
  requestId?: string
  audioBytes: Uint8Array
  mimeType: string
  audioUrl: string
  durationMs?: number
  visemes?: VisemeFrame[]
}

export type SaveAudioAssetInput = {
  messageId: string
  provider: string
  requestId?: string
  audioBytes: Uint8Array
  mimeType: string
  durationMs?: number
  visemes?: VisemeFrame[]
}

export type CreateAudioUrlInput = {
  messageId: string
  audioBytes: Uint8Array
  mimeType: string
}

export type CreateAudioUrl = (input: CreateAudioUrlInput) => string
export type RevokeAudioUrl = (audioUrl: string) => void

export type AudioAssetStore = {
  getByMessageId(messageId: string): Promise<AudioAsset | undefined>
  save(input: SaveAudioAssetInput): Promise<AudioAsset>
  clear(): Promise<void>
  close?(): void
}

type InMemoryAudioAssetStoreOptions = {
  createAudioUrl?: CreateAudioUrl
  revokeAudioUrl?: RevokeAudioUrl
}

export class InMemoryAudioAssetStore implements AudioAssetStore {
  private readonly assets = new Map<string, AudioAsset>()
  private readonly createAudioUrl: CreateAudioUrl
  private readonly revokeAudioUrl: RevokeAudioUrl
  private readonly generatedAudioUrls = new Set<string>()

  constructor(options: InMemoryAudioAssetStoreOptions = {}) {
    this.createAudioUrl = options.createAudioUrl ?? createDefaultAudioUrl
    this.revokeAudioUrl = options.revokeAudioUrl ?? revokeDefaultAudioUrl
  }

  async getByMessageId(messageId: string): Promise<AudioAsset | undefined> {
    const asset = this.assets.get(messageId)
    return asset ? cloneAudioAsset(asset) : undefined
  }

  async save(input: SaveAudioAssetInput): Promise<AudioAsset> {
    const existing = this.assets.get(input.messageId)
    if (existing) {
      this.releaseAudioUrl(existing.audioUrl)
    }
    const audioUrl = this.createAudioUrl({
      messageId: input.messageId,
      audioBytes: input.audioBytes,
      mimeType: input.mimeType,
    })
    this.generatedAudioUrls.add(audioUrl)
    const asset: AudioAsset = {
      id: `audio_${input.messageId}`,
      messageId: input.messageId,
      provider: input.provider,
      requestId: input.requestId,
      audioBytes: new Uint8Array(input.audioBytes),
      mimeType: input.mimeType,
      audioUrl,
      durationMs: input.durationMs,
      visemes: input.visemes?.map((frame) => ({ ...frame })),
    }
    this.assets.set(input.messageId, asset)
    return cloneAudioAsset(asset)
  }

  async clear(): Promise<void> {
    this.releaseAllAudioUrls()
    this.assets.clear()
  }

  close(): void {
    this.releaseAllAudioUrls()
    this.assets.clear()
  }

  private releaseAllAudioUrls(): void {
    for (const audioUrl of this.generatedAudioUrls) {
      this.revokeAudioUrl(audioUrl)
    }
    this.generatedAudioUrls.clear()
  }

  private releaseAudioUrl(audioUrl: string): void {
    if (!this.generatedAudioUrls.delete(audioUrl)) {
      return
    }
    this.revokeAudioUrl(audioUrl)
  }
}

export function cloneAudioAsset(asset: AudioAsset): AudioAsset {
  return {
    ...asset,
    audioBytes: new Uint8Array(asset.audioBytes),
    visemes: asset.visemes?.map((frame) => ({ ...frame })),
  }
}

export function createDefaultAudioUrl(input: CreateAudioUrlInput): string {
  if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const bytes = input.audioBytes
    const audioBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    return URL.createObjectURL(new Blob([audioBuffer], { type: input.mimeType }))
  }

  return `blob:galpet/${input.messageId}`
}

export function revokeDefaultAudioUrl(audioUrl: string): void {
  if (audioUrl.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(audioUrl)
  }
}
