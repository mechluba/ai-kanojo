import 'fake-indexeddb/auto'

import { afterEach, describe, expect, it } from 'vitest'

import { InMemoryAudioAssetStore } from '../../src/presentation/AudioAssetStore'
import { DexieAudioAssetStore } from '../../src/presentation/DexieAudioAssetStore'

const stores: DexieAudioAssetStore[] = []

afterEach(async () => {
  await Promise.all(stores.map((store) => store.deleteDatabase()))
  stores.length = 0
})

describe('DexieAudioAssetStore', () => {
  it('persists audio bytes and visemes across store instances by message id', async () => {
    const databaseName = `galpet-audio-test-${crypto.randomUUID()}`
    const first = new DexieAudioAssetStore({
      databaseName,
      createAudioUrl: ({ messageId }) => `blob:first/${messageId}`,
    })
    stores.push(first)

    await first.save({
      messageId: 'msg_audio_1',
      provider: 'test-tts',
      audioBytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'audio/mpeg',
      durationMs: 900,
      visemes: [
        { t: 0, mouth: 0.1, phoneme: 'a' },
        { t: 200, mouth: 0.8, phoneme: 'o' },
      ],
    })
    first.close()

    const second = new DexieAudioAssetStore({
      databaseName,
      createAudioUrl: ({ messageId }) => `blob:second/${messageId}`,
    })
    stores.push(second)

    const restored = await second.getByMessageId('msg_audio_1')

    expect(restored).toMatchObject({
      id: 'audio_msg_audio_1',
      messageId: 'msg_audio_1',
      provider: 'test-tts',
      mimeType: 'audio/mpeg',
      audioUrl: 'blob:second/msg_audio_1',
      durationMs: 900,
      visemes: [
        { t: 0, mouth: 0.1, phoneme: 'a' },
        { t: 200, mouth: 0.8, phoneme: 'o' },
      ],
    })
    expect(Array.from(restored?.audioBytes ?? [])).toEqual([1, 2, 3, 4])
  })

  it('revokes generated object URLs when the persistent cache is cleared', async () => {
    const revokedUrls: string[] = []
    let urlIndex = 0
    const databaseName = `galpet-audio-test-${crypto.randomUUID()}`
    const store = new DexieAudioAssetStore({
      databaseName,
      createAudioUrl: ({ messageId }) => `blob:dexie/${messageId}/${urlIndex++}`,
      revokeAudioUrl: (audioUrl) => revokedUrls.push(audioUrl),
    })
    stores.push(store)

    await store.save({
      messageId: 'msg_audio_clear_1',
      provider: 'test-tts',
      audioBytes: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/mpeg',
    })
    await store.getByMessageId('msg_audio_clear_1')

    await store.clear()

    expect(revokedUrls).toEqual(['blob:dexie/msg_audio_clear_1/0', 'blob:dexie/msg_audio_clear_1/1'])
  })
})

describe('InMemoryAudioAssetStore', () => {
  it('revokes generated object URLs when cleared', async () => {
    const revokedUrls: string[] = []
    const store = new InMemoryAudioAssetStore({
      createAudioUrl: ({ messageId }) => `blob:memory/${messageId}`,
      revokeAudioUrl: (audioUrl) => revokedUrls.push(audioUrl),
    })

    await store.save({
      messageId: 'msg_audio_memory_clear_1',
      provider: 'test-tts',
      audioBytes: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/mpeg',
    })

    await store.clear()

    expect(revokedUrls).toEqual(['blob:memory/msg_audio_memory_clear_1'])
  })
})
