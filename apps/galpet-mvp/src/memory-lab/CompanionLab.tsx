import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import type { AIClient } from '../ai/AIClient'
import { DeepSeekClient } from '../ai/DeepSeekClient'
import { nagisaHeroinePersona } from '../domain/nagisaProfile'
import type { HeroineLifeState, Message, ReplyPresentation, TouchGesture, TouchReactionDeck, TouchHotspot } from '../domain/types'
import type { TTSAdapter } from '../presentation/TTSAdapter'
import { getAIProviderLabel, getDefaultAIBaseUrl, isRuntimeAIConfigUsable, loadRuntimeConfig, type RuntimeEnv } from '../runtime/localRuntimeConfig'
import { makeLocalAIProxyBaseUrl, shouldUseLocalAIProxy } from '../runtime/localAIProxy'
import {
  createMemoryLabRuntime,
  continueMemoryLabProactiveMessage,
  memoryLabScenarioPresets,
  openMemoryLabBestCandidate,
  prepareMemoryLabTouchDeck,
  runMemoryLabPassiveReply,
  runMemoryLabTick,
  runMemoryLabTouchInput,
  type MemoryLabActionResult,
  type MemoryLabRuntime,
} from './labRuntime'
import {
  defaultMemoryLabImageConfig,
  MemoryLabImageGenerationAdapter,
  normalizeMemoryLabImageConfig,
  type ImageGenerationAdapter,
  type MemoryLabImageConfig,
} from './imageGenerationAdapter'
import { loadMemoryLabPromptConfig } from './promptConfig'
import { defaultMemoryLabSessionId, recordSharedMemoryLabRun } from './sharedRunStore'
import { createTTSChatDemoTTSAdapter } from './ttsChatDemoTTSAdapter'
import { loadMemoryLabVoiceConfig } from './voiceConfig'

type CompanionLabProps = {
  runtimeEnv?: RuntimeEnv
  testAIClient?: AIClient
  testTTSAdapter?: TTSAdapter
  testImageAdapter?: ImageGenerationAdapter
  sessionId?: string
}

type CompanionEvent = {
  id: string
  role: 'user' | 'heroine' | 'system'
  text: string
  displaySegments?: string[]
  presentationId?: string
  meta?: string
}

type CurrentLine = {
  eventLabel: string
  speaker: string
  text: string
  segments: string[]
  presentationId?: string
  voiceText?: string
  choices: Array<{ id: string; label: string }>
}

const memoryLabImageConfigStorageKey = 'galpet.memoryLab.imageConfig.v1'
const defaultScenario = memoryLabScenarioPresets.find((scenario) => scenario.id === 'falling_behind') ?? memoryLabScenarioPresets[0]

export function CompanionLab({
  runtimeEnv = import.meta.env,
  testAIClient,
  testTTSAdapter,
  testImageAdapter,
  sessionId = defaultMemoryLabSessionId,
}: CompanionLabProps = {}) {
  const runtimeConfig = useMemo(() => loadRuntimeConfig(runtimeEnv), [runtimeEnv])
  const runtimeAIUsable = Boolean(testAIClient) || isRuntimeAIConfigUsable(runtimeConfig.ai)
  const localAIProxyEnabled = Boolean(!testAIClient && shouldUseLocalAIProxy(import.meta.env))
  const aiBaseUrl = runtimeConfig.ai.baseUrl || getDefaultAIBaseUrl(runtimeConfig.ai.provider)
  const aiRequestBaseUrl = localAIProxyEnabled ? makeLocalAIProxyBaseUrl(aiBaseUrl) : aiBaseUrl

  const [runtime, setRuntime] = useState<MemoryLabRuntime>()
  const [initError, setInitError] = useState<string>()
  const [pendingAction, setPendingAction] = useState<string>()
  const [inputText, setInputText] = useState(defaultScenario.defaultInput)
  const [activeSessionId, setActiveSessionId] = useState<string>()
  const [proactiveInput, setProactiveInput] = useState('')
  const [events, setEvents] = useState<CompanionEvent[]>([])
  const [latestDeck, setLatestDeck] = useState<TouchReactionDeck>()
  const [currentLifeState, setCurrentLifeState] = useState<HeroineLifeState>()
  const [touchCooldowns, setTouchCooldowns] = useState<Record<string, number>>({})
  const [latestResult, setLatestResult] = useState<MemoryLabActionResult>()
  const [freeInputOpen, setFreeInputOpen] = useState(false)
  const [devToolsOpen, setDevToolsOpen] = useState(false)

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now()
      setTouchCooldowns((current) => {
        const activeEntries = Object.entries(current).filter(([, until]) => until > now)
        if (activeEntries.length === Object.keys(current).length) {
          return current
        }
        return Object.fromEntries(activeEntries)
      })
    }, 500)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function initializeRuntime() {
      setRuntime(undefined)
      setInitError(undefined)
      setEvents([])
      setLatestDeck(undefined)
      setCurrentLifeState(undefined)
      setTouchCooldowns({})
      setLatestResult(undefined)
      setFreeInputOpen(false)
      setDevToolsOpen(false)
      setActiveSessionId(undefined)
      setProactiveInput('')

      if (!runtimeAIUsable) {
        setInitError('主应用 AI 配置不可用。请先回主应用保存可用 API Key、模型和 Base URL。')
        return
      }

      const ai = testAIClient ?? new DeepSeekClient({
        apiKey: runtimeConfig.ai.apiKey,
        model: runtimeConfig.ai.model,
        baseUrl: aiRequestBaseUrl,
        providerLabel: getAIProviderLabel(runtimeConfig.ai.provider),
      })
      const voiceConfig = loadMemoryLabVoiceConfig(runtimeEnv)
      const imageConfig = loadCompanionImageConfig(runtimeEnv)
      const promptConfig = loadMemoryLabPromptConfig()
      const tts = testTTSAdapter ?? await createTTSChatDemoTTSAdapter({
        memoryLabVoiceConfig: voiceConfig,
        requireMemoryLabVoiceConfig: true,
      })
      const image = testImageAdapter ?? new MemoryLabImageGenerationAdapter({ config: imageConfig })
      const nextRuntime = await createMemoryLabRuntime({
        ai,
        tts,
        image,
        imageConfig,
        promptConfig,
        mode: testAIClient ? 'fixture' : 'real',
        scenarioId: defaultScenario.id,
      })
      const initialTouchResult = await prepareMemoryLabTouchDeck(nextRuntime, {
        now: nextRuntime.scenario.now,
        source: 'companion-lab',
      })
      const initialDeck = initialTouchResult.touchDeck ?? initialTouchResult.storageDiff.newTouchReactionDecks.at(-1)
      const initialLifeState = initialDeck ? await nextRuntime.storage.heroineLifeStates.get(initialDeck.basedOnLifeStateId) : undefined
      if (!cancelled) {
        setRuntime(nextRuntime)
        setLatestDeck(initialDeck)
        if (initialLifeState) {
          setCurrentLifeState(initialLifeState)
        }
        setLatestResult(initialTouchResult)
        recordSharedMemoryLabRun({ sessionId, source: 'companion-lab', result: initialTouchResult })
        setEvents(eventsFromResult(initialTouchResult))
      }
    }

    void initializeRuntime()
    return () => {
      cancelled = true
    }
  }, [
    aiRequestBaseUrl,
    runtimeAIUsable,
    runtimeConfig.ai.apiKey,
    runtimeConfig.ai.model,
    runtimeConfig.ai.provider,
    runtimeEnv,
    sessionId,
    testAIClient,
    testImageAdapter,
    testTTSAdapter,
  ])

  async function sendPassiveReply() {
    if (!runtime || pendingAction || !inputText.trim()) {
      return
    }
    setPendingAction('passive')
    try {
      const result = await runMemoryLabPassiveReply(runtime, {
        text: inputText.trim(),
        now: runtime.scenario.now,
        source: 'companion-lab',
      })
      publishResult(result)
    } finally {
      setPendingAction(undefined)
    }
  }

  async function runTick() {
    if (!runtime || pendingAction) {
      return
    }
    setPendingAction('tick')
    try {
      publishResult(await runMemoryLabTick(runtime, { now: runtime.scenario.now, source: 'companion-lab' }))
    } finally {
      setPendingAction(undefined)
    }
  }

  async function openCandidate() {
    if (!runtime || pendingAction) {
      return
    }
    setPendingAction('open')
    try {
      const result = await openMemoryLabBestCandidate(runtime, { now: runtime.scenario.now, source: 'companion-lab' })
      if (result.session) {
        setActiveSessionId(result.session.id)
        setProactiveInput('')
      }
      publishResult(result)
    } finally {
      setPendingAction(undefined)
    }
  }

  async function continueActiveChat() {
    if (!runtime || pendingAction || !activeSessionId || !proactiveInput.trim()) {
      return
    }
    setPendingAction('continue')
    try {
      const result = await continueMemoryLabProactiveMessage(runtime, {
        sessionId: activeSessionId,
        text: proactiveInput.trim(),
        now: runtime.scenario.now,
        source: 'companion-lab',
      })
      setProactiveInput('')
      publishResult(result)
    } finally {
      setPendingAction(undefined)
    }
  }

  async function prepareTouchDeck() {
    if (!runtime || pendingAction) {
      return
    }
    setPendingAction('touch_deck')
    try {
      const result = await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now, source: 'companion-lab' })
      const deck = result.touchDeck ?? result.storageDiff.newTouchReactionDecks.at(-1)
      setLatestDeck(deck)
      await refreshLifeState(runtime, deck)
      publishResult(result)
    } finally {
      setPendingAction(undefined)
    }
  }

  async function triggerTouch(hotspotId: string, gesture: TouchGesture = 'tap') {
    if (!runtime || pendingAction) {
      return
    }
    setPendingAction(`touch_${hotspotId}`)
    try {
      const now = getCompanionInteractionNow()
      const result = await runMemoryLabTouchInput(runtime, {
        ...(latestDeck?.id ? { deckId: latestDeck.id } : {}),
        hotspotId,
        gesture,
        now,
        source: 'companion-lab',
      })
      const deck = result.touchDeck ?? result.storageDiff.newTouchReactionDecks.at(-1) ?? latestDeck
      setLatestDeck(deck)
      await refreshLifeState(runtime, deck)
      applyTouchCooldown(deck, hotspotId, gesture, result)
      publishResult(result)
      if (result.touchLog?.hapticPattern && 'vibrate' in navigator) {
        navigator.vibrate(toVibrationPattern(result.touchLog.hapticPattern))
      }
    } finally {
      setPendingAction(undefined)
    }
  }

  function publishResult(result: MemoryLabActionResult) {
    setLatestResult(result)
    recordSharedMemoryLabRun({ sessionId, source: 'companion-lab', result })
    setEvents((current) => [...current, ...eventsFromResult(result)])
  }

  const visibleHotspots = (latestDeck?.hotspots ?? []).filter((hotspot) => !isHotspotCooling(hotspot, touchCooldowns))
  const presence = buildPresenceSummary(currentLifeState, latestDeck)
  const currentLine = buildCurrentLine({ events, latestResult, latestDeck })
  const currentVoice = selectCurrentVoicePresentation(latestResult, currentLine.presentationId)
  const latestStatus = latestResult
    ? `${latestResult.action} / ${latestResult.status} / ${latestResult.trace.steps.reduce((total, step) => total + step.durationMs, 0)} ms`
    : 'ready'

  return (
    <main className="companion-lab-shell">
      <section className="companion-lab-stage" aria-label="角色互动舞台">
        <header className="companion-lab-presence-header">
          <div className="companion-lab-profile-cluster">
            <img src="/memory-lab/companion-stage-v2.png" alt="" />
            <div>
              <h1>{nagisaHeroinePersona.name}</h1>
              <p><span className="companion-lab-online-dot" aria-hidden="true" />online</p>
              <small>{presence.activity}</small>
            </div>
          </div>
          <div className="companion-lab-top-actions">
            <button
              type="button"
              aria-label="更多"
              aria-expanded={devToolsOpen}
              onClick={() => setDevToolsOpen((current) => !current)}
            >
              ☰
            </button>
            <span className="companion-lab-live-pill">LIVE</span>
          </div>
        </header>

        <section className="companion-lab-status-strip" aria-label="当前生活状态">
          <h2>Nakojo Companion Lab</h2>
          <dl>
            <div>
              <dt>现在</dt>
              <dd>{presence.activity}</dd>
            </div>
            <div>
              <dt>位置</dt>
              <dd>{presence.location}</dd>
            </div>
            <div>
              <dt>心情</dt>
              <dd>{presence.mood}</dd>
            </div>
            <div>
              <dt>可打扰程度</dt>
              <dd>{presence.availability}</dd>
            </div>
          </dl>
        </section>

        <div className={`companion-lab-character-card scene-${presence.scene}`}>
          <div className="companion-lab-character-portrait" aria-label="角色立绘区域">
            <img src="/memory-lab/companion-stage-v2.png" alt="Nakojo at her desk" />
            {visibleHotspots.map((hotspot, index) => (
              <button
                type="button"
                key={hotspot.id}
                className={`companion-lab-hotspot hotspot-${hotspot.id}`}
                style={{ '--hotspot-index': index } as CSSProperties}
                disabled={!runtime || Boolean(pendingAction) || !hotspot.enabled}
                onClick={() => triggerTouch(hotspot.id, 'tap')}
                title={hotspot.blockedReason ?? hotspot.label}
                aria-label={formatHotspotLabel(hotspot)}
              >
                {formatHotspotLabel(hotspot)}
              </button>
            ))}
          </div>
          <div className="companion-lab-presence">
            <strong>{nagisaHeroinePersona.name}</strong>
            <span>{`${presence.scene} · ${presence.relationshipStage}`}</span>
            <small>{latestStatus}</small>
          </div>
          <button type="button" className="companion-lab-phone-button" aria-label="打开小手机">
            小手机
          </button>
        </div>

        {devToolsOpen ? (
          <div className="companion-lab-dev-tools" aria-label="Companion dev controls">
            <button type="button" onClick={prepareTouchDeck} disabled={!runtime || Boolean(pendingAction)}>
              Prepare Touch
            </button>
            <button type="button" onClick={runTick} disabled={!runtime || Boolean(pendingAction)}>
              Run Tick
            </button>
            <button type="button" onClick={openCandidate} disabled={!runtime || Boolean(pendingAction)}>
              Open Candidate
            </button>
            <a href="/memory-lab.html">打开控制台日志</a>
          </div>
        ) : null}
      </section>

      <section className="companion-lab-chat-panel" aria-label="底部互动抽屉">
        <div className="companion-lab-drawer-handle" aria-hidden="true" />
        <article className="companion-lab-current-line" aria-label="当前台词框">
          <div className="companion-lab-event-pill">{currentLine.eventLabel}</div>
          <div className="companion-lab-line-speaker">
            <strong>{currentLine.speaker}</strong>
            <span aria-hidden="true">▾</span>
          </div>
          <div className="companion-lab-line-segments">
            {currentLine.segments.map((segment, index) => (
              <p key={`${index}_${segment}`}>{formatVisualDialogueSegment(segment, currentLine.voiceText)}</p>
            ))}
          </div>
          {initError ? <small className="companion-lab-error">{initError}</small> : null}
          {currentVoice ? <CompanionVoicePlayer presentation={currentVoice} /> : null}
          <div className="companion-lab-choice-row" aria-label="建议回应">
            {currentLine.choices.map((choice) => (
              <button
                type="button"
                key={choice.id}
                onClick={() => {
                  setInputText(choice.label)
                  setFreeInputOpen(true)
                }}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </article>

        {events.length > 0 ? (
          <details className="companion-lab-event-history">
            <summary>最近互动</summary>
            <div className="companion-lab-chat-feed">
              {events.slice(-6).map((event) => (
                <article className={`companion-lab-message ${event.role}`} key={event.id}>
                  <strong>{event.role === 'user' ? '你' : event.role === 'heroine' ? nagisaHeroinePersona.name : '系统'}</strong>
                  <p>{event.text}</p>
                  {event.meta ? <small>{event.meta}</small> : null}
                </article>
              ))}
            </div>
          </details>
        ) : null}

        {activeSessionId ? (
          <div className="companion-lab-active-chat">
            <input
              aria-label="主动会话回复"
              value={proactiveInput}
              onChange={(event) => setProactiveInput(event.target.value)}
              placeholder="继续回应她的主动消息"
            />
            <button
              type="button"
              onClick={continueActiveChat}
              disabled={!runtime || Boolean(pendingAction) || !proactiveInput.trim()}
            >
              Continue Active Chat
            </button>
          </div>
        ) : null}

        {freeInputOpen ? (
          <div className="companion-lab-composer">
            <textarea
              aria-label="和她说话"
              value={inputText}
              onChange={(event) => setInputText(event.target.value)}
              placeholder="自由对话和触摸反应会进入同一条会话流。"
            />
            <button type="button" onClick={sendPassiveReply} disabled={!runtime || Boolean(pendingAction) || !inputText.trim()}>
              {pendingAction === 'passive' ? '发送中' : '发送'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="companion-lab-free-input-toggle"
            onClick={() => setFreeInputOpen(true)}
          >
            回她一句
          </button>
        )}
      </section>

      <nav className="companion-lab-bottom-nav" aria-label="Companion navigation">
        <button type="button" className="active"><span>♛</span>主舞台</button>
        <button type="button"><span>☵</span>私聊</button>
        <button type="button"><span>▣</span>她今天</button>
        <button type="button"><span>✧</span>动态</button>
        <button type="button"><span>▤</span>回忆</button>
      </nav>
    </main>
  )

  async function refreshLifeState(source: MemoryLabRuntime, deck?: TouchReactionDeck) {
    if (!deck) {
      return
    }
    const state = await source.storage.heroineLifeStates.get(deck.basedOnLifeStateId)
    if (state) {
      setCurrentLifeState(state)
    }
  }

  function applyTouchCooldown(
    deck: TouchReactionDeck | undefined,
    hotspotId: string,
    gesture: TouchGesture,
    result: MemoryLabActionResult,
  ) {
    if (!deck) {
      return
    }
    const reaction = deck.reactions.find((item) => item.hotspotId === hotspotId && item.gesture === gesture)
    const hotspot = deck.hotspots.find((item) => item.id === hotspotId)
    const cooldownMs = result.touchLog?.outcome === 'boundary'
      ? 2_000
      : reaction?.cooldownMs ?? (hotspot?.target === 'body' ? 45_000 : 15_000)
    setTouchCooldowns((current) => ({
      ...current,
      [hotspotId]: Date.now() + cooldownMs,
    }))
  }
}

function CompanionVoicePlayer({ presentation }: { presentation: ReplyPresentation }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const voice = presentation.voice
  const canPlay = voice.status === 'ready' && Boolean(voice.audioUrl)

  const playVoice = useCallback(() => {
    const audio = audioRef.current
    if (!audio) {
      return
    }
    audio.currentTime = 0
    const playback = audio.play()
    if (playback && typeof playback.catch === 'function') {
      playback.catch(() => {
        // Browsers may block autoplay until the first user gesture.
      })
    }
  }, [])

  useEffect(() => {
    if (voice.status !== 'ready' || !voice.audioUrl) {
      return
    }
    playVoice()
  }, [playVoice, presentation.id, voice.audioUrl, voice.status])

  return (
    <div className={`companion-lab-voice-card ${voice.status}`}>
      {canPlay ? (
        <>
          <button type="button" aria-label="播放语音" onClick={playVoice}>▶</button>
          <audio ref={audioRef} aria-label="当前语音播放" preload="auto" src={voice.audioUrl} />
        </>
      ) : null}
      {voice.status !== 'ready' ? <small>{voice.error ?? voice.provider ?? voice.status}</small> : null}
    </div>
  )
}

function eventsFromResult(result: MemoryLabActionResult): CompanionEvent[] {
  const messageEvents = result.storageDiff.newMessages.map(messageToCompanionEvent)
  const directReplyEvent = result.reply ? [messageToCompanionEvent(result.reply)] : []
  const sessionEvents = result.session?.openingMessages.map(messageToCompanionEvent) ?? []
  const touchMeta = result.touchLog ? [{
    id: `${result.touchLog.id}_haptic`,
    role: 'system' as const,
    text: `haptic ${result.touchLog.hapticPattern}`,
    meta: `${result.touchLog.hotspotId}/${result.touchLog.gesture} -> ${result.touchLog.outcome} · ${result.touchLog.reason}`,
  }] : []
  const presentationEvents = result.storageDiff.newPresentations.map((presentation) => ({
    id: `${presentation.id}_voice`,
    role: 'system' as const,
    text: `voice ${presentation.voice.status}`,
    meta: presentation.voice.error ?? presentation.voice.requestId ?? presentation.voice.provider,
  }))
  const errorEvents = result.error ? [{
    id: `${result.action}_error_${Date.now()}`,
    role: 'system' as const,
    text: result.error,
    meta: result.action,
  }] : []
  const combined = [...messageEvents, ...directReplyEvent, ...sessionEvents, ...touchMeta, ...presentationEvents, ...errorEvents]
  return dedupeEvents(combined)
}

function selectCurrentVoicePresentation(
  result: MemoryLabActionResult | undefined,
  presentationId: string | undefined,
): ReplyPresentation | undefined {
  if (!presentationId) {
    return undefined
  }
  const presentations = result?.storageDiff.newPresentations ?? []
  const presentation = presentations.find((item) => item.id === presentationId)
  if (!presentation) {
    return undefined
  }
  return presentation.voice.status === 'ready' || presentation.voice.status === 'failed' || presentation.voice.error
    ? presentation
    : undefined
}

function messageToCompanionEvent(message: Message): CompanionEvent {
  return {
    id: message.id,
    role: message.role === 'user' ? 'user' : 'heroine',
    text: message.text,
    displaySegments: message.displaySegments,
    presentationId: message.presentationId,
    meta: message.source === 'touch' ? 'touch reaction' : message.source,
  }
}

function dedupeEvents(events: CompanionEvent[]): CompanionEvent[] {
  const seen = new Set<string>()
  return events.filter((event) => {
    if (seen.has(event.id)) {
      return false
    }
    seen.add(event.id)
    return true
  })
}

function buildCurrentLine(input: {
  events: CompanionEvent[]
  latestResult?: MemoryLabActionResult
  latestDeck?: TouchReactionDeck
}): CurrentLine {
  const heroineLine = selectCurrentHeroineLine(input)
  const latestUserLine = [...input.events].reverse().find((event) => event.role === 'user')
  const eventLabel = buildCurrentEventLabel(input.latestResult, input.latestDeck, latestUserLine)
  const fallbackText = '她正在这里。你可以点点场景里的东西，也可以回她一句。'
  const presentation = selectPresentationForLine(input.latestResult, heroineLine)
  const segments = heroineLine?.displaySegments?.length
    ? heroineLine.displaySegments
    : splitCompanionLine(heroineLine?.text ?? fallbackText)
  return {
    eventLabel,
    speaker: nagisaHeroinePersona.name,
    text: heroineLine?.text ?? fallbackText,
    segments,
    presentationId: heroineLine?.presentationId,
    voiceText: normalizeVoiceTextForVisualQuote(presentation?.voiceText),
    choices: buildSuggestedChoices(input.latestResult),
  }
}

function selectPresentationForLine(
  result: MemoryLabActionResult | undefined,
  line: CompanionEvent | undefined,
): ReplyPresentation | undefined {
  if (!line?.presentationId) {
    return undefined
  }
  return result?.storageDiff.newPresentations.find((presentation) => presentation.id === line.presentationId)
}

function selectCurrentHeroineLine(input: {
  events: CompanionEvent[]
  latestResult?: MemoryLabActionResult
}): CompanionEvent | undefined {
  if (input.latestResult?.reply?.role === 'heroine') {
    return messageToCompanionEvent(input.latestResult.reply)
  }
  const latestOpening = input.latestResult?.session?.openingMessages.at(-1)
  if (latestOpening) {
    return messageToCompanionEvent(latestOpening)
  }
  return [...input.events].reverse().find((event) => event.role === 'heroine')
}

function splitCompanionLine(text: string): string[] {
  const normalized = text.trim()
  if (!normalized) {
    return ['']
  }
  const byParagraph = normalized.split(/\n+/).map((segment) => segment.trim()).filter(Boolean)
  if (byParagraph.length > 1) {
    return byParagraph.slice(0, 4)
  }
  return [normalized]
}

function formatVisualDialogueSegment(segment: string, voiceText: string | undefined): string {
  void voiceText
  return segment
}

function normalizeVoiceTextForVisualQuote(text: string | undefined): string | undefined {
  const normalized = text?.trim()
  return normalized ? normalized : undefined
}

function buildCurrentEventLabel(
  result: MemoryLabActionResult | undefined,
  deck: TouchReactionDeck | undefined,
  latestUserLine: CompanionEvent | undefined,
): string {
  if (result?.touchLog) {
    const hotspot = deck?.hotspots.find((item) => item.id === result.touchLog?.hotspotId)
    return `你点了${hotspot?.label ?? result.touchLog.hotspotId}`
  }
  if (result?.action === 'open_proactive') {
    return '她主动找你'
  }
  if (latestUserLine?.text) {
    return '你回了她一句'
  }
  return '当前片段'
}

function buildSuggestedChoices(result: MemoryLabActionResult | undefined): CurrentLine['choices'] {
  if (result?.session?.choices.length) {
    return result.session.choices.slice(0, 2).map((choice) => ({
      id: choice.id,
      label: choice.label,
    }))
  }
  if (result?.touchLog?.hotspotId === 'notebook') {
    return [
      { id: 'casual', label: '顺手而已？' },
      { id: 'curious', label: '那给我也看看' },
    ]
  }
  if (result?.touchLog?.hotspotId === 'cup') {
    return [
      { id: 'taste', label: '那给我也来一口' },
      { id: 'soft', label: '你喜欢这个味道？' },
    ]
  }
  return [
    { id: 'soft', label: '我在听' },
    { id: 'warm', label: '再和我说说' },
  ]
}

function toVibrationPattern(pattern: string): VibratePattern {
  if (pattern === 'double_light') {
    return [18, 24, 18]
  }
  if (pattern === 'long_soft') {
    return 45
  }
  if (pattern === 'light_tick') {
    return 18
  }
  return 0
}

function getCompanionInteractionNow(): string {
  return new Date().toISOString()
}

function buildPresenceSummary(
  state: HeroineLifeState | undefined,
  deck: TouchReactionDeck | undefined,
): {
  activity: string
  location: string
  mood: string
  availability: string
  scene: string
  relationshipStage: string
} {
  const scene = deck?.scene ?? state?.location ?? 'room'
  return {
    activity: state?.currentActivity ?? '在桌前慢慢待着',
    location: formatLocation(state?.location ?? scene),
    mood: formatMood(state?.mood ?? state?.bodyState ?? 'calm'),
    availability: formatAvailability(state?.availability ?? 'available'),
    scene,
    relationshipStage: deck?.basedOnRelationshipStage ?? 'friend',
  }
}

function formatLocation(location: string): string {
  const labels: Record<string, string> = {
    room: '书桌前',
    dessert_shop: '甜品店',
    daily_life: '日常场景',
  }
  return labels[location] ?? location
}

function formatMood(mood: string): string {
  const labels: Record<string, string> = {
    calm: '平静',
    bright: '轻松',
    shy: '有点害羞',
    tired: '有点累',
    fragile: '需要慢一点',
  }
  return labels[mood] ?? mood
}

function formatAvailability(availability: string): string {
  const labels: Record<string, string> = {
    available: '可以聊',
    idle: '可以聊',
    busy: '稍微忙',
    resting: '想安静一下',
  }
  return labels[availability] ?? availability
}

function isHotspotCooling(hotspot: TouchHotspot, cooldowns: Record<string, number>): boolean {
  return (cooldowns[hotspot.id] ?? 0) > Date.now()
}

function formatHotspotLabel(hotspot: TouchHotspot): string {
  return hotspot.label
}

function loadCompanionImageConfig(runtimeEnv: RuntimeEnv): MemoryLabImageConfig {
  const envConfig = normalizeMemoryLabImageConfig({
    ...defaultMemoryLabImageConfig,
    apiKey: runtimeEnv.VITE_MEMORY_LAB_ARK_IMAGE_API_KEY ?? runtimeEnv.VITE_ARK_API_KEY ?? '',
    endpoint: runtimeEnv.VITE_MEMORY_LAB_ARK_IMAGE_ENDPOINT ?? defaultMemoryLabImageConfig.endpoint,
    model: runtimeEnv.VITE_MEMORY_LAB_ARK_IMAGE_MODEL ?? runtimeEnv.VITE_ARK_MODEL ?? defaultMemoryLabImageConfig.model,
  })
  if (typeof localStorage === 'undefined') {
    return envConfig
  }
  try {
    const raw = localStorage.getItem(memoryLabImageConfigStorageKey)
    return raw ? normalizeMemoryLabImageConfig(JSON.parse(raw) as Partial<MemoryLabImageConfig>) : envConfig
  } catch {
    return envConfig
  }
}
