import Dexie, { type DexieOptions, type Table } from 'dexie'

import {
  cloneAudioAsset,
  createDefaultAudioUrl,
  revokeDefaultAudioUrl,
  type AudioAsset,
  type AudioAssetStore,
  type CreateAudioUrl,
  type RevokeAudioUrl,
  type SaveAudioAssetInput,
} from './AudioAssetStore'

type DexieAudioAssetStoreOptions = {
  databaseName?: string
  indexedDB?: DexieOptions['indexedDB']
  IDBKeyRange?: DexieOptions['IDBKeyRange']
  createAudioUrl?: CreateAudioUrl
  revokeAudioUrl?: RevokeAudioUrl
}

type AudioAssetRecord = Omit<AudioAsset, 'audioUrl'>

class GalPetAudioDatabase extends Dexie {
  audioAssets!: Table<AudioAssetRecord, string>

  constructor(databaseName: string, dependencies: Pick<DexieOptions, 'indexedDB' | 'IDBKeyRange'> = {}) {
    super(databaseName, {
      indexedDB: dependencies.indexedDB,
      IDBKeyRange: dependencies.IDBKeyRange,
    })
    this.version(1).stores({
      audioAssets: 'id, messageId, provider',
    })
  }
}

export class DexieAudioAssetStore implements AudioAssetStore {
  private readonly database: GalPetAudioDatabase
  private readonly createAudioUrl: CreateAudioUrl
  private readonly revokeAudioUrl: RevokeAudioUrl
  private readonly generatedAudioUrls = new Set<string>()

  constructor(options: DexieAudioAssetStoreOptions = {}) {
    this.database = new GalPetAudioDatabase(options.databaseName ?? 'galpet-mvp-audio', {
      indexedDB: options.indexedDB ?? globalThis.indexedDB,
      IDBKeyRange: options.IDBKeyRange ?? globalThis.IDBKeyRange,
    })
    this.createAudioUrl = options.createAudioUrl ?? createDefaultAudioUrl
    this.revokeAudioUrl = options.revokeAudioUrl ?? revokeDefaultAudioUrl
  }

  async getByMessageId(messageId: string): Promise<AudioAsset | undefined> {
    const record = await this.database.audioAssets.where('messageId').equals(messageId).first()
    return record ? this.toAudioAsset(record) : undefined
  }

  async save(input: SaveAudioAssetInput): Promise<AudioAsset> {
    const record: AudioAssetRecord = {
      id: `audio_${input.messageId}`,
      messageId: input.messageId,
      provider: input.provider,
      requestId: input.requestId,
      audioBytes: new Uint8Array(input.audioBytes),
      mimeType: input.mimeType,
      durationMs: input.durationMs,
      visemes: input.visemes?.map((frame) => ({ ...frame })),
    }

    await this.database.audioAssets.put(record)
    return this.toAudioAsset(record)
  }

  async clear(): Promise<void> {
    this.releaseAllAudioUrls()
    await this.database.audioAssets.clear()
  }

  close(): void {
    this.releaseAllAudioUrls()
    this.database.close()
  }

  async deleteDatabase(): Promise<void> {
    this.close()
    await this.database.delete()
  }

  private toAudioAsset(record: AudioAssetRecord): AudioAsset {
    return cloneAudioAsset({
      ...record,
      audioUrl: this.createTrackedAudioUrl(record),
    })
  }

  private createTrackedAudioUrl(record: Pick<AudioAssetRecord, 'messageId' | 'audioBytes' | 'mimeType'>): string {
    const audioUrl = this.createAudioUrl({
      messageId: record.messageId,
      audioBytes: record.audioBytes,
      mimeType: record.mimeType,
    })
    this.generatedAudioUrls.add(audioUrl)
    return audioUrl
  }

  private releaseAllAudioUrls(): void {
    for (const audioUrl of this.generatedAudioUrls) {
      this.revokeAudioUrl(audioUrl)
    }
    this.generatedAudioUrls.clear()
  }
}
