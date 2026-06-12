import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

import { DeepSeekClient } from './ai/DeepSeekClient'
import { MockAIClient } from './ai/MockAIClient'
import { LocalBrain } from './brain/LocalBrain'
import type { ProactiveEngineResult } from './brain/ProactiveEngine'
import { ProactiveScheduler, type ProactiveSchedulerRun } from './brain/ProactiveScheduler'
import { FallbackLive2DController } from './live2d/FallbackLive2DController'
import type { Live2DController, Live2DPerformancePlan } from './live2d/Live2DController'
import { toLocalSpeakingMotion } from './live2d/motionPolicy'
import { InMemoryAudioAssetStore, type AudioAssetStore } from './presentation/AudioAssetStore'
import { BrowserAudioPlayer, type AudioPlaybackResult, type AudioPlayer } from './presentation/AudioPlayer'
import { DexieAudioAssetStore } from './presentation/DexieAudioAssetStore'
import { NullTTSAdapter } from './presentation/NullTTSAdapter'
import { PresentationOrchestrator } from './presentation/PresentationOrchestrator'
import { VolcengineHttpTTSAdapter } from './presentation/VolcengineHttpTTSAdapter'
import { toSafeErrorMessage } from './domain/errorText'
import { WebPlatformAdapter } from './platform/WebPlatformAdapter'
import {
  clearLocalRuntimeConfig,
  getAIProviderLabel,
  getDefaultAIBaseUrl,
  getDefaultAIModel,
  isRuntimeAIConfigUsable,
  loadRuntimeConfig,
  maskSecret,
  saveLocalRuntimeConfig,
  summarizeRuntimeConfig,
  type LocalRuntimeConfigInput,
  type RuntimeConfig,
} from './runtime/localRuntimeConfig'
import { DexieStorageAdapter } from './storage/DexieStorageAdapter'
import { InMemoryStorageAdapter } from './storage/InMemoryStorageAdapter'
import type { StorageAdapter } from './storage/StorageAdapter'
import type {
  FeedPost,
  HerDayEvent,
  HeroinePersona,
  Memory,
  Message,
  PromptLog,
  ProactiveCandidate,
  ProactiveDecisionDiagnostics,
  ProactiveDecisionLog,
  ProactiveSession,
  RelationshipState,
  ReplyPresentation,
} from './domain/types'

type Runtime = {
  brain: LocalBrain
  storage: StorageAdapter
  aiMode: 'real' | 'development-mock'
  ttsMode: 'real' | 'null'
  config: RuntimeConfig
  audioStore: AudioAssetStore
  audioPlayer: AudioPlayer
  live2d: Live2DController
  presentation: PresentationOrchestrator
}

type RuntimeOptions = {
  onLive2DPlan?: (plan: Live2DPerformancePlan) => void
  onPlaybackSettled?: (storage: StorageAdapter) => void | Promise<void>
}

type Snapshot = {
  messages: Message[]
  memories: Memory[]
  events: HerDayEvent[]
  candidates: ProactiveCandidate[]
  sessions: ProactiveSession[]
  feedPosts: FeedPost[]
  presentations: ReplyPresentation[]
  promptLogs: PromptLog[]
  proactiveDecisionLogs: ProactiveDecisionLog[]
  relationship?: RelationshipState
  tick?: ProactiveEngineResult
}

type SchedulerView = {
  status: 'scheduled' | 'ran' | 'skipped' | 'paused' | 'error'
  detail: string
}

type ConnectionCheckView = {
  status: 'idle' | 'checking' | 'ok' | 'missing' | 'error'
  detail: string
}

type ConnectionCheckSection = 'ai' | 'tts'

type MediaPreview = ProactiveSession['media'][number]

type RuntimeEvidenceItem = {
  id: string
  label: string
  detail: string
  tone: 'ok' | 'waiting' | 'error'
}

const developmentTickNow = '2026-06-09T16:55:00.000Z'
const schedulerStartupDelayMs = 10_000
const schedulerIntervalMs = 15 * 60 * 1000

function App() {
  const [runtimeConfig, setRuntimeConfig] = useState(() => loadRuntimeConfig(import.meta.env))
  const [live2dPlan, setLive2DPlan] = useState<Live2DPerformancePlan | undefined>()
  const currentStorageRef = useRef<StorageAdapter | null>(null)
  const appMountedRef = useRef(true)
  const handleLive2DPlan = useCallback((plan: Live2DPerformancePlan) => {
    setLive2DPlan(plan)
  }, [])
  const handlePlaybackSettled = useCallback((storage: StorageAdapter) => {
    if (currentStorageRef.current && storage !== currentStorageRef.current) {
      return
    }
    void readSnapshot(storage).then(setSnapshot)
  }, [])
  const runtime = useMemo(
    () => createRuntime(runtimeConfig, { onLive2DPlan: handleLive2DPlan, onPlaybackSettled: handlePlaybackSettled }),
    [handleLive2DPlan, handlePlaybackSettled, runtimeConfig],
  )
  const platform = useMemo(() => new WebPlatformAdapter(), [])
  const scheduler = useMemo(() => new ProactiveScheduler({ intervalMs: schedulerIntervalMs }), [])
  const [settingsDraft, setSettingsDraft] = useState<LocalRuntimeConfigInput>(() => toSettingsDraft(runtimeConfig))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [schedulerRunning, setSchedulerRunning] = useState(false)
  const schedulerRunningRef = useRef(false)
  const [schedulerEnabled, setSchedulerEnabled] = useState(true)
  const [schedulerView, setSchedulerView] = useState<SchedulerView>({
    status: 'scheduled',
    detail: `startup in ${schedulerStartupDelayMs / 1000}s`,
  })
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot())
  const [activeMedia, setActiveMedia] = useState<MediaPreview | null>(null)
  const [connectionChecks, setConnectionChecks] = useState(() => ({
    ai: idleConnectionCheck(),
    tts: idleConnectionCheck(),
  }))
  const [connectionCheckInFlightCount, setConnectionCheckInFlightCount] = useState(0)
  const connectionCheckInFlightCountRef = useRef(0)
  const connectionCheckRunningRef = useRef(false)
  const connectionCheckVersions = useRef({ ai: 0, tts: 0 })
  const schedulerAutoAllowed = runtime.aiMode === 'real'
  const visibleSchedulerView: SchedulerView = !schedulerAutoAllowed
    ? { status: 'paused', detail: 'development mock' }
    : schedulerEnabled
    ? schedulerView
    : { status: 'paused', detail: 'paused' }
  const connectionCheckRunning =
    connectionCheckInFlightCount > 0 || connectionChecks.ai.status === 'checking' || connectionChecks.tts.status === 'checking'
  const productActionDisabled = busy || schedulerRunning || connectionCheckRunning
  const runtimeConfigMutationDisabled = busy || schedulerRunning || connectionCheckRunning
  const localProductResetDisabled = busy || schedulerRunning || connectionCheckRunning

  useEffect(() => {
    busyRef.current = busy
  }, [busy])

  useEffect(() => {
    connectionCheckRunningRef.current = connectionCheckRunning
  }, [connectionCheckRunning])

  useEffect(() => {
    return () => {
      appMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    currentStorageRef.current = runtime.storage
    return () => {
      if (currentStorageRef.current === runtime.storage) {
        currentStorageRef.current = null
      }
      closeRuntimeResources(runtime)
    }
  }, [runtime])

  async function clearLocalProductState() {
    await Promise.all([
      runtime.storage.messages.clear(),
      runtime.storage.memories.clear(),
      runtime.storage.relationship.clear(),
      runtime.storage.herDayEvents.clear(),
      runtime.storage.proactiveCandidates.clear(),
      runtime.storage.proactiveDecisionLogs.clear(),
      runtime.storage.proactiveSessions.clear(),
      runtime.storage.feedPosts.clear(),
      runtime.storage.replyPresentations.clear(),
      runtime.storage.promptLogs.clear(),
      runtime.audioStore.clear(),
    ])
  }

  function isProductActionBlocked() {
    return productActionDisabled || busyRef.current || schedulerRunningRef.current || connectionCheckRunningRef.current
  }

  function isRuntimeConfigMutationBlocked() {
    return runtimeConfigMutationDisabled || busyRef.current || schedulerRunningRef.current || connectionCheckRunningRef.current
  }

  function beginProductAction() {
    if (isProductActionBlocked()) {
      return undefined
    }

    busyRef.current = true
    setBusy(true)

    return () => {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function resetLocalState() {
    if (
      busy ||
      busyRef.current ||
      schedulerRunning ||
      schedulerRunningRef.current ||
      connectionCheckRunning ||
      connectionCheckRunningRef.current
    ) {
      return
    }

    busyRef.current = true
    setBusy(true)
    try {
      await clearLocalProductState()
      scheduler.reset()
      setSnapshot(emptySnapshot())
      setActiveMedia(null)
      setLive2DPlan(undefined)
      setSchedulerView({
        status: 'scheduled',
        detail: `startup in ${schedulerStartupDelayMs / 1000}s`,
      })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const refresh = useCallback(async (nextTick?: ProactiveEngineResult) => {
    setSnapshot(await readSnapshot(runtime.storage, nextTick))
  }, [runtime.storage])

  useEffect(() => {
    let cancelled = false

    async function restorePersistedState() {
      try {
        const restoredSnapshot = await readSnapshot(runtime.storage)
        if (!cancelled) {
          const lastSchedulerDecision = selectLatestProactiveDecisionLog(restoredSnapshot.proactiveDecisionLogs)
          if (lastSchedulerDecision) {
            scheduler.hydrateLastRunAt(lastSchedulerDecision.createdAt)
            setSchedulerView(toSchedulerSnapshotView(scheduler.getSnapshot(getRuntimeNow(runtime))))
          }
          setSnapshot(restoredSnapshot)
        }
      } catch (error) {
        if (!cancelled) {
          setSchedulerView({
            status: 'error',
            detail: error instanceof Error ? error.message : 'restore error',
          })
        }
      }
    }

    void restorePersistedState()

    return () => {
      cancelled = true
    }
  }, [runtime, scheduler])

  useEffect(() => {
    if (!schedulerEnabled || !schedulerAutoAllowed) {
      return
    }

    let cancelled = false
    async function runScheduledTick(trigger: 'startup' | 'interval') {
      if (busyRef.current || connectionCheckRunningRef.current) {
        setSchedulerView({ status: 'skipped', detail: 'busy' })
        return
      }

      const now = getRuntimeNow(runtime)
      schedulerRunningRef.current = true
      setSchedulerRunning(true)
      try {
        const run = await scheduler.runDue({
          now,
          trigger,
          tick: (dueNow) => runtime.brain.tick({ now: dueNow }),
        })
        if (cancelled) {
          return
        }

        setSchedulerView(toSchedulerView(run))
        if (run.status === 'ran') {
          await refresh(run.result)
        }
      } catch (error) {
        if (!cancelled) {
          setSchedulerView({
            status: 'error',
            detail: error instanceof Error ? error.message : 'scheduler error',
          })
        }
      } finally {
        const stillInFlight = scheduler.getSnapshot(getRuntimeNow(runtime)).inFlight
        schedulerRunningRef.current = stillInFlight
        if (appMountedRef.current) {
          setSchedulerRunning(stillInFlight)
        }
      }
    }

    const startupTimer = window.setTimeout(() => {
      void runScheduledTick('startup')
    }, schedulerStartupDelayMs)
    const intervalTimer = window.setInterval(() => {
      void runScheduledTick('interval')
    }, schedulerIntervalMs)

    return () => {
      cancelled = true
      window.clearTimeout(startupTimer)
      window.clearInterval(intervalTimer)
    }
  }, [refresh, runtime, scheduler, schedulerEnabled, schedulerAutoAllowed])

  async function sendMessage() {
    const text = input.trim()
    if (!text) {
      return
    }

    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    setInput('')
    try {
      const now = getRuntimeNow(runtime)
      if (activeProactiveSession) {
        await runtime.brain.receiveProactiveMessage({
          sessionId: activeProactiveSession.id,
          text,
          now,
        })
      } else {
        await runtime.brain.receiveUserMessage({
          text,
          now,
        })
      }
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function runTick() {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      const now = getRuntimeNow(runtime)
      const tick = await runtime.brain.tick({
        now,
      })
      scheduler.hydrateLastRunAt(now)
      setSchedulerView(toSchedulerSnapshotView(scheduler.getSnapshot(now)))
      await refresh(tick)
    } finally {
      finishProductAction()
    }
  }

  async function openCandidate(candidateId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.openProactiveCandidate({
        candidateId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } catch {
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function dismissCandidate(candidateId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.dismissProactiveCandidate({
        candidateId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function dismissDayEvent(eventId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.dismissHerDayEvent({
        eventId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function chooseProactiveChoice(sessionId: string, choiceId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.chooseProactiveChoice({
        sessionId,
        choiceId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function endProactiveSession(sessionId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.endProactiveSession({
        sessionId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function publishFeed(eventId?: string) {
    const event = eventId ? snapshot.events.find((item) => item.id === eventId) : publishableFeedEvent
    if (!event) {
      return
    }

    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.publishFeedFromEvent({
        eventId: event.id,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } catch {
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function likeFeedPost(feedPostId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.likeFeedPost({
        feedPostId,
        now: getRuntimeNow(runtime),
      })
      await refresh(snapshot.tick)
    } catch {
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  async function forgetMemory(memoryId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.forgetMemory({ memoryId })
      await refresh(snapshot.tick)
    } finally {
      finishProductAction()
    }
  }

  function setConnectionCheck(section: ConnectionCheckSection, view: ConnectionCheckView) {
    connectionCheckVersions.current[section] += 1
    const version = connectionCheckVersions.current[section]
    setConnectionChecks((current) => ({
      ...current,
      [section]: view,
    }))
    return version
  }

  function resetConnectionCheck(section: ConnectionCheckSection) {
    setConnectionCheck(section, idleConnectionCheck())
  }

  function resetAllConnectionChecks() {
    connectionCheckVersions.current.ai += 1
    connectionCheckVersions.current.tts += 1
    setConnectionChecks({
      ai: idleConnectionCheck(),
      tts: idleConnectionCheck(),
    })
  }

  function isConnectionCheckCurrent(section: ConnectionCheckSection, version: number) {
    return connectionCheckVersions.current[section] === version
  }

  function beginConnectionCheckRequest() {
    connectionCheckInFlightCountRef.current += 1
    connectionCheckRunningRef.current = true
    setConnectionCheckInFlightCount(connectionCheckInFlightCountRef.current)

    return () => {
      connectionCheckInFlightCountRef.current = Math.max(0, connectionCheckInFlightCountRef.current - 1)
      connectionCheckRunningRef.current =
        connectionCheckInFlightCountRef.current > 0 || connectionChecks.ai.status === 'checking' || connectionChecks.tts.status === 'checking'
      setConnectionCheckInFlightCount(connectionCheckInFlightCountRef.current)
    }
  }

  function updateSettingsDraft(section: ConnectionCheckSection, field: string, value: string) {
    setSettingsDraft((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [field]: value,
      },
    }))
    resetConnectionCheck(section)
  }

  function updatePersonaDraft(field: keyof HeroinePersona, value: string) {
    setSettingsDraft((current) => ({
      ...current,
      persona: {
        ...(current.persona ?? {}),
        [field]: value,
      },
    }))
  }

  function updateQuietHours(field: 'enabled' | 'startHour' | 'endHour', value: boolean | string) {
    setSettingsDraft((current) => ({
      ...current,
      proactive: {
        ...current.proactive,
        quietHours: {
          ...current.proactive.quietHours,
          [field]: field === 'enabled' ? Boolean(value) : Number(value),
        },
      },
    }))
  }

  function updateAIProvider(value: string) {
    const provider = value === 'ark' || value === 'custom' ? value : 'deepseek'
    setSettingsDraft((current) => {
      const currentProvider = current.ai.provider ?? 'deepseek'
      const currentModel = current.ai.model ?? ''
      const inheritedDefaultModel = currentModel === getDefaultAIModel(currentProvider)
      return {
        ...current,
        ai: {
          ...current.ai,
          provider,
          model: !currentModel || inheritedDefaultModel ? getDefaultAIModel(provider) : currentModel,
        },
      }
    })
    resetConnectionCheck('ai')
  }

  function saveSettings() {
    if (isRuntimeConfigMutationBlocked()) {
      return
    }
    saveLocalRuntimeConfig(settingsDraft)
    const nextConfig = loadRuntimeConfig(import.meta.env)
    setLive2DPlan(undefined)
    setRuntimeConfig(nextConfig)
    setSettingsDraft(toSettingsDraft(nextConfig))
    resetAllConnectionChecks()
  }

  function clearSettings() {
    if (isRuntimeConfigMutationBlocked()) {
      return
    }
    clearLocalRuntimeConfig()
    const nextConfig = loadRuntimeConfig(import.meta.env)
    setLive2DPlan(undefined)
    setRuntimeConfig(nextConfig)
    setSettingsDraft({
      ai: {
        provider: nextConfig.ai.provider,
        apiKey: '',
        model: nextConfig.ai.model,
        baseUrl: nextConfig.ai.baseUrl,
      },
      tts: { appId: '', token: '', voiceType: '', cluster: nextConfig.tts.cluster, endpoint: nextConfig.tts.endpoint },
      proactive: { quietHours: { ...nextConfig.proactive.quietHours } },
      persona: { ...nextConfig.persona },
    })
    resetAllConnectionChecks()
  }

  async function checkAIConnection() {
    if (isRuntimeConfigMutationBlocked()) {
      return
    }

    const apiKey = settingsDraft.ai.apiKey.trim()
    const model = settingsDraft.ai.model?.trim() ?? ''
    const baseUrl = settingsDraft.ai.baseUrl?.trim() ?? ''
    const provider = settingsDraft.ai.provider ?? 'deepseek'
    if (!apiKey) {
      setConnectionCheck('ai', { status: 'missing', detail: '请先填写 AI API Key' })
      return
    }
    if (!model) {
      setConnectionCheck('ai', { status: 'missing', detail: '请先填写 AI Model' })
      return
    }
    if (provider === 'custom' && !baseUrl) {
      setConnectionCheck('ai', { status: 'missing', detail: '请先填写 AI Base URL' })
      return
    }

    const checkVersion = setConnectionCheck('ai', { status: 'checking', detail: 'AI 连接测试中' })
    const finishConnectionCheckRequest = beginConnectionCheckRequest()
    try {
      const client = new DeepSeekClient({
        apiKey,
        model,
        baseUrl: baseUrl || getDefaultAIBaseUrl(provider),
        providerLabel: getAIProviderLabel(provider),
        maxRetries: 0,
        timeoutMs: 15_000,
      })
      await client.generateReply({
        systemPrompt:
          'You are a GalPet runtime connection checker. Return JSON only and match the requested schema exactly.',
        messages: [
          {
            role: 'user',
            content:
              'Return {"text":"ok","emotion":"smile","voiceStyle":"soft","motionHint":"idle","relationshipDeltaSuggestion":{},"memoryCandidateHints":[]}.',
          },
        ],
      })
      if (!isConnectionCheckCurrent('ai', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({
        ...current,
        ai: { status: 'ok', detail: 'AI 连接可用' },
      }))
    } catch (error) {
      if (!isConnectionCheckCurrent('ai', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({
        ...current,
        ai: { status: 'error', detail: toSafeErrorMessage(error) },
      }))
    } finally {
      finishConnectionCheckRequest()
    }
  }

  async function checkTTSConnection() {
    if (isRuntimeConfigMutationBlocked()) {
      return
    }

    const appId = settingsDraft.tts.appId.trim()
    const token = settingsDraft.tts.token.trim()
    const voiceType = settingsDraft.tts.voiceType.trim()
    const cluster = settingsDraft.tts.cluster?.trim() || runtimeConfig.tts.cluster
    const endpoint = settingsDraft.tts.endpoint?.trim() ?? ''
    if (!appId || !token || !voiceType) {
      setConnectionCheck('tts', { status: 'missing', detail: '请先填写完整 TTS App ID、Token 和 Voice Type' })
      return
    }

    const checkVersion = setConnectionCheck('tts', { status: 'checking', detail: 'TTS 连接测试中' })
    const finishConnectionCheckRequest = beginConnectionCheckRequest()
    try {
      const adapter = new VolcengineHttpTTSAdapter({
        appId,
        token,
        voiceType,
        cluster,
        endpoint: endpoint || undefined,
        maxRetries: 0,
        timeoutMs: 15_000,
      })
      const result = await adapter.synthesize({
        messageId: 'settings_tts_probe',
        text: '你好，连接测试。',
        voiceStyle: 'probe',
      })
      if (result.status === 'ready') {
        if (!isConnectionCheckCurrent('tts', checkVersion)) {
          return
        }
        setConnectionChecks((current) => ({
          ...current,
          tts: { status: 'ok', detail: 'TTS 连接可用' },
        }))
        return
      }

      if (!isConnectionCheckCurrent('tts', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({
        ...current,
        tts: { status: 'error', detail: result.error ? toSafeErrorMessage(result.error) : 'TTS did not return audio' },
      }))
    } catch (error) {
      if (!isConnectionCheckCurrent('tts', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({
        ...current,
        tts: { status: 'error', detail: toSafeErrorMessage(error) },
      }))
    } finally {
      finishConnectionCheckRequest()
    }
  }

  async function replayPresentation(presentationId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    const storage = runtime.storage
    try {
      const presentation = await storage.replyPresentations.get(presentationId)
      if (!presentation || !canReplayPresentation(presentation)) {
        return
      }

      const cachedAudio = await loadReplayAudio(runtime.audioStore, presentation)
      if (!cachedAudio.audioUrl) {
        await saveReplayPlayback(storage, presentation, {
          status: 'failed',
          error: 'Cached voice audio missing',
        })
        await refreshCurrentStorageSnapshot(storage)
        return
      }

      await performLive2D(runtime.live2d, toReplayLive2DPlan(presentation))
      const playback = await playReplayAudio(runtime.audioPlayer, cachedAudio)
      await saveReplayPlayback(storage, presentation, toReplayPlayback(playback))
      await refreshCurrentStorageSnapshot(storage)

      if (playback.status === 'playing') {
        scheduleReplayPlaybackSettled(storage, runtime.live2d, presentation, playback.ended)
      } else {
        await performLive2D(runtime.live2d, toIdleLive2DPlan(presentation))
      }
    } finally {
      finishProductAction()
    }
  }

  async function synthesizePresentationVoice(presentationId: string) {
    const finishProductAction = beginProductAction()
    if (!finishProductAction) {
      return
    }

    const storage = runtime.storage
    try {
      const presentation = await storage.replyPresentations.get(presentationId)
      if (!presentation || !canSynthesizePresentationVoice(presentation, runtime)) {
        return
      }

      const nextPresentation = await runtime.presentation.prepare({
        messageId: presentation.messageId,
        text: presentation.text,
        emotion: presentation.live2d.expression,
        voiceStyle: inferVoiceStyleFromPresentation(presentation),
        motionHint: presentation.live2d.speakingMotion,
      })
      await storage.replyPresentations.save(nextPresentation)
      await replacePresentationReference(storage, presentation.messageId, nextPresentation.id)
      await refreshCurrentStorageSnapshot(storage)
    } finally {
      finishProductAction()
    }
  }

  async function refreshCurrentStorageSnapshot(storage: StorageAdapter) {
    if (currentStorageRef.current !== storage || !appMountedRef.current) {
      return
    }

    setSnapshot(await readSnapshot(storage))
  }

  function scheduleReplayPlaybackSettled(
    storage: StorageAdapter,
    live2d: Live2DController,
    presentation: ReplyPresentation,
    ended: Promise<void> | undefined,
  ) {
    if (!ended) {
      return
    }

    void ended.then(
      async () => {
        const saved = await saveReplayPlayback(storage, presentation, { status: 'ended' })
        if (!saved || currentStorageRef.current !== storage) {
          return
        }
        await performLive2D(live2d, toIdleLive2DPlan(presentation))
        await refreshCurrentStorageSnapshot(storage)
      },
      async (error) => {
        const saved = await saveReplayPlayback(storage, presentation, {
          status: 'failed',
          error: toSafeErrorMessage(error),
        })
        if (!saved || currentStorageRef.current !== storage) {
          return
        }
        await performLive2D(live2d, toIdleLive2DPlan(presentation))
        await refreshCurrentStorageSnapshot(storage)
      },
    )
  }

  const lastPresentation = selectLatestPresentation(snapshot.messages, snapshot.presentations)
  const currentLive2DPlan = live2dPlan ?? toLive2DPlanFromPresentation(lastPresentation)
  const lastPromptLog = selectLatestPromptLog(snapshot.promptLogs)
  const recentPromptLogs = selectRecentPromptLogs(snapshot.promptLogs)
  const runtimeEvidenceItems = buildRuntimeEvidence(snapshot.promptLogs, snapshot.presentations, lastPresentation)
  const lastDecisionLog = selectLatestProactiveDecisionLog(snapshot.proactiveDecisionLogs)
  const inAppPrompt = platform.selectInAppPrompt({
    candidates: snapshot.candidates,
    events: snapshot.events,
    heroineName: runtime.config.persona.name,
  })
  const promptCandidate = inAppPrompt
    ? snapshot.candidates.find((candidate) => candidate.id === inAppPrompt.candidateId)
    : undefined
  const currentTickBestCandidate = selectCurrentTickBestCandidate(snapshot.tick?.bestCandidate, snapshot.candidates)
  const tickBestCandidateIsStale = Boolean(snapshot.tick?.bestCandidate && !currentTickBestCandidate)
  const bestCandidate = currentTickBestCandidate ?? promptCandidate
  const bestCandidateWhy = tickBestCandidateIsStale ? undefined : inAppPrompt?.explanation ?? bestCandidate?.why
  const currentDecisionDiagnostics = tickBestCandidateIsStale ? undefined : snapshot.tick?.diagnostics ?? lastDecisionLog?.diagnostics
  const currentProactiveReason = tickBestCandidateIsStale
    ? undefined
    : currentDecisionDiagnostics?.reason ?? snapshot.tick?.reason ?? lastDecisionLog?.reason
  const eventTitles = new Map(snapshot.events.map((event) => [event.id, event.title]))
  const eventsById = new Map(snapshot.events.map((event) => [event.id, event]))
  const messagesById = new Map(snapshot.messages.map((message) => [message.id, message]))
  const memoriesById = new Map(snapshot.memories.map((memory) => [memory.id, memory]))
  const presentationsById = new Map(snapshot.presentations.map((presentation) => [presentation.id, presentation]))
  const runtimeNow = getRuntimeNow(runtime)
  const runtimeSummary = summarizeRuntimeConfig(runtime.config)
  const publishableFeedEvent = selectPublishableFeedEvent(snapshot.events, runtimeNow)
  const activeProactiveSession = selectActiveProactiveSession(snapshot.sessions)
  const activeComposerEventTitle = activeProactiveSession
    ? eventTitles.get(activeProactiveSession.eventId) ?? activeProactiveSession.eventId
    : undefined

  return (
    <main className="app-shell">
      <section className="stage-band" aria-label="GalPet stage">
        <div className="status-row">
          <span className={runtime.aiMode === 'real' ? 'status real' : 'status mock'}>
            {runtime.aiMode === 'real'
              ? `${formatConfigSourceLabel(runtime.config.sources.ai)} AI 配置（${getAIProviderLabel(runtime.config.ai.provider)}）：${maskSecret(runtime.config.ai.apiKey)}`
              : '未配置真实 AI：开发模拟'}
          </span>
          <span className={runtime.ttsMode === 'real' ? 'status real' : 'status mock'}>
            {runtime.ttsMode === 'real'
              ? `${formatConfigSourceLabel(runtime.config.sources.tts)} TTS 配置：${maskSecret(runtime.config.tts.token)}`
              : '未配置真实 TTS：voice: skipped'}
          </span>
        </div>
        <dl className="runtime-summary" aria-label="Runtime summary">
          <div>
            <dt>AI</dt>
            <dd>{`${runtimeSummary.ai.providerLabel} / ${runtimeSummary.ai.model || 'missing model'} / ${formatConfigSourceLabel(runtimeSummary.ai.source)}`}</dd>
          </div>
          <div>
            <dt>AI Base URL</dt>
            <dd>{runtimeSummary.ai.baseUrl || getDefaultAIBaseUrl(runtimeSummary.ai.provider) || 'missing endpoint'}</dd>
          </div>
          <div>
            <dt>TTS</dt>
            <dd>{`${runtimeSummary.tts.configured ? 'ready' : 'missing'} / ${formatConfigSourceLabel(runtimeSummary.tts.source)} / ${runtimeSummary.tts.cluster}`}</dd>
          </div>
          <div>
            <dt>TTS Endpoint</dt>
            <dd>{runtimeSummary.tts.endpoint || 'default endpoint'}</dd>
          </div>
          <div>
            <dt>静默时段</dt>
            <dd>{`${formatQuietHoursSummary(runtimeSummary.proactive.quietHours)} / ${formatConfigSourceLabel(runtimeSummary.proactive.source)}`}</dd>
          </div>
          <div>
            <dt>人格</dt>
            <dd>{`${runtimeSummary.persona.name} / ${formatConfigSourceLabel(runtimeSummary.persona.source)}`}</dd>
          </div>
        </dl>
        {runtime.config.warnings.length > 0 ? (
          <div className="config-warning" role="status">
            {runtime.config.warnings.map((warning) => warning.detail).join('；')}
          </div>
        ) : null}

        {inAppPrompt ? (
          <section className="lockscreen-notification" aria-label="App 内通知">
            <div className="notification-meta">
              <strong>{inAppPrompt.heroineName}</strong>
              <span>{inAppPrompt.status}</span>
            </div>
            <p>{inAppPrompt.body}</p>
            <div className="notification-foot">
              <span>{inAppPrompt.title}</span>
              <span>{inAppPrompt.reason}</span>
              <button
                type="button"
                onClick={() => openCandidate(inAppPrompt.deepLink.candidateId)}
                disabled={productActionDisabled || !inAppPrompt.canOpen}
              >
                打开通知
              </button>
              {inAppPrompt.canDismiss ? (
                <button type="button" onClick={() => dismissCandidate(inAppPrompt.deepLink.candidateId)} disabled={productActionDisabled}>
                  忽略通知
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className="stage-grid">
          <div className="heroine-stage" aria-label="Live2D fallback stage">
            <div className="portrait-shell">
              <div className="portrait-head"></div>
              <div className="portrait-body"></div>
            </div>
            <div className="stage-caption">
              <strong>{runtime.config.persona.name}</strong>
              <span>{currentLive2DPlan ? `${currentLive2DPlan.expression} / ${currentLive2DPlan.speakingMotion}` : 'idle'}</span>
            </div>
          </div>

          <section className="debug-surface" aria-label="Debug">
            <h1>GalPet Core Loop</h1>
            <dl>
              <div>
                <dt>active event</dt>
                <dd>{bestCandidate ? eventTitles.get(bestCandidate.eventId) ?? bestCandidate.eventId : 'none'}</dd>
              </div>
              <div>
                <dt>reason</dt>
                <dd>{bestCandidate?.reason ?? snapshot.tick?.reason ?? lastDecisionLog?.reason ?? 'waiting'}</dd>
              </div>
              <div>
                <dt>why now</dt>
                <dd>{bestCandidateWhy?.scoreFormula ?? currentDecisionDiagnostics?.summary ?? 'waiting'}</dd>
              </div>
              <div>
                <dt>score factors</dt>
                <dd>{bestCandidateWhy ? formatScoreFactors(bestCandidateWhy) : formatDiagnostics(currentDecisionDiagnostics)}</dd>
              </div>
              <div>
                <dt>relationship</dt>
                <dd>{formatRelationship(snapshot.relationship)}</dd>
              </div>
              <div>
                <dt>presentation</dt>
                <dd>{lastPresentation ? `${lastPresentation.live2d.speakingMotion} / ${lastPresentation.voice.status}` : 'none'}</dd>
              </div>
              <div>
                <dt>live2d current</dt>
                <dd>{currentLive2DPlan ? `${currentLive2DPlan.speakingMotion} / ${currentLive2DPlan.mouth}` : 'idle'}</dd>
              </div>
              {lastPresentation?.voice.playback ? (
                <div>
                  <dt>audio playback</dt>
                  <dd>{formatVoicePlayback(lastPresentation.voice.playback)}</dd>
                </div>
              ) : null}
              {lastPresentation?.voice.error ? (
                <div>
                  <dt>voice error</dt>
                  <dd>{lastPresentation.voice.error}</dd>
                </div>
              ) : null}
              <div>
                <dt>prompt</dt>
                <dd>{lastPromptLog ? `${lastPromptLog.kind} ${lastPromptLog.status}` : 'none'}</dd>
              </div>
              {lastPromptLog?.requestId ? (
                <div>
                  <dt>request id</dt>
                  <dd>{lastPromptLog.requestId}</dd>
                </div>
              ) : null}
              <div>
                <dt>scheduler</dt>
                <dd>{`${visibleSchedulerView.status} ${visibleSchedulerView.detail}`}</dd>
              </div>
              {lastPromptLog?.status === 'error' ? (
                <div>
                  <dt>error</dt>
                  <dd>{lastPromptLog.error}</dd>
                </div>
              ) : null}
            </dl>
            <button type="button" onClick={runTick} disabled={productActionDisabled}>
              开发 tick
            </button>
            <button
              type="button"
              onClick={() => setSchedulerEnabled((enabled) => !enabled)}
              disabled={!schedulerAutoAllowed}
            >
              {schedulerEnabled ? '暂停自动调度' : '开启自动调度'}
            </button>
            <ol aria-label="Prompt logs" className="prompt-log-list">
              {recentPromptLogs.length === 0 ? (
                <li>none</li>
              ) : (
                recentPromptLogs.map((log) => (
                  <li className={log.status} key={log.id}>
                    <span>{`${log.kind} ${log.status}`}</span>
                    <time dateTime={log.startedAt}>{formatPromptLogTime(log.startedAt)}</time>
                    {log.requestId ? <small>{`req ${log.requestId}`}</small> : null}
                    {log.durationMs !== undefined ? <small>{formatPromptLogDuration(log.durationMs)}</small> : null}
                    {log.error ? <small>{log.error}</small> : null}
                  </li>
                ))
              )}
            </ol>
          </section>
        </div>
      </section>

      <section className="work-band">
        <section className="conversation" aria-label="Conversation">
          <div className="messages">
            {snapshot.messages.length === 0 ? (
              <p className="empty">还没有消息。发一句话，她会走完整个 AI 回复、记忆、关系和表现管线。</p>
            ) : (
              snapshot.messages.map((message) => {
                const relatedMemories = (message.relatedMemoryIds ?? [])
                  .map((memoryId) => memoriesById.get(memoryId))
                  .filter((memory): memory is Memory => Boolean(memory))
                const presentation = message.presentationId ? presentationsById.get(message.presentationId) : undefined
                return (
                  <article className={`message ${message.role}`} key={message.id}>
                    <span>{formatMessageSpeaker(message, runtime.config.persona.name)}</span>
                    <p>{message.text}</p>
                    {presentation ? (
                      <div className="message-presentation-links">
                        <span>{formatPresentationVoice(presentation)}</span>
                        <span>{formatPresentationLive2D(presentation)}</span>
                        <span>{formatPresentationMouth(presentation)}</span>
                        {canReplayPresentation(presentation) ? (
                          <button type="button" onClick={() => replayPresentation(presentation.id)} disabled={productActionDisabled}>
                            重播语音
                          </button>
                        ) : null}
                        {canSynthesizePresentationVoice(presentation, runtime) ? (
                          <button type="button" onClick={() => synthesizePresentationVoice(presentation.id)} disabled={productActionDisabled}>
                            补生成语音
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    {relatedMemories.length > 0 ? (
                      <div className="message-memory-links">
                        {relatedMemories.map((memory) => (
                          <span key={`${message.id}-${memory.id}`}>{`相关记忆：${memory.summary}`}</span>
                        ))}
                      </div>
                    ) : null}
                  </article>
                )
              })
            )}
          </div>

          <label className="composer">
            <span>输入消息</span>
            <span aria-label="Composer context" className={activeComposerEventTitle ? 'composer-context active' : 'composer-context'}>
              {activeComposerEventTitle ? `正在回复主动会话：${activeComposerEventTitle}` : '普通聊天'}
            </span>
            <textarea
              aria-label="输入消息"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="今天有点累"
              rows={2}
            />
          </label>
          <button type="button" onClick={sendMessage} disabled={productActionDisabled || input.trim().length === 0}>
            发送
          </button>
        </section>

        <section className="day-list" aria-label="Her day">
          <h2>她今天</h2>
          {snapshot.events.length === 0 ? (
            <p className="empty">等待 AI 日程。她会先过自己的一天，再决定要不要主动联系你。</p>
          ) : (
            snapshot.events.map((event) => {
              const anchoredMemories = event.memoryAnchors
                .map((memoryId) => memoriesById.get(memoryId))
                .filter((memory): memory is Memory => Boolean(memory))
              return (
                <article className="day-event" key={event.id}>
                  <div className="day-event-title">
                    <strong>{event.title}</strong>
                    <span>{`${event.status} / ${event.mood}`}</span>
                  </div>
                  <p>{event.summary}</p>
                  <div className="hint-row">
                    <span>{formatEventWindow(event)}</span>
                    <span>{`contact ${formatMetric(event.contactDesire)} / risk ${formatMetric(event.interruptionRisk)}`}</span>
                  </div>
                  {anchoredMemories.length > 0 ? (
                    <div className="day-event-memory">
                      {anchoredMemories.map((memory) => (
                        <span key={`${event.id}-${memory.id}`}>{`记忆来源：${memory.summary}`}</span>
                      ))}
                    </div>
                  ) : null}
                  {event.mediaIntents.length > 0 ? (
                    <div className="day-event-media">
                      {event.mediaIntents.map((mediaIntent) => (
                        <span key={`${event.id}-${mediaIntent.kind}-${mediaIntent.description}`}>
                          {`media ${mediaIntent.kind}：${mediaIntent.description}`}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {canPublishFeedEvent(event, runtimeNow) || canDismissDayEvent(event) ? (
                    <div className="choice-row">
                      {canPublishFeedEvent(event, runtimeNow) ? (
                        <button type="button" onClick={() => publishFeed(event.id)} disabled={productActionDisabled}>
                          发布这件事的动态
                        </button>
                      ) : null}
                      {canDismissDayEvent(event) ? (
                        <button type="button" onClick={() => dismissDayEvent(event.id)} disabled={productActionDisabled}>
                          忽略这件事
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              )
            })
          )}
        </section>

        <section className="relationship-panel" aria-label="Relationship">
          <h2>关系</h2>
          {snapshot.relationship ? (
            <article className="relationship-card">
              <strong>{snapshot.relationship.stage}</strong>
              <div className="hint-row relationship-metrics">
                <span>{`affection ${snapshot.relationship.affection}`}</span>
                <span>{`trust ${snapshot.relationship.trust}`}</span>
                <span>{`familiarity ${snapshot.relationship.familiarity}`}</span>
                <span>{`mood ${snapshot.relationship.mood}`}</span>
              </div>
            </article>
          ) : (
            <p className="empty">等待互动建立关系。互动后会记录好感、信任、熟悉度和心情。</p>
          )}
        </section>

        <section className="runtime-evidence-panel" aria-label="Runtime evidence">
          <h2>链路证据</h2>
          <div className="runtime-evidence-list">
            {runtimeEvidenceItems.map((item) => (
              <span className={item.tone} key={item.id}>{`${item.label} ${item.detail}`}</span>
            ))}
          </div>
        </section>

        <section className="memory-list" aria-label="Memory">
          <h2>长期记忆</h2>
          {snapshot.memories.length === 0 ? (
            <p className="empty">还没有稳定记忆。她会在真实回复后抽取可追溯记忆。</p>
          ) : (
            snapshot.memories.map((memory) => {
              const evidenceMessages = memory.evidenceMessageIds
                .map((messageId) => messagesById.get(messageId))
                .filter((message): message is Message => Boolean(message))
              return (
                <article className="memory-card" key={memory.id}>
                  <strong>{memory.summary}</strong>
                  <dl>
                    <div>
                      <dt>kind</dt>
                      <dd>{memory.kind}</dd>
                    </div>
                    <div>
                      <dt>confidence</dt>
                      <dd>{`confidence ${formatConfidence(memory.confidence)}`}</dd>
                    </div>
                    <div>
                      <dt>evidence</dt>
                      <dd>{`证据 ${memory.evidenceMessageIds.length}`}</dd>
                    </div>
                  </dl>
                  {evidenceMessages.length > 0 ? (
                    <ul>
                      {evidenceMessages.map((message) => (
                        <li key={`${memory.id}-${message.id}`}>
                          {`${formatMessageSpeaker(message, runtime.config.persona.name)}：${limitEvidenceText(message.text)}`}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty">证据消息不在当前本地快照中。</p>
                  )}
                  <div className="choice-row">
                    <button type="button" onClick={() => forgetMemory(memory.id)} disabled={productActionDisabled}>
                      忘记这条记忆
                    </button>
                  </div>
                </article>
              )
            })
          )}
        </section>

        <section className="proactive-list" aria-label="Proactive candidates">
          <h2>主动候选</h2>
          <article className="proactive-status" aria-label="Proactive status">
            <strong>{formatProactiveStatusTitle(bestCandidate, eventTitles)}</strong>
            <div className="hint-row">
              <span>{`reason ${currentProactiveReason ?? 'waiting'}`}</span>
              <span>{formatProactiveStatusMetric(bestCandidate, currentDecisionDiagnostics)}</span>
            </div>
            <p>{bestCandidateWhy?.summary ?? currentDecisionDiagnostics?.summary ?? '等待主动评估。'}</p>
          </article>
          {snapshot.candidates.length === 0 ? (
            <p className="empty">等待 AI 日程和主动引擎判断。</p>
          ) : (
              selectProactiveCandidatesForDisplay(snapshot.candidates, eventsById).map((candidate) => (
              <article className="candidate" key={candidate.id}>
                <strong>{candidate.eventId}</strong>
                <p>{eventTitles.get(candidate.eventId) ?? candidate.eventId}</p>
                {candidate.teaser ? <p className="teaser">{candidate.teaser}</p> : null}
                <span>{candidate.reason}</span>
                <meter min="0" max="1" value={candidate.score} />
                <button
                  type="button"
                  onClick={() => openCandidate(candidate.id)}
                  disabled={productActionDisabled || isCandidateOpenDisabled(candidate.status) || !canOpenCandidateEvent(eventsById.get(candidate.eventId))}
                >
                  打开主动会话
                </button>
              </article>
            ))
          )}
        </section>

        <section className="session-list" aria-label="Proactive sessions">
          <h2>主动会话</h2>
          {snapshot.sessions.length === 0 ? (
            <p className="empty">打开主动候选后，会话会在这里展开。</p>
          ) : (
            selectProactiveSessionsForDisplay(snapshot.sessions).map((session) => {
              const usedChoiceIds = new Set(session.usedChoiceIds ?? [])

              return (
                <article className="session" key={session.id}>
                  <div className="session-title">
                    <strong>{eventTitles.get(session.eventId) ?? session.eventId}</strong>
                    <span>{session.status ?? 'active'}</span>
                  </div>
                  <div className="session-lines">
                    {session.openingMessages.map((message) => {
                      const presentation = message.presentationId ? presentationsById.get(message.presentationId) : undefined
                      return (
                        <article className="session-line" key={message.id}>
                          <p>{message.text}</p>
                          {presentation ? (
                            <div className="message-presentation-links">
                              <span>{formatPresentationVoice(presentation)}</span>
                              <span>{formatPresentationLive2D(presentation)}</span>
                              <span>{formatPresentationMouth(presentation)}</span>
                              {canReplayPresentation(presentation) ? (
                                <button type="button" onClick={() => replayPresentation(presentation.id)} disabled={productActionDisabled}>
                                  重播语音
                                </button>
                              ) : null}
                              {canSynthesizePresentationVoice(presentation, runtime) ? (
                                <button type="button" onClick={() => synthesizePresentationVoice(presentation.id)} disabled={productActionDisabled}>
                                  补生成语音
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      )
                    })}
                  </div>
                  {session.media.length > 0 ? (
                    <div className="media-list">
                      {session.media.map((media, index) => (
                        <button
                          aria-label={`打开媒体：${media.description}`}
                          className="media-item"
                          key={`${media.kind}-${index}`}
                          onClick={() => setActiveMedia(media)}
                          type="button"
                        >
                          <span>{media.kind}</span>
                          <p>{media.description}</p>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="hint-row">
                    {session.expressionHints.map((hint) => (
                      <span key={`expression-${hint}`}>{hint}</span>
                    ))}
                    {session.voiceStyleHints.map((hint) => (
                      <span key={`voice-${hint}`}>{hint}</span>
                    ))}
                  </div>
                  <div className="choice-row">
                    {session.choices.map((choice) => (
                      <button
                        disabled={productActionDisabled || session.status === 'ended' || usedChoiceIds.has(choice.id)}
                        key={choice.id}
                        onClick={() => chooseProactiveChoice(session.id, choice.id)}
                        type="button"
                      >
                        {choice.label}
                      </button>
                    ))}
                    {session.status === 'ended' ? null : (
                      <button type="button" onClick={() => endProactiveSession(session.id)} disabled={productActionDisabled}>
                        结束主动会话
                      </button>
                    )}
                  </div>
                </article>
              )
            })
          )}
        </section>

        <section className="feed-list" aria-label="Feed">
          <div className="panel-title">
            <h2>动态流</h2>
            <button type="button" onClick={() => publishFeed()} disabled={productActionDisabled || !publishableFeedEvent}>
              发布动态
            </button>
          </div>
          {snapshot.feedPosts.length === 0 ? (
            <p className="empty">等待事件生成动态。</p>
          ) : (
            snapshot.feedPosts.map((post) => {
              const backingEvent = eventsById.get(post.eventId)
              const likeDisabled = productActionDisabled || !canLikeFeedPost(post, backingEvent)

              return (
                <article className="feed-post" key={post.id}>
                  <strong>{eventTitles.get(post.eventId) ?? post.eventId}</strong>
                  <p>{post.text}</p>
                  {post.media.length > 0 ? (
                    <div className="feed-media-list">
                      {post.media.map((media, index) => (
                        <div className="feed-media-item" key={`${post.id}-${media.kind}-${index}`}>
                          {media.kind === 'image' && media.url ? (
                            <img alt={media.description} src={media.url} />
                          ) : null}
                          {media.kind === 'link' && media.url ? (
                            <a href={media.url} rel="noreferrer" target="_blank">
                              {`media ${media.kind}：${media.description}`}
                            </a>
                          ) : (
                            <span>{`media ${media.kind}：${media.description}`}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <button type="button" onClick={() => likeFeedPost(post.id)} disabled={likeDisabled}>
                    {getFeedPostActionLabel(post)}
                  </button>
                </article>
              )
            })
          )}
        </section>

        <section className="settings-panel" aria-label="Settings">
          <h2>运行配置</h2>
          <div className="settings-grid">
            <label>
              <span>AI Provider</span>
              <select
                aria-label="AI Provider"
                value={settingsDraft.ai.provider ?? 'deepseek'}
                onChange={(event) => updateAIProvider(event.target.value)}
              >
                <option value="deepseek">DeepSeek</option>
                <option value="ark">Ark / 豆包方舟</option>
                <option value="custom">Custom OpenAI-compatible</option>
              </select>
            </label>
            <label>
              <span>AI API Key</span>
              <input
                aria-label="AI API Key"
                value={settingsDraft.ai.apiKey}
                onChange={(event) => updateSettingsDraft('ai', 'apiKey', event.target.value)}
                placeholder="sk-... / ark-..."
                type="password"
              />
            </label>
            <label>
              <span>AI Model</span>
              <input
                aria-label="AI Model"
                value={settingsDraft.ai.model ?? ''}
                onChange={(event) => updateSettingsDraft('ai', 'model', event.target.value)}
              />
            </label>
            <label>
              <span>AI Base URL</span>
              <input
                aria-label="AI Base URL"
                value={settingsDraft.ai.baseUrl ?? ''}
                onChange={(event) => updateSettingsDraft('ai', 'baseUrl', event.target.value)}
                placeholder={getDefaultAIBaseUrl(settingsDraft.ai.provider ?? 'deepseek')}
              />
            </label>
            <label>
              <span>女主名字</span>
              <input
                aria-label="女主名字"
                value={settingsDraft.persona?.name ?? ''}
                onChange={(event) => updatePersonaDraft('name', event.target.value)}
              />
            </label>
            <label>
              <span>人格摘要</span>
              <textarea
                aria-label="人格摘要"
                value={settingsDraft.persona?.profile ?? ''}
                onChange={(event) => updatePersonaDraft('profile', event.target.value)}
              />
            </label>
            <label>
              <span>说话风格</span>
              <textarea
                aria-label="说话风格"
                value={settingsDraft.persona?.speakingStyle ?? ''}
                onChange={(event) => updatePersonaDraft('speakingStyle', event.target.value)}
              />
            </label>
            <label>
              <span>TTS App ID</span>
              <input
                aria-label="TTS App ID"
                value={settingsDraft.tts.appId}
                onChange={(event) => updateSettingsDraft('tts', 'appId', event.target.value)}
                type="password"
              />
            </label>
            <label>
              <span>TTS Token</span>
              <input
                aria-label="TTS Token"
                value={settingsDraft.tts.token}
                onChange={(event) => updateSettingsDraft('tts', 'token', event.target.value)}
                type="password"
              />
            </label>
            <label>
              <span>TTS Voice Type</span>
              <input
                aria-label="TTS Voice Type"
                value={settingsDraft.tts.voiceType}
                onChange={(event) => updateSettingsDraft('tts', 'voiceType', event.target.value)}
                type="password"
              />
            </label>
            <label>
              <span>TTS Cluster</span>
              <input
                aria-label="TTS Cluster"
                value={settingsDraft.tts.cluster ?? ''}
                onChange={(event) => updateSettingsDraft('tts', 'cluster', event.target.value)}
              />
            </label>
            <label>
              <span>TTS Endpoint</span>
              <input
                aria-label="TTS Endpoint"
                value={settingsDraft.tts.endpoint ?? ''}
                onChange={(event) => updateSettingsDraft('tts', 'endpoint', event.target.value)}
              />
            </label>
            <label>
              <span>启用静默时段</span>
              <input
                aria-label="启用静默时段"
                checked={settingsDraft.proactive.quietHours.enabled}
                onChange={(event) => updateQuietHours('enabled', event.target.checked)}
                type="checkbox"
              />
            </label>
            <label>
              <span>静默开始小时</span>
              <input
                aria-label="静默开始小时"
                max={23}
                min={0}
                onChange={(event) => updateQuietHours('startHour', event.target.value)}
                type="number"
                value={settingsDraft.proactive.quietHours.startHour}
              />
            </label>
            <label>
              <span>静默结束小时</span>
              <input
                aria-label="静默结束小时"
                max={23}
                min={0}
                onChange={(event) => updateQuietHours('endHour', event.target.value)}
                type="number"
                value={settingsDraft.proactive.quietHours.endHour}
              />
            </label>
          </div>
          <div className="choice-row">
            <button
              type="button"
              onClick={checkAIConnection}
              disabled={runtimeConfigMutationDisabled || connectionChecks.ai.status === 'checking'}
            >
              测试 AI 连接
            </button>
            <button
              type="button"
              onClick={checkTTSConnection}
              disabled={runtimeConfigMutationDisabled || connectionChecks.tts.status === 'checking'}
            >
              测试 TTS 连接
            </button>
            <button type="button" onClick={saveSettings} disabled={runtimeConfigMutationDisabled}>
              保存本地配置
            </button>
            <button type="button" onClick={clearSettings} disabled={runtimeConfigMutationDisabled}>
              清除本地配置
            </button>
            <button type="button" onClick={resetLocalState} disabled={localProductResetDisabled}>
              重置本地状态
            </button>
          </div>
          <dl className="connection-checks" aria-label="Connection checks">
            <div className={connectionChecks.ai.status}>
              <dt>AI check</dt>
              <dd>{connectionChecks.ai.detail}</dd>
            </div>
            <div className={connectionChecks.tts.status}>
              <dt>TTS check</dt>
              <dd>{connectionChecks.tts.detail}</dd>
            </div>
          </dl>
        </section>
      </section>

      {activeMedia ? (
        <section aria-label="媒体预览" aria-modal="true" className="media-modal-backdrop" role="dialog">
          <div className="media-modal">
            <div className="modal-title">
              <strong>{activeMedia.kind}</strong>
              <button type="button" onClick={() => setActiveMedia(null)}>
                关闭媒体
              </button>
            </div>
            {activeMedia.kind === 'image' && activeMedia.url ? (
              <img alt={activeMedia.description} src={activeMedia.url} />
            ) : (
              <div className="media-placeholder">{activeMedia.kind}</div>
            )}
            <p>{activeMedia.description}</p>
          </div>
        </section>
      ) : null}
    </main>
  )
}

function emptySnapshot(): Snapshot {
  return {
    messages: [],
    memories: [],
    events: [],
    candidates: [],
    sessions: [],
    feedPosts: [],
    presentations: [],
    promptLogs: [],
    proactiveDecisionLogs: [],
  }
}

function toSettingsDraft(config: RuntimeConfig): LocalRuntimeConfigInput {
  return {
    ai: {
      provider: config.ai.provider,
      apiKey: config.ai.apiKey,
      model: config.ai.model,
      baseUrl: config.ai.baseUrl,
    },
    tts: {
      appId: config.tts.appId,
      token: config.tts.token,
      voiceType: config.tts.voiceType,
      cluster: config.tts.cluster,
      endpoint: config.tts.endpoint,
    },
    proactive: {
      quietHours: { ...config.proactive.quietHours },
    },
    persona: { ...config.persona },
  }
}

async function readSnapshot(storage: StorageAdapter, nextTick?: ProactiveEngineResult): Promise<Snapshot> {
  return {
    messages: sortByIsoAscending(await storage.messages.list(), (message) => message.createdAt),
    memories: sortByIsoDescending(await storage.memories.list(), getMemoryTimestamp),
    events: sortByIsoAscending(await storage.herDayEvents.list(), (event) => event.timeWindow.start),
    candidates: await storage.proactiveCandidates.list(),
    sessions: await storage.proactiveSessions.list(),
    feedPosts: sortByIsoDescending(await storage.feedPosts.list(), (post) => post.createdAt),
    presentations: await storage.replyPresentations.list(),
    promptLogs: await storage.promptLogs.list(),
    proactiveDecisionLogs: await storage.proactiveDecisionLogs.list(),
    relationship: await storage.relationship.get(),
    tick: nextTick,
  }
}

function sortByIsoAscending<T>(items: T[], getTimestamp: (item: T) => string): T[] {
  return items.toSorted((left, right) => {
    const timeDelta = new Date(getTimestamp(left)).getTime() - new Date(getTimestamp(right)).getTime()
    return timeDelta
  })
}

function sortByIsoDescending<T>(items: T[], getTimestamp: (item: T) => string): T[] {
  return items.toSorted((left, right) => {
    const timeDelta = new Date(getTimestamp(right)).getTime() - new Date(getTimestamp(left)).getTime()
    return timeDelta
  })
}

function getMemoryTimestamp(memory: Memory): string {
  return memory.lastUsedAt ?? memory.createdAt
}

function formatMessageSpeaker(message: Message, heroineName: string): string {
  if (message.role === 'user') {
    return '你'
  }
  if (message.role === 'heroine') {
    return heroineName
  }
  return 'system'
}

function formatConfidence(confidence: number): string {
  return Number.isInteger(confidence) ? String(confidence) : confidence.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function formatMetric(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function formatEventWindow(event: HerDayEvent): string {
  return `${formatUtcHourMinute(event.timeWindow.start)}Z-${formatUtcHourMinute(event.timeWindow.end)}Z`
}

function formatUtcHourMinute(timestamp: string): string {
  return timestamp.slice(11, 16)
}

function limitEvidenceText(text: string): string {
  const maxLength = 80
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

function getRuntimeNow(runtime: Runtime): string {
  return runtime.aiMode === 'development-mock' ? developmentTickNow : new Date().toISOString()
}

function formatScoreFactors(why: NonNullable<ProactiveCandidate['why']>): string {
  return `desire ${why.contactDesire}, risk ${why.interruptionRisk}, relationship ${why.relationshipBoost}, cooldown ${why.cooldownPenalty}, ignored ${why.ignoredPenalty}`
}

function isCandidateOpenDisabled(status: ProactiveCandidate['status']): boolean {
  return status === 'opened' || status === 'completed' || status === 'dismissed' || status === 'expired'
}

function canOpenCandidateEvent(event: HerDayEvent | undefined): boolean {
  return event?.status === 'active' || event?.status === 'planned'
}

function selectCurrentTickBestCandidate(
  bestCandidate: ProactiveCandidate | undefined,
  candidates: ProactiveCandidate[],
): ProactiveCandidate | undefined {
  if (!bestCandidate) {
    return undefined
  }

  const currentCandidate = candidates.find((candidate) => candidate.id === bestCandidate.id)
  if (!currentCandidate || isTerminalProactiveCandidateStatus(currentCandidate.status)) {
    return undefined
  }

  return currentCandidate
}

function isTerminalProactiveCandidateStatus(status: ProactiveCandidate['status']): boolean {
  return status === 'completed' || status === 'dismissed' || status === 'expired'
}

function canDismissDayEvent(event: HerDayEvent): boolean {
  return (event.status === 'active' || event.status === 'planned') && isConcreteUserFacingDayEvent(event)
}

function canPublishFeedEvent(event: HerDayEvent, now: string): boolean {
  return (
    !event.publishedFeedPostId &&
    event.status !== 'dismissed' &&
    isConcreteUserFacingDayEvent(event) &&
    new Date(now).getTime() >= new Date(event.timeWindow.start).getTime()
  )
}

function isConcreteUserFacingDayEvent(event: HerDayEvent): boolean {
  return !event.tags.includes('routine') || event.mediaIntents.length > 0 || event.memoryAnchors.length > 0
}

function selectProactiveCandidatesForDisplay(
  candidates: ProactiveCandidate[],
  eventsById: Map<string, HerDayEvent>,
): ProactiveCandidate[] {
  return candidates.toSorted((left, right) => {
    const actionabilityDelta = proactiveCandidateActionabilityPriority(left, eventsById) - proactiveCandidateActionabilityPriority(right, eventsById)
    if (actionabilityDelta !== 0) {
      return actionabilityDelta
    }

    const statusDelta = proactiveCandidateDisplayPriority(left.status) - proactiveCandidateDisplayPriority(right.status)
    if (statusDelta !== 0) {
      return statusDelta
    }

    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  })
}

function proactiveCandidateActionabilityPriority(
  candidate: ProactiveCandidate,
  eventsById: Map<string, HerDayEvent>,
): number {
  const eventIsOpenable = canOpenCandidateEvent(eventsById.get(candidate.eventId))
  if (!isCandidateOpenDisabled(candidate.status) && eventIsOpenable) {
    return 0
  }
  if (candidate.status === 'opened' && eventIsOpenable) {
    return 1
  }
  return 2
}

function proactiveCandidateDisplayPriority(status: ProactiveCandidate['status']): number {
  if (status === 'shown') {
    return 0
  }
  if (status === 'candidate') {
    return 1
  }
  if (status === 'opened') {
    return 2
  }
  if (status === 'completed') {
    return 3
  }
  if (status === 'dismissed') {
    return 4
  }

  return 5
}

function formatDiagnostics(diagnostics: ProactiveDecisionDiagnostics | undefined): string {
  if (!diagnostics) {
    return 'none'
  }
  return `events ${diagnostics.eventCount}, eligible ${diagnostics.eligibleEventCount}, recent ${diagnostics.recentCandidateCount}, ignored ${diagnostics.recentIgnoredCount}`
}

function formatRelationship(relationship: RelationshipState | undefined): string {
  if (!relationship) {
    return 'none'
  }

  return `affection ${relationship.affection}, trust ${relationship.trust}, familiarity ${relationship.familiarity}, mood ${relationship.mood}`
}

const runtimePromptEvidenceKinds: Array<{ kind: PromptLog['kind']; label: string }> = [
  { kind: 'day_planning', label: 'day planning' },
  { kind: 'proactive_teaser', label: 'proactive teaser' },
  { kind: 'proactive_session', label: 'proactive session' },
  { kind: 'feed_post', label: 'feed post' },
  { kind: 'feed_backflow', label: 'feed backflow' },
  { kind: 'reply', label: 'reply' },
  { kind: 'memory_extraction', label: 'memory extraction' },
]

function buildRuntimeEvidence(
  promptLogs: PromptLog[],
  presentations: ReplyPresentation[],
  lastPresentation: ReplyPresentation | undefined,
): RuntimeEvidenceItem[] {
  return [
    ...runtimePromptEvidenceKinds.map(({ kind, label }) => buildPromptEvidenceItem(promptLogs, kind, label)),
    {
      id: 'presentation',
      label: 'presentation',
      detail: presentations.length > 0 ? `recorded ${presentations.length}` : 'missing',
      tone: presentations.length > 0 ? 'ok' : 'waiting',
    },
    {
      id: 'voice',
      label: 'voice',
      detail: lastPresentation ? formatVoiceSummary(lastPresentation.voice) : 'missing',
      tone: lastPresentation ? presentationVoiceTone(lastPresentation.voice.status) : 'waiting',
    },
  ]
}

function buildPromptEvidenceItem(
  promptLogs: PromptLog[],
  kind: PromptLog['kind'],
  label: string,
): RuntimeEvidenceItem {
  const latest = selectLatestPromptLogForKind(promptLogs, kind)
  if (!latest) {
    return { id: kind, label, detail: 'waiting', tone: 'waiting' }
  }

  return {
    id: kind,
    label,
    detail: formatPromptLogStatusDetail(latest),
    tone: latest.status === 'ok' ? 'ok' : 'error',
  }
}

function formatPromptLogStatusDetail(log: PromptLog): string {
  const details: string[] = [log.status]
  if (log.requestId) {
    details.push(`req ${log.requestId}`)
  }
  if (log.durationMs !== undefined) {
    details.push(formatPromptLogDuration(log.durationMs))
  }
  return details.join(' / ')
}

function selectLatestPromptLogForKind(promptLogs: PromptLog[], kind: PromptLog['kind']): PromptLog | undefined {
  return promptLogs
    .filter((log) => log.kind === kind)
    .toSorted((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())[0]
}

function presentationVoiceTone(status: ReplyPresentation['voice']['status']): RuntimeEvidenceItem['tone'] {
  return status === 'failed' ? 'error' : 'ok'
}

function formatProactiveStatusTitle(
  bestCandidate: ProactiveCandidate | undefined,
  eventTitles: Map<string, string>,
): string {
  if (!bestCandidate) {
    return '等待主动评估'
  }

  return `可主动联系：${eventTitles.get(bestCandidate.eventId) ?? bestCandidate.eventId}`
}

function formatProactiveStatusMetric(
  bestCandidate: ProactiveCandidate | undefined,
  diagnostics: ProactiveDecisionDiagnostics | undefined,
): string {
  if (bestCandidate) {
    return `score ${formatMetric(bestCandidate.score)} / risk ${formatMetric(bestCandidate.risk)}`
  }
  if (diagnostics) {
    return `events ${diagnostics.eventCount} / eligible ${diagnostics.eligibleEventCount}`
  }

  return 'events waiting'
}

function formatPresentationVoice(presentation: ReplyPresentation): string {
  const playback = presentation.voice.playback ? ` / playback ${formatVoicePlayback(presentation.voice.playback)}` : ''
  return `语音：${formatVoiceSummary(presentation.voice)}${playback}`
}

function formatVoiceSummary(voice: ReplyPresentation['voice']): string {
  const request = voice.requestId ? ` / req ${voice.requestId}` : ''
  return `${voice.status} / ${voice.provider}${request}`
}

function formatPresentationLive2D(presentation: ReplyPresentation): string {
  return `动作：${presentation.live2d.expression} / ${presentation.live2d.speakingMotion}`
}

function formatPresentationMouth(presentation: ReplyPresentation): string {
  if (presentation.voice.status !== 'ready') {
    return '口型：fallback'
  }

  const visemeCount = presentation.voice.visemes?.length ?? 0
  return visemeCount > 0 ? `口型：viseme ${visemeCount}` : '口型：audio'
}

function canReplayPresentation(presentation: ReplyPresentation): boolean {
  return presentation.voice.status === 'ready' && Boolean(presentation.voice.audioBlobId || presentation.voice.audioUrl)
}

function canSynthesizePresentationVoice(presentation: ReplyPresentation, runtime: Runtime): boolean {
  return runtime.ttsMode === 'real' && presentation.voice.status !== 'ready'
}

function inferVoiceStyleFromPresentation(presentation: ReplyPresentation): string {
  if (presentation.live2d.expression === 'playful') {
    return 'bright'
  }
  if (presentation.live2d.expression === 'concerned' || presentation.live2d.expression === 'sad') {
    return 'soft'
  }

  return presentation.live2d.expression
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

type ReplayAudioInput = {
  audioUrl?: string
  mimeType?: string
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
    return await audioPlayer.loadAndPlay({ audioUrl: input.audioUrl, mimeType: input.mimeType })
  } catch (error) {
    return { status: 'failed', error: toSafeErrorMessage(error) }
  }
}

function toReplayPlayback(playback: AudioPlaybackResult): NonNullable<ReplyPresentation['voice']['playback']> {
  return {
    status: playback.status,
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
    speakingMotion: toLocalSpeakingMotion(presentation.live2d.speakingMotion, presentation.live2d.expression),
    mouth: 'audio',
  }
}

function toIdleLive2DPlan(presentation: ReplyPresentation): Live2DPerformancePlan {
  return {
    ...presentation.live2d,
    enterMotion: 'idle',
    speakingMotion: 'idle',
    exitMotion: 'idle',
    mouth: 'fallback',
  }
}

function getFeedPostActionLabel(post: FeedPost): string {
  if (post.backflowMessageId) {
    return '已回应'
  }

  return post.liked ? '重试回应' : '喜欢这条动态'
}

function canLikeFeedPost(post: FeedPost, event: HerDayEvent | undefined): boolean {
  return Boolean(event) && event?.status !== 'dismissed' && !post.backflowMessageId
}

function formatConfigSourceLabel(source: RuntimeConfig['source']): string {
  if (source === 'local') {
    return '本地'
  }
  if (source === 'mixed') {
    return '混合'
  }
  if (source === 'env') {
    return '环境'
  }

  return '未配置'
}

function formatQuietHoursSummary(quietHours: RuntimeConfig['proactive']['quietHours']): string {
  if (!quietHours.enabled) {
    return 'disabled'
  }

  return `${formatHour(quietHours.startHour)}:00-${formatHour(quietHours.endHour)}:00`
}

function formatHour(hour: number): string {
  return hour.toString().padStart(2, '0')
}

function selectActiveProactiveSession(sessions: ProactiveSession[]): ProactiveSession | undefined {
  return sessions
    .filter((session) => session.status !== 'ended')
    .toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
}

function selectProactiveSessionsForDisplay(sessions: ProactiveSession[]): ProactiveSession[] {
  return sessions.toSorted((left, right) => {
    const statusDelta = proactiveSessionDisplayPriority(left) - proactiveSessionDisplayPriority(right)
    if (statusDelta !== 0) {
      return statusDelta
    }

    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  })
}

function proactiveSessionDisplayPriority(session: ProactiveSession): number {
  return session.status === 'ended' ? 1 : 0
}

function selectPublishableFeedEvent(events: HerDayEvent[], now: string): HerDayEvent | undefined {
  return events
    .filter((event) => canPublishFeedEvent(event, now))
    .toSorted((left, right) => new Date(left.timeWindow.start).getTime() - new Date(right.timeWindow.start).getTime())[0]
}

function selectRecentPromptLogs(promptLogs: PromptLog[], limit = 5): PromptLog[] {
  return promptLogs
    .toSorted((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())
    .slice(0, limit)
}

function selectLatestPromptLog(promptLogs: PromptLog[]): PromptLog | undefined {
  return selectRecentPromptLogs(promptLogs, 1)[0]
}

function selectLatestProactiveDecisionLog(logs: ProactiveDecisionLog[]): ProactiveDecisionLog | undefined {
  return logs.toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
}

function selectLatestPresentation(messages: Message[], presentations: ReplyPresentation[]): ReplyPresentation | undefined {
  const presentationsById = new Map(presentations.map((presentation) => [presentation.id, presentation]))
  for (const message of messages.toReversed()) {
    if (!message.presentationId) {
      continue
    }
    const presentation = presentationsById.get(message.presentationId)
    if (presentation) {
      return presentation
    }
  }

  return presentations.at(-1)
}

function formatPromptLogTime(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function formatPromptLogDuration(durationMs: number): string {
  return `${Math.max(0, Math.round(durationMs))} ms`
}

function formatVoicePlayback(playback: NonNullable<ReplyPresentation['voice']['playback']>): string {
  return playback.error ? `${playback.status} ${playback.error}` : playback.status
}

function toSchedulerView(run: ProactiveSchedulerRun): SchedulerView {
  if (run.status === 'ran') {
    return {
      status: 'ran',
      detail: `${run.trigger} next ${run.nextRunAt}`,
    }
  }

  return {
    status: 'skipped',
    detail: `${run.reason}${run.nextRunAt ? ` next ${run.nextRunAt}` : ''}`,
  }
}

function toSchedulerSnapshotView(snapshot: ReturnType<ProactiveScheduler['getSnapshot']>): SchedulerView {
  if (!snapshot.lastRunAt) {
    return { status: 'scheduled', detail: `startup in ${schedulerStartupDelayMs / 1000}s` }
  }

  if (snapshot.due) {
    return {
      status: 'scheduled',
      detail: snapshot.nextRunAt ? `due next ${snapshot.nextRunAt}` : 'due',
    }
  }

  return {
    status: 'scheduled',
    detail: snapshot.nextRunAt ? `next ${snapshot.nextRunAt}` : 'cooldown',
  }
}

function toLive2DPlanFromPresentation(presentation: ReplyPresentation | undefined): Live2DPerformancePlan | undefined {
  if (!presentation) {
    return undefined
  }
  const restoredPlaybackIsStale = presentation.voice.playback !== undefined
  const canUseSpeakingMotion = presentation.voice.status === 'ready' && !restoredPlaybackIsStale

  return {
    ...presentation.live2d,
    speakingMotion: canUseSpeakingMotion
      ? toLocalSpeakingMotion(presentation.live2d.speakingMotion, presentation.live2d.expression)
      : 'idle',
    mouth: canUseSpeakingMotion ? 'audio' : 'fallback',
  }
}

function idleConnectionCheck(): ConnectionCheckView {
  return { status: 'idle', detail: '未测试' }
}

function closeRuntimeResources(runtime: Runtime): void {
  closeResource(runtime.audioStore)
  closeResource(runtime.storage)
}

function closeResource(resource: unknown): void {
  const close = (resource as { close?: unknown }).close
  if (typeof close === 'function') {
    close.call(resource)
  }
}

function createRuntime(config: RuntimeConfig, options: RuntimeOptions = {}): Runtime {
  const ai = isRuntimeAIConfigUsable(config.ai)
    ? new DeepSeekClient({
        apiKey: config.ai.apiKey,
        model: config.ai.model,
        baseUrl: config.ai.baseUrl || getDefaultAIBaseUrl(config.ai.provider),
        providerLabel: getAIProviderLabel(config.ai.provider),
      })
    : new MockAIClient()
  const tts =
    config.tts.appId && config.tts.token && config.tts.voiceType
      ? new VolcengineHttpTTSAdapter({
          appId: config.tts.appId,
          token: config.tts.token,
          voiceType: config.tts.voiceType,
          cluster: config.tts.cluster,
          endpoint: config.tts.endpoint || undefined,
        })
      : new NullTTSAdapter()
  const hasIndexedDB = Boolean(globalThis.indexedDB)
  const storage = hasIndexedDB ? new DexieStorageAdapter() : new InMemoryStorageAdapter()
  const audioStore = hasIndexedDB ? new DexieAudioAssetStore() : new InMemoryAudioAssetStore()
  const audioPlayer = new BrowserAudioPlayer()
  const live2d = new FallbackLive2DController({ onPerform: options.onLive2DPlan })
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

  return {
    brain: new LocalBrain({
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
    }),
    storage,
    aiMode: ai instanceof MockAIClient ? 'development-mock' : 'real',
    ttsMode: tts instanceof NullTTSAdapter ? 'null' : 'real',
    config,
    audioStore,
    audioPlayer,
    live2d,
    presentation,
  }
}

export default App
