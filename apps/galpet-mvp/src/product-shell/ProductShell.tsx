import { useCallback, useEffect, useRef, useState } from 'react'

import type { ProactiveSchedulerRun, ProactiveSchedulerTrigger } from '../brain/ProactiveScheduler'
import type {
  FeedPost,
  HerDayEvent,
  Message,
} from '../domain/types'
import type { Live2DPerformancePlan } from '../live2d/Live2DController'
import { clearLocalRuntimeConfig, saveLocalRuntimeConfig } from '../runtime/localRuntimeConfig'
import {
  checkProductAIConnection,
  checkProductLive2DAssetConnection,
  checkProductTTSConnection,
  idleProductConnectionCheck,
  type ProductConnectionCheckSection,
  type ProductConnectionCheckView,
} from './productConnectionChecks'
import {
  buildProductCoreLoopChecklist,
  buildProductRuntimeEvidence,
  formatPromptLogDuration,
  selectLatestMessageBoundHeroinePresentation,
  selectRecentProductPromptLogs,
} from './productEvidence'
import {
  formatProductPresentationLive2D,
  formatProductPresentationMouth,
  formatProductPresentationVoice,
  hasProductPresentationLive2DEvidence,
} from './productPresentationFormat'
import { emptyProductSnapshot, loadProductSnapshot, type ProductSnapshot } from './productSnapshot'
import { createProductSettingsDraft, toLocalRuntimeConfigInput, updateProductSettingsDraft, type ProductSettingsDraft } from './productSettings'
import { createProductShellRuntime, type ProductShellRuntime } from './productRuntime'
import {
  canReplayProductPresentationVoice,
  canSynthesizeProductPresentationVoice,
  replayProductPresentationVoice,
  synthesizeProductPresentationVoice,
  type ProductVoiceActionResult,
} from './productVoiceActions'
import { ProductLive2DStage, type ProductLive2DRendererMode } from './ProductLive2DStage'

const automaticSchedulerPollMs = 60 * 1000

export default function ProductShell() {
  const [lastLive2DPlan, setLastLive2DPlan] = useState<Live2DPerformancePlan>()
  const [lastPresentationLive2DPlan, setLastPresentationLive2DPlan] = useState<Live2DPerformancePlan>()
  const [snapshot, setSnapshot] = useState<ProductSnapshot>(emptyProductSnapshot)
  const [composerText, setComposerText] = useState('')
  const [busyLabel, setBusyLabel] = useState<string>()
  const [statusText, setStatusText] = useState('启动中')
  const [lastSchedulerRun, setLastSchedulerRun] = useState<ProactiveSchedulerRun>()
  const [runtime, setRuntime] = useState(() => createShellRuntime())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsDraft, setSettingsDraft] = useState(() => createProductSettingsDraft(runtime.config))
  const [live2DRendererMode, setLive2DRendererMode] = useState<ProductLive2DRendererMode>('fallback')
  const [live2DRendererDetail, setLive2DRendererDetail] = useState<string>()
  const [connectionChecks, setConnectionChecks] = useState(() => ({
    ai: idleProductConnectionCheck(),
    tts: idleProductConnectionCheck(),
    live2d: idleProductConnectionCheck(),
  }))
  const [connectionCheckInFlightCount, setConnectionCheckInFlightCount] = useState(0)
  const productActionInFlightRef = useRef(false)
  const connectionCheckInFlightCountRef = useRef(0)
  const connectionCheckRunningRef = useRef(false)
  const connectionCheckVersions = useRef({ ai: 0, tts: 0, live2d: 0 })
  const statusVersionRef = useRef(0)
  const latestPresentation = selectLatestMessageBoundHeroinePresentation({
    messages: snapshot.messages,
    presentations: snapshot.presentations,
  })
  const presentationVoiceStatus =
    runtime.ttsMode === 'real' ? (latestPresentation?.voice.status ?? 'idle') : '未配置真实 TTS'
  const presentationPlaybackStatus =
    runtime.ttsMode === 'real' ? (latestPresentation?.voice.playback?.status ?? 'idle') : '等待真实 TTS'
  const latestDecision = snapshot.decisions.at(-1)
  const runtimeEvidenceItems = buildProductRuntimeEvidence({
    promptLogs: snapshot.promptLogs,
    messages: snapshot.messages,
    presentations: snapshot.presentations,
    live2dRendererMode: live2DRendererMode,
    live2dRendererDetail: live2DRendererDetail,
  })
  const coreLoopChecklist = buildProductCoreLoopChecklist({
    aiMode: runtime.aiMode,
    ttsMode: runtime.ttsMode,
    live2dRendererMode: live2DRendererMode,
    live2dLastPresentationPlan: lastPresentationLive2DPlan,
    messages: snapshot.messages,
    events: snapshot.events,
    candidates: snapshot.candidates,
    sessions: snapshot.sessions,
    decisions: snapshot.decisions,
    actionDecisionLogs: snapshot.actionDecisionLogs,
    presentations: snapshot.presentations,
    promptLogs: snapshot.promptLogs,
    feedPosts: snapshot.feedPosts,
    memories: snapshot.memories,
    relationship: snapshot.relationship,
  })
  const coreLoopPassedCount = coreLoopChecklist.filter((item) => item.status === 'passed').length
  const hasAIRuntimeEvidence = coreLoopChecklist.some((item) => item.id === 'ai_runtime' && item.status === 'passed')
  const recentPromptLogs = selectRecentProductPromptLogs(snapshot.promptLogs)
  const recentActionDecisionLogs = snapshot.actionDecisionLogs.toReversed().slice(0, 5)
  const eventsById = new Map(snapshot.events.map((event) => [event.id, event]))
  const messagesById = new Map(snapshot.messages.map((message) => [message.id, message]))
  const presentationsById = new Map(snapshot.presentations.map((presentation) => [presentation.id, presentation]))
  const connectionCheckRunning =
    connectionCheckInFlightCount > 0 ||
    connectionChecks.ai.status === 'checking' ||
    connectionChecks.tts.status === 'checking' ||
    connectionChecks.live2d.status === 'checking'
  const productBusy = Boolean(busyLabel) || productActionInFlightRef.current || connectionCheckRunning
  const settingsMutationDisabled = productBusy
  const live2DRendererStatus = formatLive2DRendererStatus(live2DRendererMode)
  const stageStatusText = !runtime.brain && statusText === '启动中' ? 'AI 未配置' : statusText
  const conversationStatus = busyLabel ?? (runtime.brain ? (hasAIRuntimeEvidence ? 'online' : '等待 AI 实跑') : '需要真实 AI 配置')

  const updateLive2DRendererState = useCallback((mode: ProductLive2DRendererMode, detail?: string) => {
    setLive2DRendererMode(mode)
    setLive2DRendererDetail(detail)
    if (mode !== 'real') {
      setLastPresentationLive2DPlan(undefined)
    }
  }, [])

  function createShellRuntime(): ProductShellRuntime {
    const runtimeBox: { value?: ProductShellRuntime } = {}
    const createdRuntime = createProductShellRuntime(import.meta.env, {
      onLive2DPlan(plan) {
        setLastLive2DPlan({ ...plan })
        if (isPresentationLive2DPlan(plan)) {
          setLastPresentationLive2DPlan({ ...plan })
        }
      },
      onPlaybackSettled: async (storage) => {
        if (runtimeBox.value) {
          setSnapshot(await loadProductSnapshot(runtimeBox.value, storage))
        }
      },
    })
    runtimeBox.value = createdRuntime
    return createdRuntime
  }

  const refreshSnapshot = useCallback(async () => {
    setSnapshot(await loadProductSnapshot(runtime))
  }, [runtime])

  function setProductActionStatus(text: string) {
    statusVersionRef.current += 1
    setStatusText(text)
  }

  async function getPassiveUserActionStatus(messageId: string): Promise<string> {
    const logs = await runtime.storage.actionDecisionLogs.list()
    const decision = logs
      .filter((log) => log.phase === 'passive_reply' && log.targetIds.includes(messageId))
      .toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
    if (decision?.action === 'wait') {
      return '等待补充'
    }
    if (decision?.action === 'send_image') {
      return '图片动作待处理'
    }
    return '已记录'
  }

  useEffect(() => {
    connectionCheckRunningRef.current = connectionCheckRunning
  }, [connectionCheckRunning])

  const runScheduler = useCallback(
    async (trigger: ProactiveSchedulerTrigger) => {
      if (productActionInFlightRef.current || connectionCheckRunningRef.current) {
        setStatusText(connectionCheckRunningRef.current ? '连接自检中' : '操作进行中')
        await refreshSnapshot()
        return
      }

      if (!runtime.brain) {
        setStatusText('AI 未配置')
        await refreshSnapshot()
        return
      }

    setBusyLabel(trigger === 'startup' ? '同步日程' : '检查主动联系')
    const statusVersionAtStart = statusVersionRef.current
    try {
      const run = await runtime.scheduler.runDue({
        now: new Date().toISOString(),
        trigger,
        tick: (now) => runtime.brain!.tick({ now }),
      })
      setLastSchedulerRun(run)
      if (statusVersionRef.current === statusVersionAtStart && !(trigger === 'startup' && statusVersionRef.current > 0)) {
        setStatusText(toSchedulerStatus(run))
      }
      } catch (error) {
        setStatusText(toErrorText(error))
      } finally {
        setBusyLabel(undefined)
        await refreshSnapshot()
      }
    },
    [refreshSnapshot, runtime],
  )

  useEffect(() => {
    let cancelled = false
    const timeoutId = window.setTimeout(() => {
      if (!cancelled) {
        void refreshSnapshot().then(() => runScheduler('startup'))
      }
    }, 0)
    const intervalId = runtime.brain
      ? window.setInterval(() => {
          if (!cancelled) {
            void runScheduler('interval')
          }
        }, automaticSchedulerPollMs)
      : undefined

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
      if (intervalId !== undefined) {
        window.clearInterval(intervalId)
      }
      runtime.close()
    }
  }, [refreshSnapshot, runScheduler, runtime])

  async function sendMessage() {
    const text = composerText.trim()
    if (!text || !runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction(snapshot.activeSession ? '回复主动会话' : '生成回复')
    if (!finishProductAction) {
      return
    }

    setComposerText('')
    setLastPresentationLive2DPlan(undefined)
    try {
      if (snapshot.activeSession) {
        await runtime.brain.receiveProactiveMessage({
          sessionId: snapshot.activeSession.id,
          text,
          now: new Date().toISOString(),
        })
        setProductActionStatus('已回复')
      } else {
        const message = await runtime.brain.receiveUserMessage({ text, now: new Date().toISOString() })
        setProductActionStatus(message.role === 'heroine' ? '已回复' : await getPassiveUserActionStatus(message.id))
      }
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function openPrompt() {
    if (!snapshot.prompt || !runtime.brain || !snapshot.prompt.canOpen) {
      return
    }

    const finishProductAction = beginProductAction('打开主动消息')
    if (!finishProductAction) {
      return
    }

    try {
      setLastPresentationLive2DPlan(undefined)
      await runtime.brain.openProactiveCandidate({
        candidateId: snapshot.prompt.candidateId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('主动会话已打开')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function dismissPrompt() {
    if (!snapshot.prompt || !runtime.brain || !snapshot.prompt.canDismiss) {
      return
    }

    const finishProductAction = beginProductAction('忽略主动消息')
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.dismissProactiveCandidate({
        candidateId: snapshot.prompt.candidateId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('主动消息已忽略')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function chooseSessionChoice(choiceId: string) {
    if (!snapshot.activeSession || !runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('生成分支回复')
    if (!finishProductAction) {
      return
    }

    try {
      setLastPresentationLive2DPlan(undefined)
      await runtime.brain.chooseProactiveChoice({
        sessionId: snapshot.activeSession.id,
        choiceId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('已回复选项')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function endSession() {
    if (!snapshot.activeSession || !runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('结束主动会话')
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.endProactiveSession({
        sessionId: snapshot.activeSession.id,
        now: new Date().toISOString(),
      })
      setProductActionStatus('会话已结束')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function publishFeed(eventId: string) {
    if (!runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('发布动态')
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.publishFeedFromEvent({
        eventId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('动态已发布')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function dismissDayEvent(eventId: string) {
    if (!runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('忽略日程')
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.dismissHerDayEvent({
        eventId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('这件事已忽略')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function likeFeedPost(feedPostId: string) {
    if (!runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('回应动态')
    if (!finishProductAction) {
      return
    }

    try {
      setLastPresentationLive2DPlan(undefined)
      await runtime.brain.likeFeedPost({
        feedPostId,
        now: new Date().toISOString(),
      })
      setProductActionStatus('已回到私聊')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function forgetMemory(memoryId: string) {
    if (!runtime.brain) {
      return
    }

    const finishProductAction = beginProductAction('忘记记忆')
    if (!finishProductAction) {
      return
    }

    try {
      await runtime.brain.forgetMemory({ memoryId })
      setProductActionStatus('记忆已删除')
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function replayVoice(presentationId: string) {
    const finishProductAction = beginProductAction('重播语音')
    if (!finishProductAction) {
      return
    }

    try {
      setLastPresentationLive2DPlan(undefined)
      const result = await replayProductPresentationVoice({
        presentationId,
        storage: runtime.storage,
        audioStore: runtime.audioStore,
        audioPlayer: runtime.audioPlayer,
        live2d: runtime.live2d,
        onPlaybackSettled: refreshSnapshot,
      })
      setProductActionStatus(toVoiceActionStatus(result, '语音重播'))
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function synthesizeVoice(presentationId: string) {
    const finishProductAction = beginProductAction('补生成语音')
    if (!finishProductAction) {
      return
    }

    try {
      setLastPresentationLive2DPlan(undefined)
      const result = await synthesizeProductPresentationVoice({
        presentationId,
        storage: runtime.storage,
        presentation: runtime.presentation,
        ttsMode: runtime.ttsMode,
      })
      setProductActionStatus(toVoiceActionStatus(result, '语音补生成'))
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      await refreshSnapshot()
      finishProductAction()
    }
  }

  async function saveSettings() {
    const finishProductAction = beginProductAction('保存配置')
    if (!finishProductAction) {
      return
    }

    try {
      saveLocalRuntimeConfig(toLocalRuntimeConfigInput(settingsDraft))
      const nextRuntime = createShellRuntime()
      setRuntime(nextRuntime)
      resetLive2DPlanState()
      setSettingsDraft(createProductSettingsDraft(nextRuntime.config))
      resetAllConnectionChecks()
      setProductActionStatus('配置已保存')
      setSnapshot(await loadProductSnapshot(nextRuntime))
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      finishProductAction()
    }
  }

  async function clearSettings() {
    const finishProductAction = beginProductAction('清除配置')
    if (!finishProductAction) {
      return
    }

    try {
      clearLocalRuntimeConfig()
      const nextRuntime = createShellRuntime()
      setRuntime(nextRuntime)
      resetLive2DPlanState()
      setSettingsDraft(createProductSettingsDraft(nextRuntime.config))
      resetAllConnectionChecks()
      setProductActionStatus('配置已清除')
      setSnapshot(await loadProductSnapshot(nextRuntime))
    } catch (error) {
      setProductActionStatus(toErrorText(error))
    } finally {
      finishProductAction()
    }
  }

  function isProductActionBlocked(): boolean {
    return Boolean(busyLabel) || productActionInFlightRef.current || connectionCheckRunningRef.current
  }

  function beginProductAction(label: string): (() => void) | undefined {
    if (isProductActionBlocked()) {
      return undefined
    }

    productActionInFlightRef.current = true
    setBusyLabel(label)

    return () => {
      productActionInFlightRef.current = false
      setBusyLabel(undefined)
    }
  }

  function setConnectionCheck(section: ProductConnectionCheckSection, view: ProductConnectionCheckView): number {
    connectionCheckVersions.current[section] += 1
    const version = connectionCheckVersions.current[section]
    setConnectionChecks((current) => ({
      ...current,
      [section]: view,
    }))
    return version
  }

  function resetConnectionCheck(section: ProductConnectionCheckSection) {
    setConnectionCheck(section, idleProductConnectionCheck())
  }

  function resetAllConnectionChecks() {
    connectionCheckVersions.current.ai += 1
    connectionCheckVersions.current.tts += 1
    connectionCheckVersions.current.live2d += 1
    setConnectionChecks({
      ai: idleProductConnectionCheck(),
      tts: idleProductConnectionCheck(),
      live2d: idleProductConnectionCheck(),
    })
  }

  function resetLive2DPlanState() {
    setLastLive2DPlan(undefined)
    setLastPresentationLive2DPlan(undefined)
  }

  function isConnectionCheckCurrent(section: ProductConnectionCheckSection, version: number): boolean {
    return connectionCheckVersions.current[section] === version
  }

  function beginConnectionCheckRequest(): () => void {
    connectionCheckInFlightCountRef.current += 1
    connectionCheckRunningRef.current = true
    setConnectionCheckInFlightCount(connectionCheckInFlightCountRef.current)

    return () => {
      connectionCheckInFlightCountRef.current = Math.max(0, connectionCheckInFlightCountRef.current - 1)
      connectionCheckRunningRef.current = connectionCheckInFlightCountRef.current > 0
      setConnectionCheckInFlightCount(connectionCheckInFlightCountRef.current)
    }
  }

  async function checkAIConnection() {
    if (isProductActionBlocked()) {
      return
    }

    const checkVersion = setConnectionCheck('ai', { status: 'checking', detail: 'AI 连接测试中' })
    const finishConnectionCheck = beginConnectionCheckRequest()
    try {
      const result = await checkProductAIConnection(settingsDraft)
      if (!isConnectionCheckCurrent('ai', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({ ...current, ai: result }))
    } finally {
      finishConnectionCheck()
    }
  }

  async function checkTTSConnection() {
    if (isProductActionBlocked()) {
      return
    }

    const checkVersion = setConnectionCheck('tts', { status: 'checking', detail: 'TTS 连接测试中' })
    const finishConnectionCheck = beginConnectionCheckRequest()
    try {
      const result = await checkProductTTSConnection(settingsDraft)
      if (!isConnectionCheckCurrent('tts', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({ ...current, tts: result }))
    } finally {
      finishConnectionCheck()
    }
  }

  async function checkLive2DAssetConnection() {
    if (isProductActionBlocked()) {
      return
    }

    const checkVersion = setConnectionCheck('live2d', { status: 'checking', detail: 'Live2D 模型检查中' })
    const finishConnectionCheck = beginConnectionCheckRequest()
    try {
      const result = await checkProductLive2DAssetConnection(settingsDraft)
      if (!isConnectionCheckCurrent('live2d', checkVersion)) {
        return
      }
      setConnectionChecks((current) => ({ ...current, live2d: result }))
    } finally {
      finishConnectionCheck()
    }
  }

  function updateSettingsDraft<K extends keyof ProductSettingsDraft>(key: K, value: ProductSettingsDraft[K]) {
    setSettingsDraft((draft) => updateProductSettingsDraft(draft, key, value))
    const section = getConnectionCheckSectionForDraftKey(key)
    if (section) {
      resetConnectionCheck(section)
    }
  }

  const canSend = Boolean(composerText.trim() && runtime.brain && !productBusy)

  return (
    <main className="product-shell">
      <section className="pet-stage" aria-label="character stage">
        <ProductLive2DStage
          modelUrl={runtime.config.live2d.modelUrl}
          cubismCoreUrl={runtime.config.live2d.cubismCoreUrl}
          live2d={runtime.live2d}
          onRendererModeChange={updateLive2DRendererState}
        />
        <div className="pet-state">
          <h1>{runtime.summary.persona.name}</h1>
          <p>{stageStatusText}</p>
          <dl aria-label="runtime state">
            <div>
              <dt>AI</dt>
              <dd>{runtime.summary.ai.configured ? runtime.summary.ai.providerLabel : '未配置'}</dd>
            </div>
            <div>
              <dt>语音</dt>
              <dd>{runtime.ttsMode === 'real' ? runtime.summary.tts.cluster : '未配置'}</dd>
            </div>
            <div>
              <dt>L2D</dt>
              <dd>{live2DRendererStatus}</dd>
            </div>
            <div>
              <dt>动作</dt>
              <dd>{formatLive2DPlanSummary(lastLive2DPlan)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="product-grid">
        <section className="conversation-panel" aria-label="conversation">
          <header>
            <h2>{snapshot.activeSession ? '主动会话' : '对话'}</h2>
            <span>{conversationStatus}</span>
          </header>
          <div className="message-list">
            {snapshot.messages.length === 0 ? (
              <p className="empty-line">还没有消息</p>
            ) : (
              snapshot.messages.slice(-14).map((message) => {
                const presentation = message.presentationId ? presentationsById.get(message.presentationId) : undefined

                return (
                  <article className={`message-bubble message-bubble--${message.role}`} key={message.id}>
                    <span>{message.role === 'user' ? '你' : runtime.summary.persona.name}</span>
                    <p>{message.text}</p>
                    {presentation ? (
                      <div className="message-presentation" aria-label="message presentation">
                        <span>{formatProductPresentationVoice(presentation)}</span>
                        <span>{formatProductPresentationLive2D(presentation)}</span>
                        <span>{formatProductPresentationMouth(presentation)}</span>
                        <div className="message-presentation__actions">
                          {canReplayProductPresentationVoice(presentation) ? (
                            <button disabled={productBusy} type="button" onClick={() => void replayVoice(presentation.id)}>
                              重播语音
                            </button>
                          ) : null}
                          {canSynthesizeProductPresentationVoice(presentation, runtime.ttsMode) ? (
                            <button disabled={productBusy} type="button" onClick={() => void synthesizeVoice(presentation.id)}>
                              补生成语音
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </article>
                )
              })
            )}
          </div>
          {snapshot.activeSession ? (
            <div className="choice-row" aria-label="session choices">
              {snapshot.activeSession.choices
                .filter((choice) => !snapshot.activeSession?.usedChoiceIds?.includes(choice.id))
                .map((choice) => (
                  <button key={choice.id} disabled={productBusy} onClick={() => chooseSessionChoice(choice.id)}>
                    {choice.label}
                  </button>
                ))}
              <button disabled={productBusy} onClick={endSession}>
                结束
              </button>
            </div>
          ) : null}
          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault()
              void sendMessage()
            }}
          >
            <input
              aria-label="message"
              disabled={!runtime.brain || productBusy}
              onChange={(event) => setComposerText(event.target.value)}
              placeholder={runtime.brain ? '发一条消息' : '需要真实 AI 配置'}
              value={composerText}
            />
            <button disabled={!canSend} type="submit">
              发送
            </button>
          </form>
        </section>

        <aside className="side-panel" aria-label="daily loop">
          <section className="settings-panel" aria-label="runtime settings">
            <header>
              <h2>运行配置</h2>
              <button onClick={() => setSettingsOpen((value) => !value)}>{settingsOpen ? '收起' : '配置'}</button>
            </header>
            {settingsOpen ? (
              <form
                className="settings-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void saveSettings()
                }}
              >
                <label>
                  <span>AI Provider</span>
                  <select
                    value={settingsDraft.aiProvider}
                    onChange={(event) => updateSettingsDraft('aiProvider', event.target.value as ProductSettingsDraft['aiProvider'])}
                  >
                    <option value="deepseek">DeepSeek</option>
                    <option value="ark">Ark</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label>
                  <span>AI Key</span>
                  <input
                    autoComplete="off"
                    type="password"
                    value={settingsDraft.aiApiKey}
                    onChange={(event) => updateSettingsDraft('aiApiKey', event.target.value)}
                  />
                </label>
                <label>
                  <span>AI Model</span>
                  <input value={settingsDraft.aiModel} onChange={(event) => updateSettingsDraft('aiModel', event.target.value)} />
                </label>
                <label>
                  <span>AI Base URL</span>
                  <input value={settingsDraft.aiBaseUrl} onChange={(event) => updateSettingsDraft('aiBaseUrl', event.target.value)} />
                </label>
                <label>
                  <span>TTS App ID</span>
                  <input
                    autoComplete="off"
                    type="password"
                    value={settingsDraft.ttsAppId}
                    onChange={(event) => updateSettingsDraft('ttsAppId', event.target.value)}
                  />
                </label>
                <label>
                  <span>TTS Token</span>
                  <input
                    autoComplete="off"
                    type="password"
                    value={settingsDraft.ttsToken}
                    onChange={(event) => updateSettingsDraft('ttsToken', event.target.value)}
                  />
                </label>
                <label>
                  <span>Voice Type</span>
                  <input
                    autoComplete="off"
                    type="password"
                    value={settingsDraft.ttsVoiceType}
                    onChange={(event) => updateSettingsDraft('ttsVoiceType', event.target.value)}
                  />
                </label>
                <label>
                  <span>TTS Cluster</span>
                  <input value={settingsDraft.ttsCluster} onChange={(event) => updateSettingsDraft('ttsCluster', event.target.value)} />
                </label>
                <label>
                  <span>TTS Endpoint</span>
                  <input value={settingsDraft.ttsEndpoint} onChange={(event) => updateSettingsDraft('ttsEndpoint', event.target.value)} />
                </label>
                <label>
                  <span>名字</span>
                  <input value={settingsDraft.heroineName} onChange={(event) => updateSettingsDraft('heroineName', event.target.value)} />
                </label>
                <label>
                  <span>人格</span>
                  <textarea value={settingsDraft.heroineProfile} onChange={(event) => updateSettingsDraft('heroineProfile', event.target.value)} />
                </label>
                <label>
                  <span>语气</span>
                  <textarea
                    value={settingsDraft.heroineSpeakingStyle}
                    onChange={(event) => updateSettingsDraft('heroineSpeakingStyle', event.target.value)}
                  />
                </label>
                <label>
                  <span>Live2D Model URL</span>
                  <input value={settingsDraft.live2dModelUrl} onChange={(event) => updateSettingsDraft('live2dModelUrl', event.target.value)} />
                </label>
                <label>
                  <span>Live2D Cubism Core URL</span>
                  <input
                    value={settingsDraft.live2dCubismCoreUrl}
                    onChange={(event) => updateSettingsDraft('live2dCubismCoreUrl', event.target.value)}
                  />
                </label>
                <label className="settings-check">
                  <input
                    checked={settingsDraft.quietHoursEnabled}
                    type="checkbox"
                    onChange={(event) => updateSettingsDraft('quietHoursEnabled', event.target.checked)}
                  />
                  <span>静默时段</span>
                </label>
                <div className="settings-hours">
                  <label>
                    <span>开始</span>
                    <input
                      max="23"
                      min="0"
                      type="number"
                      value={settingsDraft.quietHoursStart}
                      onChange={(event) => updateSettingsDraft('quietHoursStart', event.target.value)}
                    />
                  </label>
                  <label>
                    <span>结束</span>
                    <input
                      max="23"
                      min="0"
                      type="number"
                      value={settingsDraft.quietHoursEnd}
                      onChange={(event) => updateSettingsDraft('quietHoursEnd', event.target.value)}
                    />
                  </label>
                </div>
                <div className="settings-actions">
                  <button disabled={settingsMutationDisabled || connectionChecks.ai.status === 'checking'} type="button" onClick={() => void checkAIConnection()}>
                    测试 AI 连接
                  </button>
                  <button
                    disabled={settingsMutationDisabled || connectionChecks.tts.status === 'checking'}
                    type="button"
                    onClick={() => void checkTTSConnection()}
                  >
                    测试 TTS 连接
                  </button>
                  <button
                    disabled={settingsMutationDisabled || connectionChecks.live2d.status === 'checking'}
                    type="button"
                    onClick={() => void checkLive2DAssetConnection()}
                  >
                    测试 Live2D 模型
                  </button>
                  <button disabled={settingsMutationDisabled} type="submit">
                    保存
                  </button>
                  <button disabled={settingsMutationDisabled} type="button" onClick={() => void clearSettings()}>
                    清除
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
                  <div className={connectionChecks.live2d.status}>
                    <dt>Live2D check</dt>
                    <dd>{connectionChecks.live2d.detail}</dd>
                  </div>
                </dl>
              </form>
            ) : (
              <dl className="settings-summary">
                <div>
                  <dt>Provider</dt>
                  <dd>{runtime.summary.ai.configured ? runtime.summary.ai.providerLabel : '未配置'}</dd>
                </div>
                <div>
                  <dt>Model</dt>
                  <dd>{runtime.summary.ai.configured ? runtime.summary.ai.model : '待配置'}</dd>
                </div>
                <div>
                  <dt>TTS</dt>
                  <dd>{runtime.summary.tts.configured ? runtime.summary.tts.cluster : '未配置'}</dd>
                </div>
                <div>
                  <dt>Live2D</dt>
                  <dd>{runtime.summary.live2d.configured ? '模型+Core已配置' : '未配置'}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="prompt-panel" aria-label="proactive prompt">
            <header>
              <h2>主动联系</h2>
              <button disabled={!runtime.brain || productBusy} onClick={() => void runScheduler('interval')}>
                检查
              </button>
            </header>
            {snapshot.prompt ? (
              <article>
                <h3>{snapshot.prompt.title}</h3>
                <p>{snapshot.prompt.body}</p>
                <div className="prompt-actions">
                  <button disabled={!snapshot.prompt.canOpen || productBusy} onClick={() => void openPrompt()}>
                    打开
                  </button>
                  {snapshot.prompt.canDismiss ? (
                    <button disabled={productBusy} onClick={() => void dismissPrompt()}>
                      忽略通知
                    </button>
                  ) : null}
                </div>
              </article>
            ) : (
              <p className="empty-line">{runtime.brain ? '暂无主动消息' : '需要真实 AI 配置后检查主动联系'}</p>
            )}
          </section>

          <section className="day-panel" aria-label="her day">
            <header>
              <h2>她今天</h2>
              <span>{latestDecision?.reason ?? lastSchedulerRun?.status ?? '待同步'}</span>
            </header>
            <div className="event-list">
              {snapshot.events.length === 0 ? (
                <p className="empty-line">{runtime.brain ? '暂无日程' : '需要真实 AI 配置后同步她今天'}</p>
              ) : (
                snapshot.events.slice(0, 6).map((event) => (
                  <article key={event.id}>
                    <strong>{event.title}</strong>
                    <span>{event.status}</span>
                    <p>{event.summary}</p>
                    <div className="event-actions">
                      <button
                        disabled={!runtime.brain || productBusy || !canPublishFeedEvent(event)}
                        onClick={() => void publishFeed(event.id)}
                      >
                        发动态
                      </button>
                      {canDismissDayEvent(event) ? (
                        <button disabled={!runtime.brain || productBusy} onClick={() => void dismissDayEvent(event.id)}>
                          忽略这件事
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>

          <section className="feed-panel" aria-label="feed">
            <header>
              <h2>动态</h2>
              <span>{snapshot.feedPosts.length}</span>
            </header>
            <div className="feed-list">
              {snapshot.feedPosts.length === 0 ? (
                <p className="empty-line">暂无动态</p>
              ) : (
                snapshot.feedPosts.map((post) => {
                  const backingEvent = eventsById.get(post.eventId)

                  return (
                    <article key={post.id}>
                      <strong>{backingEvent?.title ?? post.eventId}</strong>
                      <p>{post.text}</p>
                      {post.media.length > 0 ? (
                        <div className="feed-media-list">
                          {post.media.map((media, index) => (
                            <div className="feed-media-item" key={`${post.id}-${media.kind}-${index}`}>
                              {media.kind === 'image' && media.url ? <img alt={media.description} src={media.url} /> : null}
                              {media.kind === 'link' && media.url ? (
                                <a href={media.url} rel="noreferrer" target="_blank">
                                  {media.description}
                                </a>
                              ) : (
                                <span>{`${media.kind}：${media.description}`}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      <button
                        disabled={!runtime.brain || productBusy || !canLikeFeedPost(post, backingEvent)}
                        onClick={() => void likeFeedPost(post.id)}
                      >
                        {getFeedPostActionLabel(post)}
                      </button>
                    </article>
                  )
                })
              )}
            </div>
          </section>

          <section className="relationship-panel" aria-label="relationship">
            <header>
              <h2>关系</h2>
              <span>{snapshot.relationship?.stage ?? 'none'}</span>
            </header>
            {snapshot.relationship ? (
              <dl className="relationship-metrics">
                <div>
                  <dt>好感</dt>
                  <dd>{snapshot.relationship.affection}</dd>
                </div>
                <div>
                  <dt>信任</dt>
                  <dd>{snapshot.relationship.trust}</dd>
                </div>
                <div>
                  <dt>熟悉</dt>
                  <dd>{snapshot.relationship.familiarity}</dd>
                </div>
                <div>
                  <dt>心情</dt>
                  <dd>{snapshot.relationship.mood}</dd>
                </div>
              </dl>
            ) : (
              <p className="empty-line">暂无关系状态</p>
            )}
          </section>

          <section className="memory-panel" aria-label="memory">
            <header>
              <h2>长期记忆</h2>
              <span>{snapshot.memories.length}</span>
            </header>
            <div className="memory-list">
              {snapshot.memories.length === 0 ? (
                <p className="empty-line">暂无长期记忆</p>
              ) : (
                snapshot.memories.map((memory) => {
                  const evidenceMessages = memory.evidenceMessageIds
                    .map((messageId) => messagesById.get(messageId))
                    .filter((message): message is Message => Boolean(message))

                  return (
                    <article key={memory.id}>
                      <strong>{memory.summary}</strong>
                      <dl>
                        <div>
                          <dt>kind</dt>
                          <dd>{memory.kind}</dd>
                        </div>
                        <div>
                          <dt>confidence</dt>
                          <dd>{formatConfidence(memory.confidence)}</dd>
                        </div>
                        <div>
                          <dt>evidence</dt>
                          <dd>{memory.evidenceMessageIds.length}</dd>
                        </div>
                      </dl>
                      {evidenceMessages.length > 0 ? (
                        <ul>
                          {evidenceMessages.slice(0, 2).map((message) => (
                            <li key={`${memory.id}-${message.id}`}>{limitEvidenceText(message.text)}</li>
                          ))}
                        </ul>
                      ) : null}
                      <button disabled={!runtime.brain || productBusy} onClick={() => void forgetMemory(memory.id)}>
                        忘记
                      </button>
                    </article>
                  )
                })
              )}
            </div>
          </section>

          <section className="voice-panel" aria-label="presentation state">
            <header>
              <h2>表现</h2>
              <span>{presentationVoiceStatus}</span>
            </header>
            <dl>
              <div>
                <dt>渲染</dt>
                <dd>{live2DRendererStatus}</dd>
              </div>
              <div>
                <dt>表情</dt>
                <dd>{latestPresentation && hasProductPresentationLive2DEvidence(latestPresentation) ? latestPresentation.live2d.expression : '等待证据'}</dd>
              </div>
              <div>
                <dt>动作</dt>
                <dd>{latestPresentation && hasProductPresentationLive2DEvidence(latestPresentation) ? latestPresentation.live2d.speakingMotion : '等待证据'}</dd>
              </div>
              <div>
                <dt>播放</dt>
                <dd>{presentationPlaybackStatus}</dd>
              </div>
            </dl>
          </section>

          <section className="core-loop-panel" aria-label="core loop checklist">
            <header>
              <h2>闭环验收</h2>
              <span>{`${coreLoopPassedCount}/${coreLoopChecklist.length}`}</span>
            </header>
            <div className="core-loop-list">
              {coreLoopChecklist.map((item) => (
                <article className={`core-loop-item core-loop-item--${item.status}`} key={item.id}>
                  <div>
                    <strong>{item.label}</strong>
                    <span>{item.status}</span>
                  </div>
                  <p>{item.detail}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="evidence-panel" aria-label="runtime evidence">
            <header>
              <h2>链路证据</h2>
              <span>{snapshot.promptLogs.length}</span>
            </header>
            <div className="evidence-list">
              {runtimeEvidenceItems.map((item) => (
                <span className={`evidence-chip evidence-chip--${item.tone}`} key={item.id}>
                  {`${item.label} ${item.detail}`}
                </span>
              ))}
            </div>
            <ol aria-label="prompt logs" className="prompt-log-list">
              {recentPromptLogs.length === 0 ? (
                <li>none</li>
              ) : (
                recentPromptLogs.map((log) => (
                  <li className={`prompt-log-list__item prompt-log-list__item--${log.status}`} key={log.id}>
                    <span>{`${log.kind} ${log.status}`}</span>
                    <time dateTime={log.startedAt}>{formatPromptLogTime(log.startedAt)}</time>
                    {log.requestId ? <small>{`req ${log.requestId}`}</small> : null}
                    {log.durationMs !== undefined ? <small>{formatPromptLogDuration(log.durationMs)}</small> : null}
                    {log.error ? <small>{log.error}</small> : null}
                  </li>
                ))
              )}
            </ol>
            <section aria-label="action decision logs" className="action-decision-log-panel">
              <header>
                <h3>行动决策中枢</h3>
                <span>{snapshot.actionDecisionLogs.length}</span>
              </header>
              <ol className="prompt-log-list">
                {recentActionDecisionLogs.length === 0 ? (
                  <li>none</li>
                ) : (
                  recentActionDecisionLogs.map((log) => (
                    <li className="prompt-log-list__item" key={log.id}>
                      <span>{`${log.phase} ${log.action} / ${log.toolName}`}</span>
                      <time dateTime={log.createdAt}>{formatPromptLogTime(log.createdAt)}</time>
                      <small>{log.reason}</small>
                    </li>
                  ))
                )}
              </ol>
            </section>
          </section>
        </aside>
      </section>
    </main>
  )
}

function canPublishFeedEvent(event: HerDayEvent): boolean {
  return (
    !event.publishedFeedPostId &&
    event.status !== 'dismissed' &&
    new Date().getTime() >= new Date(event.timeWindow.start).getTime()
  )
}

function canDismissDayEvent(event: HerDayEvent): boolean {
  return event.status === 'active' || event.status === 'planned'
}

function canLikeFeedPost(post: FeedPost, event: HerDayEvent | undefined): boolean {
  return Boolean(event) && event?.status !== 'dismissed' && !post.backflowMessageId
}

function formatLive2DRendererStatus(mode: ProductLive2DRendererMode): string {
  if (mode === 'real') {
    return '真实 Live2D'
  }
  if (mode === 'loading') {
    return '加载真实 Live2D'
  }
  if (mode === 'failed') {
    return 'fallback（Live2D 加载失败）'
  }

  return 'fallback（未接真实 Live2D）'
}

function formatLive2DPlanSummary(plan: Live2DPerformancePlan | undefined): string {
  return plan ? `${plan.expression} / ${plan.speakingMotion} / ${plan.mouth}` : 'idle'
}

function isPresentationLive2DPlan(plan: Live2DPerformancePlan): boolean {
  return plan.mouth === 'audio' || plan.speakingMotion !== 'idle'
}

function getFeedPostActionLabel(post: FeedPost): string {
  if (post.backflowMessageId) {
    return '已回应'
  }

  return post.liked ? '重试回应' : '喜欢'
}

function getConnectionCheckSectionForDraftKey(key: keyof ProductSettingsDraft): ProductConnectionCheckSection | undefined {
  if (key === 'aiProvider' || key === 'aiApiKey' || key === 'aiModel' || key === 'aiBaseUrl') {
    return 'ai'
  }
  if (key === 'ttsAppId' || key === 'ttsToken' || key === 'ttsVoiceType' || key === 'ttsCluster' || key === 'ttsEndpoint') {
    return 'tts'
  }
  if (key === 'live2dModelUrl' || key === 'live2dCubismCoreUrl') {
    return 'live2d'
  }
  return undefined
}

function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)}%`
}

function limitEvidenceText(text: string): string {
  return text.length > 48 ? `${text.slice(0, 48)}...` : text
}

function formatPromptLogTime(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function toSchedulerStatus(run: ProactiveSchedulerRun): string {
  if (run.status === 'skipped') {
    return run.reason === 'cooldown' ? '日程冷却中' : '日程同步中'
  }

  return run.result.bestCandidate ? '有新的主动消息' : run.result.reason
}

function toVoiceActionStatus(result: ProductVoiceActionResult, label: string): string {
  if (result.status === 'missing') {
    return '语音记录不存在'
  }
  if (result.status === 'unavailable') {
    return `${label}不可用`
  }
  if (result.error) {
    return `${label}${result.status}：${result.error}`
  }
  return `${label}${result.status}`
}

function toErrorText(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message
  }
  return '请求失败'
}
