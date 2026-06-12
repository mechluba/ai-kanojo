import { DeepSeekClient } from '../ai/DeepSeekClient'
import { LocalBrain } from '../brain/LocalBrain'
import { ProactiveScheduler } from '../brain/ProactiveScheduler'
import type { Live2DPerformancePlan } from '../live2d/Live2DController'
import { Live2DControllerHub } from '../live2d/Live2DControllerHub'
import { WebPlatformAdapter } from '../platform/WebPlatformAdapter'
import { BrowserAudioPlayer, type AudioPlayer } from '../presentation/AudioPlayer'
import { InMemoryAudioAssetStore, type AudioAssetStore } from '../presentation/AudioAssetStore'
import { DexieAudioAssetStore } from '../presentation/DexieAudioAssetStore'
import { NullTTSAdapter } from '../presentation/NullTTSAdapter'
import { PresentationOrchestrator } from '../presentation/PresentationOrchestrator'
import { VolcengineHttpTTSAdapter } from '../presentation/VolcengineHttpTTSAdapter'
import {
  getAIProviderLabel,
  getDefaultAIBaseUrl,
  isRuntimeAIConfigUsable,
  loadRuntimeConfig,
  summarizeRuntimeConfig,
  type RuntimeConfig,
  type RuntimeConfigSummary,
  type RuntimeEnv,
} from '../runtime/localRuntimeConfig'
import { makeLocalAIProxyBaseUrl, shouldUseLocalAIProxy } from '../runtime/localAIProxy'
import { DexieStorageAdapter } from '../storage/DexieStorageAdapter'
import { InMemoryStorageAdapter } from '../storage/InMemoryStorageAdapter'
import type { StorageAdapter } from '../storage/StorageAdapter'

export type ProductShellRuntime = {
  config: RuntimeConfig
  summary: RuntimeConfigSummary
  brain?: LocalBrain
  storage: StorageAdapter
  audioStore: AudioAssetStore
  audioPlayer: AudioPlayer
  platform: WebPlatformAdapter
  scheduler: ProactiveScheduler
  live2d: Live2DControllerHub
  presentation?: PresentationOrchestrator
  aiMode: 'real' | 'unconfigured'
  ttsMode: 'real' | 'skipped'
  close(): void
}

type ProductShellRuntimeOptions = {
  onLive2DPlan?: (plan: Live2DPerformancePlan) => void
  onPlaybackSettled?: (storage: StorageAdapter) => void | Promise<void>
}

const proactiveIntervalMs = 20 * 60 * 1000

export function createProductShellRuntime(
  env: RuntimeEnv = import.meta.env,
  options: ProductShellRuntimeOptions = {},
): ProductShellRuntime {
  const config = loadRuntimeConfig(env)
  const summary = summarizeRuntimeConfig(config)
  const storage = createStorage()
  const audioStore = createAudioStore()
  const audioPlayer = new BrowserAudioPlayer()
  const live2d = new Live2DControllerHub({ onPerform: options.onLive2DPlan })
  const platform = new WebPlatformAdapter()
  const scheduler = new ProactiveScheduler({ intervalMs: proactiveIntervalMs })
  const tts = createTTSAdapter(config)
  const presentation = new PresentationOrchestrator({
    tts,
    live2d,
    audioStore,
    audioPlayer,
    async onPlaybackSettled(update) {
      const saved = await storage.replyPresentations.get(update.presentationId)
      if (!saved) {
        return false
      }
      await storage.replyPresentations.save({
        ...saved,
        voice: {
          ...saved.voice,
          playback: update.playback,
        },
      })
      await options.onPlaybackSettled?.(storage)
      return true
    },
  })
  const ai = isRuntimeAIConfigUsable(config.ai)
    ? new DeepSeekClient({
        apiKey: config.ai.apiKey,
        model: config.ai.model,
        baseUrl: getRuntimeAIRequestBaseUrl(config, env),
        providerLabel: getAIProviderLabel(config.ai.provider),
      })
    : undefined
  const brain = ai
    ? new LocalBrain({
        storage,
        ai,
        presentation,
        persona: config.persona,
        proactivePolicy: {
          quietHours: config.proactive.quietHours.enabled
            ? {
                enabled: true,
                startHour: config.proactive.quietHours.startHour,
                endHour: config.proactive.quietHours.endHour,
              }
            : { enabled: false },
        },
      })
    : undefined

  return {
    config,
    summary,
    brain,
    storage,
    audioStore,
    audioPlayer,
    platform,
    scheduler,
    live2d,
    presentation,
    aiMode: brain ? 'real' : 'unconfigured',
    ttsMode: summary.tts.configured ? 'real' : 'skipped',
    close() {
      closeResource(audioStore)
      closeResource(storage)
    },
  }
}

function createStorage(): StorageAdapter {
  return hasIndexedDB() ? new DexieStorageAdapter() : new InMemoryStorageAdapter()
}

function createAudioStore(): AudioAssetStore {
  return hasIndexedDB() ? new DexieAudioAssetStore() : new InMemoryAudioAssetStore()
}

function createTTSAdapter(config: RuntimeConfig): VolcengineHttpTTSAdapter | NullTTSAdapter {
  if (!config.tts.appId || !config.tts.token || !config.tts.voiceType) {
    return new NullTTSAdapter()
  }

  return new VolcengineHttpTTSAdapter({
    appId: config.tts.appId,
    token: config.tts.token,
    voiceType: config.tts.voiceType,
    cluster: config.tts.cluster,
    endpoint: config.tts.endpoint || undefined,
  })
}

function getRuntimeAIRequestBaseUrl(config: RuntimeConfig, env: RuntimeEnv): string {
  const baseUrl = config.ai.baseUrl || getDefaultAIBaseUrl(config.ai.provider)
  return shouldUseLocalAIProxy(env) ? makeLocalAIProxyBaseUrl(baseUrl) : baseUrl
}

function hasIndexedDB(): boolean {
  return Boolean(globalThis.indexedDB)
}

function closeResource(resource: unknown): void {
  const close = (resource as { close?: unknown }).close
  if (typeof close === 'function') {
    close.call(resource)
  }
}
