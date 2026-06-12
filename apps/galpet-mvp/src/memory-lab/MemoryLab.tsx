import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { AIClient } from '../ai/AIClient'
import { DeepSeekClient } from '../ai/DeepSeekClient'
import { createId } from '../domain/ids'
import { nagisaCharacterBiography, nagisaHeroinePersona } from '../domain/nagisaProfile'
import type {
  CharacterBiographyEvent,
  CharacterLoreCandidate,
  EnvironmentSignal,
  HerDayEvent,
  LabDataOrigin,
  Memory,
  MemoryKind,
  RelationshipMood,
  RelationshipStage,
  RelationshipState,
  RunSnapshot,
  StoryArcState,
  ToolCallLog,
  TouchGesture,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'
import type { TTSAdapter } from '../presentation/TTSAdapter'
import {
  defaultRuntimePromptConfig,
  normalizeRuntimePromptConfig,
  type RuntimePromptConfig,
} from '../brain/PromptConfig'
import { formatProductPresentationVoice } from '../product-shell/productPresentationFormat'
import {
  getAIProviderLabel,
  getDefaultAIBaseUrl,
  isRuntimeAIConfigUsable,
  loadRuntimeConfig,
  type RuntimeEnv,
} from '../runtime/localRuntimeConfig'
import { makeLocalAIProxyBaseUrl, shouldUseLocalAIProxy } from '../runtime/localAIProxy'
import {
  memoryLabTTSApiPrefix,
  type MemoryLabTTSConfig,
  type MemoryLabVoiceListItem,
  type MemoryLabVoiceListResponse,
} from '../tts-chat-demo/shared'
import {
  defaultMemoryLabImageConfig,
  MemoryLabImageGenerationAdapter,
  normalizeMemoryLabImageConfig,
  type ImageGenerationAdapter,
  type MemoryLabImageConfig,
  memoryLabImageApiPrefix,
} from './imageGenerationAdapter'
import {
  createMemoryLabRuntime,
  acceptMemoryLabCharacterLoreCandidate,
  continueMemoryLabProactiveMessage,
  dismissMemoryLabBestCandidate,
  markMemoryLabCharacterLoreConflict,
  memoryLabScenarioPresets,
  openMemoryLabBestCandidate,
  prepareMemoryLabTouchDeck,
  rejectMemoryLabCharacterLoreCandidate,
  runMemoryLabInfoCollect,
  runMemoryLabPlanning,
  runMemoryLabPassiveReply,
  runMemoryLabTick,
  runMemoryLabTouchInput,
  type MemoryLabActionResult,
  type MemoryLabRuntime,
  type MemoryLabScenarioId,
  type MemoryLabStorageDiff,
} from './labRuntime'
import {
  defaultMemoryLabSessionId,
  loadSharedMemoryLabRuns,
  recordSharedMemoryLabRun,
  type SharedMemoryLabRunRecord,
} from './sharedRunStore'
import { loadMemoryLabPromptConfig, saveMemoryLabPromptConfig } from './promptConfig'
import { createTTSChatDemoTTSAdapter } from './ttsChatDemoTTSAdapter'
import {
  emptyMemoryLabVoiceConfig,
  isMemoryLabVoiceConfigReady,
  loadMemoryLabVoiceConfig,
  normalizeMemoryLabVoiceConfig,
  saveMemoryLabVoiceConfig,
} from './voiceConfig'

type MemoryLabProps = {
  runtimeEnv?: RuntimeEnv
  testAIClient?: AIClient
  testTTSAdapter?: TTSAdapter
  testImageAdapter?: ImageGenerationAdapter
}

type MemoryLabTab =
  | 'conversation'
  | 'data_sources'
  | 'state_overview'
  | 'character_schedule'
  | 'proactive_pool'
  | 'touch_lab'
  | 'character'
  | 'user_state'
  | 'user_profile'
  | 'environment_info'
  | 'character_lore'
  | 'voice_config'
  | 'image_config'
  | 'prompt_config'
  | 'runtime_logs'
  | 'all_logs'
  | 'story_state'
  | 'meeting_plan'

type MemoryLabWorkspace = 'overview' | 'logs' | 'state' | 'config' | 'goals'

const memoryLabWorkspaces: Array<{ id: MemoryLabWorkspace; label: string; defaultTab: MemoryLabTab }> = [
  { id: 'overview', label: '总览', defaultTab: 'data_sources' },
  { id: 'logs', label: '运行日志', defaultTab: 'conversation' },
  { id: 'state', label: '状态库', defaultTab: 'state_overview' },
  { id: 'config', label: '配置', defaultTab: 'prompt_config' },
  { id: 'goals', label: '目标与验收', defaultTab: 'meeting_plan' },
]

const memoryLabTabs: Array<{ id: MemoryLabTab; label: string; workspace: MemoryLabWorkspace }> = [
  { id: 'data_sources', label: '数据源总览', workspace: 'overview' },
  { id: 'conversation', label: '本轮链路', workspace: 'logs' },
  { id: 'all_logs', label: '全部日志', workspace: 'logs' },
  { id: 'runtime_logs', label: '运行快照', workspace: 'logs' },
  { id: 'proactive_pool', label: '主动候选池', workspace: 'logs' },
  { id: 'touch_lab', label: '触摸互动', workspace: 'logs' },
  { id: 'state_overview', label: '状态总览', workspace: 'state' },
  { id: 'character_schedule', label: '角色日程', workspace: 'state' },
  { id: 'user_state', label: '用户记忆与关系', workspace: 'state' },
  { id: 'user_profile', label: '用户画像与日程', workspace: 'state' },
  { id: 'environment_info', label: '环境与信息圈', workspace: 'state' },
  { id: 'story_state', label: '剧情状态', workspace: 'state' },
  { id: 'character_lore', label: '角色经历回填', workspace: 'state' },
  { id: 'character', label: '人物卡与传记库', workspace: 'state' },
  { id: 'prompt_config', label: '规划器与提示词', workspace: 'config' },
  { id: 'voice_config', label: '语音配置', workspace: 'config' },
  { id: 'image_config', label: '图片与人设图', workspace: 'config' },
  { id: 'meeting_plan', label: '会议目标与差距', workspace: 'goals' },
]

function getWorkspaceForMemoryLabTab(tabId: MemoryLabTab): MemoryLabWorkspace {
  return memoryLabTabs.find((tab) => tab.id === tabId)?.workspace ?? 'logs'
}

type AllRuntimeLogFilter = 'all' | 'error' | 'ai' | 'tts' | 'image' | 'context' | 'state' | 'suppressed' | 'companion' | 'memory_lab'

const memoryLabActionFilterOptions: Array<MemoryLabActionResult['action'] | 'all'> = [
  'all',
  'passive_reply',
  'info_collect',
  'day_planning',
  'proactive_tick',
  'open_proactive',
  'dismiss_proactive',
  'proactive_reply',
  'touch_deck',
  'touch_input',
]

const memoryLabImageConfigStorageKey = 'galpet.memoryLab.imageConfig.v1'

function loadMemoryLabImageConfig(runtimeEnv: RuntimeEnv = {}): MemoryLabImageConfig {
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
    if (!raw) {
      return envConfig
    }
    return normalizeMemoryLabImageConfig(JSON.parse(raw) as Partial<MemoryLabImageConfig>)
  } catch {
    return envConfig
  }
}

function saveMemoryLabImageConfig(config: MemoryLabImageConfig): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  localStorage.setItem(memoryLabImageConfigStorageKey, JSON.stringify(config))
}

function isMemoryLabImageConfigReady(config: MemoryLabImageConfig): boolean {
  return Boolean(config.apiKey.trim() && config.endpoint.trim() && config.model.trim() && config.referenceImageUrl.trim())
}


async function readMemoryLabVoiceListError(response: Response): Promise<string> {
  try {
    const body = await response.json() as unknown
    if (body && typeof body === 'object') {
      const message = (body as { error?: { message?: unknown } }).error?.message
      if (typeof message === 'string' && message.trim()) {
        return message
      }
    }
  } catch {
    // Fall back to status text below.
  }
  return response.statusText || `Voice list request failed with status ${response.status}`
}

const relationshipStages: RelationshipStage[] = ['stranger', 'acquaintance', 'friend', 'close']
const relationshipMoods: RelationshipMood[] = ['low', 'calm', 'bright', 'shy', 'upset']
const memoryKinds: MemoryKind[] = ['preference', 'habit', 'fact', 'relationship', 'promise']
const meetingGapItems = [
  {
    title: '测试网页与日志',
    status: '基本到位：真实 LocalBrain、prompt payload、AI 调用、耗时、记忆命中已经能看。',
  },
  {
    title: '人格/传记分层',
    status: '部分到位：有角色卡、OOC guard、24 条传记和关系门槛；缺兴趣、雷点、关系阶段态度模板和更细中文传记。',
  },
  {
    title: '用户画像',
    status: '部分到位：用户记忆和关系值可编辑；缺用户日程、活跃时段、作息异常、兴趣信息源偏好。',
  },
  {
    title: '主动消息闭环',
    status: '沙盒可测：tick、候选、open candidate、判断原因已显示；缺真实轮询、推送通知、冷启动后的消息通道。',
  },
  {
    title: '日程和提醒',
    status: '部分到位：她的日程规划进入链路；缺用户日程、约定型提醒、节假日/天气/新闻等外部信息层。',
  },
  {
    title: '好感度剧情',
    status: '未完整：传记 reveal gate 可挡深层信息；缺预置剧情段、阈值触发、已聊内容防冲突。',
  },
  {
    title: '性能优化',
    status: '起步：有每步耗时；缺 token/成本、模型对比、TTS/表现层耗时、预生成策略对比。',
  },
]
const meetingImplementationPlan = [
  {
    title: '1. 把用户画像补成一等公民',
    detail: '在沙盒先补用户日程、作息窗口、兴趣信息源偏好、承诺提醒；ContextBuilder trace 增加 userProfile/userSchedule 层。',
    verification: 'Memory Lab 能编辑这些层；被动回复和主动 tick 的 prompt trace 都能看到它们。',
  },
  {
    title: '2. 把角色卡拆成稳定人格配置',
    detail: '在人物卡里补兴趣、喜欢/雷点、关系阶段态度、可触发话题和禁止话题；传记继续负责经历，不把所有规则塞进传记。',
    verification: '名字/身份、低好感原生家庭、高好感原生家庭、雷点触发等 case 都能在 lab 里跑出稳定 trace。',
  },
  {
    title: '3. 建立剧情触发层',
    detail: '把好感度剧情做成可追踪 event：触发条件、前置关系、已聊状态、对应传记、可生成开场。',
    verification: '同一个原生家庭话题在低好感时被挡，高好感时进入剧情，聊过后不会再次冲突触发。',
  },
  {
    title: '4. 完善主动消息判断器',
    detail: '把 morning planning、15 分钟 tick、quiet hours、冷却、用户作息、她的日程、用户日程、天气/新闻/节假日候选统一进候选评分。',
    verification: 'Memory Lab 的 Run Tick 显示每个候选的通过/屏蔽原因、分数、使用的记忆和耗时。',
  },
  {
    title: '5. 做真实推送前的审核通知闭环',
    detail: '先不接系统推送，先在控制台模拟“待发送主动消息”：生成、审核、打开、继续聊、完成/忽略。',
    verification: '不需要真实通知权限，也能证明主动消息从候选到会话的业务闭环。',
  },
  {
    title: '6. 性能和成本观测',
    detail: 'TraceStep 增加 token、模型、重试、队列等待；区分本地构建、provider 请求、schema parse、TTS/表现层。',
    verification: '同一 case 能对比不同模型和开关，页面直接看到总耗时、provider 耗时、token/成本估算。',
  },
]
const maiBotLogGapItems = [
  {
    title: '规划器级上下文',
    current: '当前只有 ActionDecisionLog，记录 action/tool/reason/factors。',
    maibot: 'MaiBot 的 PlanningContext 会保存 planner_reasoning、available_action_map 和 cycle_started_at。',
    gap: '还缺“本轮可用工具快照”和“整轮规划理由”，导致多个工具动作之间的关系不够清楚。',
  },
  {
    title: 'Tool Record',
    current: '当前 AI/TTS/Image 是分区 trace，action decision 和 provider call 分开看。',
    maibot: 'MaiBot 会把 tool_name、tool_data、tool_reasoning、builtin_prompt、display_prompt 统一写入 tool_records。',
    gap: '还缺一个统一 ToolExecutionLog，把 generate_image/reply/tts 等执行输入输出并排串起来。',
  },
  {
    title: '执行结果结构',
    current: '当前显示 provider 状态、耗时、错误、request id。',
    maibot: 'MaiBot 的 ToolExecutionResult 有 success/failure 和 structured_content，send_image 还会记录 msg_id/index/stream_id。',
    gap: '图片生成需要继续补 structured_content：context ids、最终图片 URL、失败阶段、是否已发送。',
  },
  {
    title: '回复效果监控',
    current: '当前能看到 grounding、自报依据和 prompt layer。',
    maibot: 'reply 工具会把 reply_metadata、send_results、selected_expression_ids、replyer_context_messages 交给 monitor。',
    gap: '我们还缺“回复/图片发出后的效果记录”：用户是否打开、忽略、继续聊、是否触发新记忆。',
  },
]

export function MemoryLab({ runtimeEnv = import.meta.env, testAIClient, testTTSAdapter, testImageAdapter }: MemoryLabProps = {}) {
  const runtimeConfig = useMemo(() => loadRuntimeConfig(runtimeEnv), [runtimeEnv])
  const aiSettings = useMemo(() => {
    const provider = runtimeConfig.ai.provider
    return {
      apiKey: runtimeConfig.ai.apiKey,
      model: runtimeConfig.ai.model,
      baseUrl: runtimeConfig.ai.baseUrl || getDefaultAIBaseUrl(provider),
      providerLabel: getAIProviderLabel(provider),
    }
  }, [runtimeConfig])
  const runtimeAIUsable = Boolean(testAIClient) || isRuntimeAIConfigUsable(runtimeConfig.ai)
  const localAIProxyEnabled = Boolean(!testAIClient && shouldUseLocalAIProxy(import.meta.env))
  const aiRequestBaseUrl = useMemo(() => {
    if (!localAIProxyEnabled) {
      return aiSettings.baseUrl
    }
    return makeLocalAIProxyBaseUrl(aiSettings.baseUrl)
  }, [aiSettings.baseUrl, localAIProxyEnabled])
  const aiTransportLabel = testAIClient ? 'test-double direct' : localAIProxyEnabled ? '本地同源 proxy' : 'direct'
  const aiRequestBaseUrlLabel = testAIClient ? 'test-double' : aiRequestBaseUrl

  const [scenarioId, setScenarioId] = useState<MemoryLabScenarioId>('falling_behind')
  const [runtime, setRuntime] = useState<MemoryLabRuntime>()
  const [inputText, setInputText] = useState(findScenario('falling_behind').defaultInput)
  const [proactiveInput, setProactiveInput] = useState('')
  const [results, setResults] = useState<MemoryLabActionResult[]>([])
  const [pendingAction, setPendingAction] = useState<string>()
  const [pendingStartedAt, setPendingStartedAt] = useState<number>()
  const [liveNow, setLiveNow] = useState(() => Date.now())
  const [initError, setInitError] = useState<string>()
  const [activeSessionId, setActiveSessionId] = useState<string>()
  const [activeTab, setActiveTab] = useState<MemoryLabTab>('conversation')
  const [runActionFilter, setRunActionFilter] = useState<MemoryLabActionResult['action'] | 'all'>('all')
  const [sharedRunRecords, setSharedRunRecords] = useState<SharedMemoryLabRunRecord[]>(() => loadSharedMemoryLabRuns(defaultMemoryLabSessionId))
  const [runtimeRunSnapshots, setRuntimeRunSnapshots] = useState<RunSnapshot[]>([])
  const [selectedRuntimeRunId, setSelectedRuntimeRunId] = useState<string>()
  const [runtimeRunFilter, setRuntimeRunFilter] = useState<string>('all')
  const [allLogFilter, setAllLogFilter] = useState<AllRuntimeLogFilter>('all')
  const [selectedAllLogId, setSelectedAllLogId] = useState<string>()
  const [editableMemories, setEditableMemories] = useState<Memory[]>([])
  const [relationshipDraft, setRelationshipDraft] = useState<RelationshipState>()
  const [userProfileDraft, setUserProfileDraft] = useState<UserProfile>()
  const [userScheduleDrafts, setUserScheduleDrafts] = useState<UserScheduleItem[]>([])
  const [storyArcDrafts, setStoryArcDrafts] = useState<StoryArcState[]>([])
  const [environmentDrafts, setEnvironmentDrafts] = useState<EnvironmentSignal[]>([])
  const [dayEventDrafts, setDayEventDrafts] = useState<HerDayEvent[]>([])
  const [characterLoreDrafts, setCharacterLoreDrafts] = useState<CharacterLoreCandidate[]>([])
  const [editorStatus, setEditorStatus] = useState<string>()
  const [savedVoiceConfig, setSavedVoiceConfig] = useState<MemoryLabTTSConfig>(() => loadMemoryLabVoiceConfig(runtimeEnv))
  const [voiceConfigDraft, setVoiceConfigDraft] = useState<MemoryLabTTSConfig>(() => loadMemoryLabVoiceConfig(runtimeEnv))
  const [voiceConfigStatus, setVoiceConfigStatus] = useState<string>()
  const [voiceList, setVoiceList] = useState<MemoryLabVoiceListItem[]>([])
  const [voiceListStatus, setVoiceListStatus] = useState<string>()
  const [savedImageConfig, setSavedImageConfig] = useState<MemoryLabImageConfig>(() => loadMemoryLabImageConfig(runtimeEnv))
  const [imageConfigDraft, setImageConfigDraft] = useState<MemoryLabImageConfig>(() => loadMemoryLabImageConfig(runtimeEnv))
  const [imageConfigStatus, setImageConfigStatus] = useState<string>()
  const [savedPromptConfig, setSavedPromptConfig] = useState<RuntimePromptConfig>(() => loadMemoryLabPromptConfig())
  const [promptConfigDraft, setPromptConfigDraft] = useState<RuntimePromptConfig>(() => loadMemoryLabPromptConfig())
  const [promptConfigStatus, setPromptConfigStatus] = useState<string>()

  const selectedScenario = useMemo(() => findScenario(scenarioId), [scenarioId])
  const latestResult = results[0]
  const pendingElapsedMs = pendingStartedAt ? Math.max(0, liveNow - pendingStartedAt) : 0
  const [selectedWorkbenchRunId, setSelectedWorkbenchRunId] = useState<string>()
  const workbenchRuns = useMemo(
    () => buildMemoryLabRunEntries(results, sharedRunRecords),
    [results, sharedRunRecords],
  )
  const selectedWorkbenchRun = workbenchRuns.find((run) => run.id === selectedWorkbenchRunId) ?? workbenchRuns[0]
  const inspectorResult = selectedWorkbenchRun?.result ?? latestResult
  const allRuntimeRunSnapshots = useMemo(
    () => mergeRunSnapshots([
      ...runtimeRunSnapshots,
      ...sharedRunRecords.map((record) => record.result.runSnapshot).filter((run): run is RunSnapshot => Boolean(run)),
    ]),
    [runtimeRunSnapshots, sharedRunRecords],
  )
  const selectedRuntimeRun = allRuntimeRunSnapshots.find((run) => run.id === selectedRuntimeRunId) ?? allRuntimeRunSnapshots[0]
  const activeWorkspace = getWorkspaceForMemoryLabTab(activeTab)
  const activeWorkspaceTabs = memoryLabTabs.filter((tab) => tab.workspace === activeWorkspace)

  const applyEditorState = useCallback(async (source: MemoryLabRuntime) => {
    const [memories, relationship, userProfiles, userSchedule, storyArcs, environmentSignals, dayEvents, characterLoreCandidates] = await Promise.all([
      source.storage.memories.list(),
      source.storage.relationship.get(),
      source.storage.userProfiles.list(),
      source.storage.userScheduleItems.list(),
      source.storage.storyArcs.list(),
      source.storage.environmentSignals.list(),
      source.storage.herDayEvents.list(),
      source.storage.characterLoreCandidates.list(),
    ])
    setEditableMemories(sortMemoriesForEditor(memories))
    setRelationshipDraft(relationship)
    setUserProfileDraft(sortUserProfilesForEditor(userProfiles).at(-1))
    setUserScheduleDrafts(sortUserScheduleForEditor(userSchedule))
    setStoryArcDrafts(sortStoryArcsForEditor(storyArcs))
    setEnvironmentDrafts(sortEnvironmentSignalsForEditor(environmentSignals))
    setDayEventDrafts(sortDayEventsForEditor(dayEvents))
    setCharacterLoreDrafts(sortCharacterLoreForEditor(characterLoreCandidates))
  }, [])

  const refreshRuntimeRunSnapshots = useCallback(async (source?: MemoryLabRuntime) => {
    if (!source) {
      setRuntimeRunSnapshots([])
      setSelectedRuntimeRunId(undefined)
      return
    }
    const snapshots = attachLiveAICallsToPendingRuns(
      await source.storage.runSnapshots.list(),
      source.ai.listCalls(),
    )
    setRuntimeRunSnapshots(snapshots)
    setSelectedRuntimeRunId((current) => current && snapshots.some((run) => run.id === current)
      ? current
      : snapshots[0]?.id)
  }, [])

  useEffect(() => {
    if (!pendingAction) {
      return
    }
    const firstRefreshTimer = window.setTimeout(() => {
      if (runtime) {
        void refreshRuntimeRunSnapshots(runtime)
      }
    }, 0)
    const timer = window.setInterval(() => {
      setLiveNow(Date.now())
      if (runtime) {
        void refreshRuntimeRunSnapshots(runtime)
      }
    }, 500)
    return () => {
      window.clearTimeout(firstRefreshTimer)
      window.clearInterval(timer)
    }
  }, [pendingAction, refreshRuntimeRunSnapshots, runtime])

  useEffect(() => {
    let cancelled = false

    async function resetRuntime() {
      setRuntime(undefined)
      setResults([])
      setSelectedWorkbenchRunId(undefined)
      setActiveSessionId(undefined)
      setProactiveInput('')
      setInputText(selectedScenario.defaultInput)
      setInitError(undefined)
      setEditableMemories([])
      setRelationshipDraft(undefined)
      setUserProfileDraft(undefined)
      setUserScheduleDrafts([])
      setStoryArcDrafts([])
      setEnvironmentDrafts([])
      setDayEventDrafts([])
      setCharacterLoreDrafts([])
      setRuntimeRunSnapshots([])
      setSelectedRuntimeRunId(undefined)
      setSelectedAllLogId(undefined)
      setEditorStatus(undefined)

      if (!runtimeAIUsable) {
        setInitError('主应用 AI 配置不可用。请先回主应用保存可用密钥、模型和请求地址。')
        return
      }

      const ai = testAIClient ?? new DeepSeekClient({
        apiKey: aiSettings.apiKey,
        model: aiSettings.model,
        baseUrl: aiRequestBaseUrl,
        providerLabel: aiSettings.providerLabel,
      })
      const tts = testTTSAdapter ?? await createTTSChatDemoTTSAdapter({
        memoryLabVoiceConfig: savedVoiceConfig,
        requireMemoryLabVoiceConfig: true,
      })
      const image = testImageAdapter ?? new MemoryLabImageGenerationAdapter({ config: savedImageConfig })
      const nextRuntime = await createMemoryLabRuntime({
        ai,
        tts,
        image,
        imageConfig: savedImageConfig,
        promptConfig: savedPromptConfig,
        mode: testAIClient ? 'fixture' : 'real',
        scenarioId: selectedScenario.id,
      })
      if (!cancelled) {
        setRuntime(nextRuntime)
        void applyEditorState(nextRuntime)
        void refreshRuntimeRunSnapshots(nextRuntime)
      }
    }

    void resetRuntime()
    return () => {
      cancelled = true
    }
  }, [
    aiRequestBaseUrl,
    aiSettings.apiKey,
    aiSettings.model,
    aiSettings.providerLabel,
    applyEditorState,
    runtimeAIUsable,
    savedVoiceConfig,
    savedImageConfig,
    savedPromptConfig,
    selectedScenario,
    testAIClient,
    testImageAdapter,
    testTTSAdapter,
    refreshRuntimeRunSnapshots,
  ])

  async function runPassive() {
    if (!runtime || pendingAction || !inputText.trim()) {
      return
    }
    beginPendingAction('passive')
    try {
      const result = await runMemoryLabPassiveReply(runtime, {
        text: inputText.trim(),
        now: runtime.scenario.now,
      })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function runTick() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('tick')
    try {
      const result = await runMemoryLabTick(runtime, { now: runtime.scenario.now })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function runInfoCollect() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('info_collect')
    try {
      const result = await runMemoryLabInfoCollect(runtime, { now: runtime.scenario.now })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function runPlanning() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('planning')
    try {
      const result = await runMemoryLabPlanning(runtime, { now: runtime.scenario.now })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function openCandidate() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('open')
    try {
      const result = await openMemoryLabBestCandidate(runtime, { now: runtime.scenario.now })
      if (result.session) {
        setActiveSessionId(result.session.id)
        setProactiveInput('')
      }
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function dismissCandidate() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('dismiss')
    try {
      const result = await dismissMemoryLabBestCandidate(runtime, { now: runtime.scenario.now })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function prepareTouchDeck() {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction('touch_deck')
    try {
      const result = await prepareMemoryLabTouchDeck(runtime, { now: runtime.scenario.now })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function triggerTouch(deckId: string | undefined, hotspotId: string, gesture: TouchGesture = 'tap') {
    if (!runtime || pendingAction) {
      return
    }
    beginPendingAction(`touch_${hotspotId}`)
    try {
      const result = await runMemoryLabTouchInput(runtime, {
        ...(deckId ? { deckId } : {}),
        hotspotId,
        gesture,
        now: runtime.scenario.now,
      })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  async function continueProactive() {
    if (!runtime || !activeSessionId || pendingAction || !proactiveInput.trim()) {
      return
    }
    beginPendingAction('continue')
    try {
      const result = await continueMemoryLabProactiveMessage(runtime, {
        sessionId: activeSessionId,
        text: proactiveInput.trim(),
        now: runtime.scenario.now,
      })
      pushResult(result)
    } finally {
      finishPendingAction()
    }
  }

  function beginPendingAction(action: string) {
    setPendingAction(action)
    const now = Date.now()
    setPendingStartedAt(now)
    setLiveNow(now)
  }

  function finishPendingAction() {
    setPendingAction(undefined)
    setPendingStartedAt(undefined)
    setLiveNow(Date.now())
  }

  function pushResult(result: MemoryLabActionResult) {
    recordSharedMemoryLabRun({ sessionId: defaultMemoryLabSessionId, source: 'memory-lab', result })
    setSharedRunRecords(loadSharedMemoryLabRuns(defaultMemoryLabSessionId))
    setResults((current) => [result, ...current])
    if (runtime) {
      void applyEditorState(runtime)
      void refreshRuntimeRunSnapshots(runtime)
    }
  }

  async function updateRelationship(patch: Partial<RelationshipState>) {
    if (!runtime || !relationshipDraft) {
      return
    }
    const nextRelationship = {
      ...relationshipDraft,
      ...patch,
      updatedAt: runtime.scenario.now,
      origin: 'user_edit' as const,
      originDetail: 'Memory Lab relationship editor',
      updatedBy: 'MemoryLab.updateRelationship',
    }
    setRelationshipDraft(nextRelationship)
    await runtime.storage.relationship.save(nextRelationship)
    setEditorStatus('关系状态已写入本轮沙盒。')
  }

  async function updateMemory(memoryId: string, patch: Partial<Memory>) {
    if (!runtime) {
      return
    }
    const current = editableMemories.find((memory) => memory.id === memoryId)
    if (!current) {
      return
    }
    const nextMemory = {
      ...current,
      ...patch,
      confidence: patch.confidence === undefined ? current.confidence : clampScore(patch.confidence),
      origin: 'user_edit' as const,
      originDetail: 'Memory Lab memory editor',
      updatedBy: 'MemoryLab.updateMemory',
    }
    setEditableMemories((memories) => sortMemoriesForEditor(memories.map((memory) => (memory.id === memoryId ? nextMemory : memory))))
    await runtime.storage.memories.save(nextMemory)
    setEditorStatus('用户记忆已写入本轮沙盒。')
  }

  async function addMemory() {
    if (!runtime) {
      return
    }
    const now = runtime.scenario.now
    const memory: Memory = {
      id: createId('mem'),
      kind: 'fact',
      summary: '新的本地用户记忆',
      evidenceMessageIds: [],
      confidence: 0.5,
      createdAt: now,
      origin: 'user_edit',
      originDetail: 'Memory Lab memory editor',
      createdBy: 'MemoryLab.addMemory',
    }
    await runtime.storage.memories.save(memory)
    setEditableMemories((memories) => sortMemoriesForEditor([...memories, memory]))
    setEditorStatus('已新增一条本地用户记忆。')
  }

  async function deleteMemory(memoryId: string) {
    if (!runtime) {
      return
    }
    await runtime.storage.memories.delete(memoryId)
    setEditableMemories((memories) => memories.filter((memory) => memory.id !== memoryId))
    setEditorStatus('已从本轮沙盒删除这条用户记忆。')
  }

  async function updateUserProfile(patch: Partial<UserProfile>) {
    if (!runtime || !userProfileDraft) {
      return
    }
    const nextProfile = {
      ...userProfileDraft,
      ...patch,
      updatedAt: runtime.scenario.now,
      origin: 'user_edit' as const,
      originDetail: 'Memory Lab user profile editor',
      updatedBy: 'MemoryLab.updateUserProfile',
    }
    await runtime.storage.userProfiles.save(nextProfile)
    setUserProfileDraft(nextProfile)
    setEditorStatus('用户画像已写入本轮沙盒。')
  }

  async function updateUserScheduleItem(itemId: string, patch: Partial<UserScheduleItem>) {
    if (!runtime) {
      return
    }
    const current = userScheduleDrafts.find((item) => item.id === itemId)
    if (!current) {
      return
    }
    const nextItem = {
      ...current,
      ...patch,
      origin: 'user_edit' as const,
      originDetail: 'Memory Lab user schedule editor',
      updatedBy: 'MemoryLab.updateUserScheduleItem',
    }
    await runtime.storage.userScheduleItems.save(nextItem)
    setUserScheduleDrafts((items) => sortUserScheduleForEditor(items.map((item) => (item.id === itemId ? nextItem : item))))
    setEditorStatus('用户日程已写入本轮沙盒。')
  }

  async function updateDayEvent(eventId: string, patch: Partial<HerDayEvent>) {
    if (!runtime) {
      return
    }
    const current = dayEventDrafts.find((event) => event.id === eventId)
    if (!current) {
      return
    }
    const nextEvent = {
      ...current,
      ...patch,
      origin: 'user_edit' as const,
      originDetail: 'Memory Lab character schedule editor',
      updatedBy: 'MemoryLab.updateDayEvent',
    }
    await runtime.storage.herDayEvents.save(nextEvent)
    setDayEventDrafts((events) => sortDayEventsForEditor(events.map((event) => (event.id === eventId ? nextEvent : event))))
    setEditorStatus('角色日程已写入本轮沙盒。')
  }

  async function updateLoreStatus(candidateId: string, action: 'accept' | 'reject' | 'conflict') {
    if (!runtime) {
      return
    }
    if (action === 'accept') {
      await acceptMemoryLabCharacterLoreCandidate(runtime, { candidateId, now: runtime.scenario.now })
      setEditorStatus('角色补充经历已接受；下一轮 prompt 才会进入角色补充经历层。')
    } else if (action === 'reject') {
      await rejectMemoryLabCharacterLoreCandidate(runtime, { candidateId, now: runtime.scenario.now })
      setEditorStatus('角色补充经历已拒绝。')
    } else {
      await markMemoryLabCharacterLoreConflict(runtime, { candidateId, now: runtime.scenario.now })
      setEditorStatus('角色补充经历已标记为冲突。')
    }
    const candidates = await runtime.storage.characterLoreCandidates.list()
    setCharacterLoreDrafts(sortCharacterLoreForEditor(candidates))
  }

  function saveVoiceConfig() {
    const normalized = normalizeMemoryLabVoiceConfig(voiceConfigDraft)
    saveMemoryLabVoiceConfig(normalized)
    setVoiceConfigDraft(normalized)
    setSavedVoiceConfig(normalized)
    setVoiceConfigStatus(isMemoryLabVoiceConfigReady(normalized)
      ? '语音配置已保存。下一次回复会调用 Memory Lab MiniMax TTS。'
      : '语音配置已保存，但缺少 MiniMax 密钥或声音 ID，TTS 会继续显示明确的跳过原因。')
  }

  function clearVoiceConfig() {
    saveMemoryLabVoiceConfig(emptyMemoryLabVoiceConfig)
    setVoiceConfigDraft(emptyMemoryLabVoiceConfig)
    setSavedVoiceConfig(emptyMemoryLabVoiceConfig)
    setVoiceConfigStatus('语音配置已清空。')
    setVoiceList([])
    setVoiceListStatus(undefined)
  }

  function saveImageConfig() {
    const normalized = normalizeMemoryLabImageConfig(imageConfigDraft)
    saveMemoryLabImageConfig(normalized)
    setImageConfigDraft(normalized)
    setSavedImageConfig(normalized)
    setImageConfigStatus(isMemoryLabImageConfigReady(normalized)
      ? '图片配置已保存。下一次自拍/照片请求会调用 Memory Lab 图片生成。'
      : '图片配置已保存，但缺少 Ark 密钥、接口地址、模型或人设图，图片会显示明确失败原因。')
  }

  function resetImageConfig() {
    saveMemoryLabImageConfig(defaultMemoryLabImageConfig)
    setImageConfigDraft(defaultMemoryLabImageConfig)
    setSavedImageConfig(defaultMemoryLabImageConfig)
    setImageConfigStatus('图片配置已恢复默认。')
  }

  function savePromptConfig() {
    const normalized = normalizeRuntimePromptConfig(promptConfigDraft)
    saveMemoryLabPromptConfig(normalized)
    setPromptConfigDraft(normalized)
    setSavedPromptConfig(normalized)
    setPromptConfigStatus('规划器、回复器和回复风格提示词已保存；沙盒会用新配置重新初始化。')
  }

  function resetPromptConfig() {
    saveMemoryLabPromptConfig(defaultRuntimePromptConfig)
    setPromptConfigDraft(defaultRuntimePromptConfig)
    setSavedPromptConfig(defaultRuntimePromptConfig)
    setPromptConfigStatus('提示词配置已恢复默认；沙盒会用默认配置重新初始化。')
  }

  async function queryVoiceIds() {
    const normalized = normalizeMemoryLabVoiceConfig(voiceConfigDraft)
    if (!normalized.minimaxApiKey) {
      setVoiceListStatus('请先填写 MiniMax 密钥。')
      return
    }
    setVoiceListStatus('正在查询 MiniMax 声音 ID...')
    try {
      const response = await fetch(`${memoryLabTTSApiPrefix}/voices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceConfig: normalized, voiceType: 'all' }),
      })
      if (!response.ok) {
        throw new Error(await readMemoryLabVoiceListError(response))
      }
      const body = await response.json() as MemoryLabVoiceListResponse
      setVoiceList(body.voices)
      setVoiceListStatus(`查到 ${body.voices.length} 个 voice：克隆 ${body.counts.voiceCloning}，生成 ${body.counts.voiceGeneration}，系统 ${body.counts.systemVoice}。`)
    } catch (error) {
      setVoiceList([])
      setVoiceListStatus(error instanceof Error ? error.message : '查询 MiniMax 声音 ID 失败。')
    }
  }

  return (
    <main className="memory-lab-shell">
      <header className="memory-lab-header">
        <div>
          <span>验</span>
          <h1>AiKanojo Memory Lab</h1>
          <p>真实链路控制台</p>
        </div>
        <div className="memory-lab-header-status" aria-label="Memory Lab 状态">
          <span>{new Date(liveNow).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          <span>{runtimeAIUsable ? 'AI 可用' : 'AI 未配置'}</span>
          <a href="/">返回主应用</a>
        </div>
      </header>

      <div className="memory-lab-workbench">
        <aside className="memory-lab-panel memory-lab-controls memory-lab-workbench-sidebar" aria-label="Memory Lab 控制区">
          <h2>沙盒与操作</h2>
          <section className="memory-lab-sidebar-section memory-lab-sandbox-card" aria-label="当前沙盒">
            <label>
              <span>当前沙盒</span>
              <select aria-label="当前沙盒" value={defaultMemoryLabSessionId} disabled>
                <option value={defaultMemoryLabSessionId}>{defaultMemoryLabSessionId}</option>
              </select>
            </label>
            <div className="memory-lab-sandbox-mode">
              <span>{`模式：${testAIClient ? 'fixture' : 'real'}`}</span>
              <strong>{runtime ? '运行中' : '未启动'}</strong>
            </div>
            <details className="memory-lab-sidebar-details">
              <summary>运行配置</summary>
              <dl className="memory-lab-config-summary">
                <div>
                  <dt>状态</dt>
                  <dd>隔离沙盒</dd>
                </div>
                <div>
                  <dt>链路</dt>
                  <dd>真实 LocalBrain</dd>
                </div>
                <div>
                  <dt>模型服务</dt>
                  <dd>{testAIClient ? 'Injected Test AI' : aiSettings.providerLabel}</dd>
                </div>
                <div>
                  <dt>模型</dt>
                  <dd>{testAIClient ? 'test-double' : aiSettings.model || '未配置'}</dd>
                </div>
                <div>
                  <dt>传输</dt>
                  <dd>{aiTransportLabel}</dd>
                </div>
              </dl>
            </details>
            <details className="memory-lab-sidebar-details">
              <summary>请求地址</summary>
              <small>{aiRequestBaseUrlLabel}</small>
            </details>
          </section>

          <section className="memory-lab-sidebar-section" aria-label="服务状态">
            <h3>服务状态</h3>
            <div className="memory-lab-service-list">
              <SidebarServiceRow
                label={`AI (${testAIClient ? '测试模型' : aiSettings.providerLabel})`}
                state={runtimeAIUsable ? 'online' : 'offline'}
                detail={runtimeAIUsable ? '在线' : '未配置'}
              />
              <SidebarServiceRow
                label="TTS (MiniMax)"
                state={testTTSAdapter || isMemoryLabVoiceConfigReady(savedVoiceConfig) ? 'online' : 'warning'}
                detail={testTTSAdapter || isMemoryLabVoiceConfigReady(savedVoiceConfig) ? '在线' : '待配置'}
              />
              <SidebarServiceRow
                label="图片 (Seedream)"
                state={testImageAdapter || isMemoryLabImageConfigReady(savedImageConfig) ? 'online' : 'warning'}
                detail={testImageAdapter || isMemoryLabImageConfigReady(savedImageConfig) ? '在线' : '配置中'}
              />
            </div>
          </section>

          <label>
            <span>测试场景</span>
            <select
              aria-label="测试场景"
              value={scenarioId}
              onChange={(event) => setScenarioId(event.target.value as MemoryLabScenarioId)}
            >
              {memoryLabScenarioPresets.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.label}
                </option>
              ))}
            </select>
          </label>
          <p className="memory-lab-scenario-note">{selectedScenario.description}</p>
          {initError ? <p className="memory-lab-error">{initError}</p> : null}

          <section className="memory-lab-sidebar-section" aria-label="常用操作">
            <h3>常用操作</h3>
          <div className="memory-lab-button-list">
            <button type="button" onClick={runInfoCollect} disabled={!runtime || Boolean(pendingAction)}>
              {pendingAction === 'info_collect' ? '正在收集信息' : '信息收集'}
            </button>
            <button type="button" onClick={runPlanning} disabled={!runtime || Boolean(pendingAction)}>
              {pendingAction === 'planning' ? '正在生成日程' : '生成日程'}
            </button>
            <button type="button" onClick={runTick} disabled={!runtime || Boolean(pendingAction)}>
              {pendingAction === 'tick' ? '正在主动轮询' : '主动轮询'}
            </button>
            <button type="button" onClick={openCandidate} disabled={!runtime || Boolean(pendingAction)}>
              {pendingAction === 'open' ? '正在打开候选' : '打开候选'}
            </button>
            <button type="button" onClick={dismissCandidate} disabled={!runtime || Boolean(pendingAction)}>
              {pendingAction === 'dismiss' ? '正在忽略候选' : '忽略候选'}
            </button>
          </div>
          </section>
          {pendingAction ? (
            <LivePendingActionCard action={pendingAction} elapsedMs={pendingElapsedMs} />
          ) : null}
          <SidebarLatestRunSummary result={latestResult} />
        </aside>

        <section className="memory-lab-workspace" aria-label="Memory Lab 工作区">
          <nav className="memory-lab-tabs memory-lab-primary-tabs" aria-label="Memory Lab 一级导航">
            {memoryLabWorkspaces.map((workspace) => (
              <button
                type="button"
                key={workspace.id}
                className={activeWorkspace === workspace.id ? 'active' : undefined}
                onClick={() => setActiveTab(workspace.defaultTab)}
                aria-pressed={activeWorkspace === workspace.id}
              >
                {workspace.label}
              </button>
            ))}
          </nav>

          <nav className="memory-lab-tabs memory-lab-secondary-tabs" aria-label="Memory Lab 二级导航">
            {activeWorkspaceTabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                className={activeTab === tab.id ? 'active' : undefined}
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={activeTab === tab.id}
              >
                {tab.label}
              </button>
            ))}
          </nav>

      {activeTab === 'conversation' ? (
          <RunWorkbenchPanel
            runs={workbenchRuns}
            selectedRun={selectedWorkbenchRun}
            filter={runActionFilter}
            inputText={inputText}
            proactiveInput={proactiveInput}
            activeSessionId={activeSessionId}
            pending={!runtime || Boolean(pendingAction)}
            pendingAction={pendingAction}
            onSelectRun={setSelectedWorkbenchRunId}
            onFilterChange={setRunActionFilter}
            onRefresh={() => setSharedRunRecords(loadSharedMemoryLabRuns(defaultMemoryLabSessionId))}
            onInputChange={setInputText}
            onProactiveInputChange={setProactiveInput}
            onRunPassive={runPassive}
            onContinueProactive={continueProactive}
          />
      ) : null}

      {activeTab === 'character' ? <CharacterBiblePanel /> : null}

      {activeTab === 'data_sources' ? (
        <DataSourceOverviewPanel
          memories={editableMemories}
          userProfile={userProfileDraft}
          userSchedule={userScheduleDrafts}
          environmentSignals={environmentDrafts}
          dayEvents={dayEventDrafts}
          storyArcs={storyArcDrafts}
          characterLoreCandidates={characterLoreDrafts}
          voiceConfig={savedVoiceConfig}
          imageConfig={savedImageConfig}
        />
      ) : null}

      {activeTab === 'state_overview' ? (
        <StateOverviewPanel
          memories={editableMemories}
          relationship={relationshipDraft ?? createFallbackRelationshipState()}
          userProfile={userProfileDraft}
          userSchedule={userScheduleDrafts}
          environmentSignals={environmentDrafts}
          dayEvents={dayEventDrafts}
          storyArcs={storyArcDrafts}
          characterLoreCandidates={characterLoreDrafts}
          voiceReady={isMemoryLabVoiceConfigReady(savedVoiceConfig)}
          imageReady={isMemoryLabImageConfigReady(savedImageConfig)}
        />
      ) : null}

      {activeTab === 'character_schedule' ? (
        <CharacterSchedulePanel
          dayEvents={dayEventDrafts}
          editorStatus={editorStatus}
          pending={!runtime || Boolean(pendingAction)}
          onRunPlanning={runPlanning}
          onUpdateDayEvent={updateDayEvent}
        />
      ) : null}

      {activeTab === 'proactive_pool' ? <ProactiveCandidatePoolPanel result={latestResult} /> : null}

      {activeTab === 'touch_lab' ? (
        <TouchLabPanel
          result={latestResult}
          pending={!runtime || Boolean(pendingAction)}
          onPrepareDeck={prepareTouchDeck}
          onTriggerTouch={triggerTouch}
        />
      ) : null}

      {activeTab === 'user_state' ? (
        <UserStateEditor
          memories={editableMemories}
          relationship={relationshipDraft}
          editorStatus={editorStatus}
          pending={!runtime}
          onAddMemory={addMemory}
          onDeleteMemory={deleteMemory}
          onUpdateMemory={updateMemory}
          onUpdateRelationship={updateRelationship}
        />
      ) : null}

      {activeTab === 'user_profile' ? (
        <UserProfileSchedulePanel
          profile={userProfileDraft}
          schedule={userScheduleDrafts}
          environmentSignals={environmentDrafts}
          editorStatus={editorStatus}
          pending={!runtime}
          onUpdateProfile={updateUserProfile}
          onUpdateScheduleItem={updateUserScheduleItem}
        />
      ) : null}

      {activeTab === 'environment_info' ? (
        <EnvironmentInfoPanel environmentSignals={environmentDrafts} />
      ) : null}

      {activeTab === 'character_lore' ? (
        <CharacterLoreBackfillPanel
          candidates={characterLoreDrafts}
          editorStatus={editorStatus}
          pending={!runtime}
          onUpdateStatus={updateLoreStatus}
        />
      ) : null}

      {activeTab === 'voice_config' ? (
        <VoiceConfigPanel
          config={voiceConfigDraft}
          savedConfig={savedVoiceConfig}
          status={voiceConfigStatus}
          onChange={(patch) => setVoiceConfigDraft((current) => ({ ...current, ...patch }))}
          onSave={saveVoiceConfig}
          onClear={clearVoiceConfig}
          onQueryVoices={queryVoiceIds}
          voiceList={voiceList}
          voiceListStatus={voiceListStatus}
        />
      ) : null}

      {activeTab === 'image_config' ? (
        <ImageConfigPanel
          config={imageConfigDraft}
          savedConfig={savedImageConfig}
          status={imageConfigStatus}
          onChange={(patch) => setImageConfigDraft((current) => ({ ...current, ...patch }))}
          onSave={saveImageConfig}
          onReset={resetImageConfig}
        />
      ) : null}

      {activeTab === 'prompt_config' ? (
        <PromptConfigPanel
          config={promptConfigDraft}
          savedConfig={savedPromptConfig}
          status={promptConfigStatus}
          onChange={(patch) => setPromptConfigDraft((current) => ({ ...current, ...patch }))}
          onSave={savePromptConfig}
          onReset={resetPromptConfig}
        />
      ) : null}

      {activeTab === 'runtime_logs' ? (
        <RuntimeRunSnapshotPanel
          runs={allRuntimeRunSnapshots}
          selectedRun={selectedRuntimeRun}
          filter={runtimeRunFilter}
          onFilterChange={setRuntimeRunFilter}
          onSelectRun={setSelectedRuntimeRunId}
          onRefresh={() => void refreshRuntimeRunSnapshots(runtime)}
        />
      ) : null}

      {activeTab === 'all_logs' ? (
        <AllRuntimeLogsPanel
          runs={allRuntimeRunSnapshots}
          pendingAction={pendingAction}
          pendingElapsedMs={pendingElapsedMs}
          filter={allLogFilter}
          selectedLogId={selectedAllLogId}
          onFilterChange={setAllLogFilter}
          onSelectLog={setSelectedAllLogId}
          onRefresh={() => void refreshRuntimeRunSnapshots(runtime)}
        />
      ) : null}

      {activeTab === 'story_state' ? (
        <StoryStatePanel storyArcs={storyArcDrafts} pending={!runtime} />
      ) : null}

      {activeTab === 'meeting_plan' ? <MeetingPlanPanel /> : null}
        </section>

        <aside className="memory-lab-panel memory-lab-inspector" aria-label="Memory Lab 检查器">
          <div className="memory-lab-inspector-header">
            <span>检查器</span>
            <h2>真实链路日志</h2>
          </div>
          {inspectorResult ? (
            <StructuredInspector result={inspectorResult} />
          ) : (
            <MemoryLabEmptyGuide
              title="还没有选中运行"
              body="运行一次被动回复、信息收集、日程规划或主动轮询后，这里会显示 prompt、耗时、状态写入和错误。"
              actions={['左侧点「发送被动回复」', '或点「主动轮询」生成主动链路']}
            />
          )}
        </aside>
      </div>
      <footer className="memory-lab-footer" aria-label="Memory Lab 底部状态">
        <div>
          <span>Memory Lab v0.3.0</span>
          <span>沙盒数据不会影响主应用数据库</span>
          <span>日志保留：30 天</span>
        </div>
        <div>
          <span>{`当前会话：${defaultMemoryLabSessionId}`}</span>
          <span>{latestResult ? `最近运行：${getResultRunId(latestResult)}` : '最近运行：无'}</span>
          <strong>{runtime ? '连接：正常' : '连接：初始化中'}</strong>
        </div>
      </footer>
    </main>
  )
}

type MemoryLabRunEntry = {
  id: string
  action: MemoryLabActionResult['action']
  status: MemoryLabActionResult['status']
  source: 'memory-lab' | 'companion-lab'
  summary: string
  createdAt: string
  durationMs: number
  result: MemoryLabActionResult
}

function buildMemoryLabRunEntries(
  results: MemoryLabActionResult[],
  records: SharedMemoryLabRunRecord[],
): MemoryLabRunEntry[] {
  const entries = new Map<string, MemoryLabRunEntry>()
  for (const result of results) {
    const id = getResultRunId(result)
    entries.set(id, {
      id,
      action: result.action,
      status: result.status,
      source: 'memory-lab',
      summary: summarizeMemoryLabResult(result),
      createdAt: getResultStartedAt(result),
      durationMs: getResultTotalDuration(result),
      result,
    })
  }
  for (const record of records) {
    const id = record.result.runSnapshot?.id ?? record.id
    if (entries.has(id)) {
      continue
    }
    entries.set(id, {
      id,
      action: record.action,
      status: record.status === 'error' ? 'error' : 'ok',
      source: record.source,
      summary: formatRunSummaryForDisplay(record.summary, record.result),
      createdAt: record.createdAt,
      durationMs: record.durationMs,
      result: record.result,
    })
  }
  return Array.from(entries.values()).sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

function formatRunDisplayTitle(run: Pick<MemoryLabRunEntry, 'action' | 'source' | 'createdAt'>): string {
  return `${getActionLabel(run.action)} · ${formatRunSourceLabel(run.source)} · ${formatRunClock(run.createdAt)}`
}

function formatRunSummaryForDisplay(summary: string, result: MemoryLabActionResult): string {
  if (result.touchDeck) {
    return `已预制 ${result.touchDeck.hotspots.length} 个触摸点`
  }
  if (result.touchLog) {
    return `触摸${formatTouchHotspotLabel(result.touchLog.hotspotId)}：${result.touchLog.outcome}`
  }
  if (/^touch deck \d+ hotspots$/.test(summary)) {
    return summary.replace(/^touch deck (\d+) hotspots$/, '已预制 $1 个触摸点')
  }
  return summary
}

function formatTouchHotspotLabel(hotspotId: string): string {
  const labels: Record<string, string> = {
    head: '头部',
    face: '脸颊',
    hand: '手边',
    cup: '杯子',
    body: '身体',
  }
  return labels[hotspotId] ?? hotspotId
}

function RunWorkbenchPanel(props: {
  runs: MemoryLabRunEntry[]
  selectedRun?: MemoryLabRunEntry
  filter: MemoryLabActionResult['action'] | 'all'
  inputText: string
  proactiveInput: string
  activeSessionId?: string
  pending: boolean
  pendingAction?: string
  onSelectRun: (runId: string) => void
  onFilterChange: (filter: MemoryLabActionResult['action'] | 'all') => void
  onRefresh: () => void
  onInputChange: (text: string) => void
  onProactiveInputChange: (text: string) => void
  onRunPassive: () => void
  onContinueProactive: () => void
}) {
  const filteredRuns = props.filter === 'all'
    ? props.runs
    : props.runs.filter((run) => run.action === props.filter)
  const selectedRun = props.selectedRun && filteredRuns.some((run) => run.id === props.selectedRun?.id)
    ? props.selectedRun
    : filteredRuns[0] ?? props.selectedRun

  return (
    <section className="memory-lab-run-workbench" aria-label="运行日志工作台">
      <aside className="memory-lab-panel memory-lab-run-list-panel" aria-label="运行记录列表">
        <div className="memory-lab-section-title-row">
          <div>
            <h2>共享运行记录</h2>
            <p>按 run 审计真实链路，不再把聊天体验塞进日志页。</p>
          </div>
          <button type="button" onClick={props.onRefresh}>
            刷新
          </button>
        </div>
        <div className="memory-lab-run-filter-row">
          <label>
            <span>类型</span>
            <select
              aria-label="运行类型过滤"
              value={props.filter}
              onChange={(event) => props.onFilterChange(event.target.value as MemoryLabActionResult['action'] | 'all')}
            >
              {memoryLabActionFilterOptions.map((action) => (
                <option key={action} value={action}>
                  {formatActionFilterLabel(action)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filteredRuns.length === 0 ? (
          <MemoryLabEmptyGuide
            title="当前没有运行记录"
            body="这里按 run 记录真实链路。每一次被动回复、主动 tick、触摸输入都会成为一条可审计运行。"
            actions={['发送被动回复', '信息收集', '生成日程', '主动轮询']}
            compact
          />
        ) : (
          <ol className="memory-lab-modern-run-list">
            {filteredRuns.slice(0, 32).map((run) => (
              <li key={run.id} className={selectedRun?.id === run.id ? 'active' : undefined}>
                <button type="button" onClick={() => props.onSelectRun(run.id)}>
                  <div>
                    <strong>{formatRunDisplayTitle(run)}</strong>
                    <StatusPill status={run.status} />
                  </div>
                  <p>{run.summary}</p>
                  <div className="memory-lab-modern-run-meta">
                    <span>{formatRunClock(run.createdAt)}</span>
                    <span>{getActionLabel(run.action)}</span>
                    <span>{formatRunSourceLabel(run.source)}</span>
                    <span>{formatDuration(run.durationMs)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ol>
        )}
      </aside>

      <section className="memory-lab-panel memory-lab-run-main" aria-label="运行时间线">
        {selectedRun ? (
          <>
            <ModernRunHeader run={selectedRun} />
            <ResultCard result={selectedRun.result} />
            <ModernRunTimeline result={selectedRun.result} />
          </>
        ) : (
          <MemoryLabEmptyGuide
            title="还没有运行"
            body="先触发一轮真实链路。这里会把一次运行拆成输入、规划、上下文构建、AI、TTS/图片和状态写入。"
            actions={['被动回复：自由输入后发送', '主动消息：先主动轮询，再打开候选', '触摸：先预制触摸反应']}
          />
        )}
        <section className="memory-lab-manual-trigger" aria-label="手动触发运行">
          <h3>手动触发</h3>
          <textarea
            aria-label="自由输入"
            value={props.inputText}
            onChange={(event) => props.onInputChange(event.target.value)}
            placeholder="随便和她说一句，本页会显示真实链路里哪些层被送进 prompt。"
          />
          <button
            type="button"
            onClick={props.onRunPassive}
            disabled={props.pending || props.inputText.trim().length === 0}
          >
            {props.pendingAction === 'passive' ? 'AI 回复中' : '发送被动回复'}
          </button>

          {props.activeSessionId ? (
            <div className="memory-lab-proactive-reply">
              <textarea
                aria-label="主动会话自由输入"
                value={props.proactiveInput}
                onChange={(event) => props.onProactiveInputChange(event.target.value)}
                placeholder="主动会话已打开后，在这里继续自由回复。"
              />
              <button
                type="button"
                onClick={props.onContinueProactive}
                disabled={props.pending || props.proactiveInput.trim().length === 0}
              >
                继续主动会话
              </button>
            </div>
          ) : null}
        </section>
      </section>
    </section>
  )
}

function ModernRunHeader(props: { run: MemoryLabRunEntry }) {
  const result = props.run.result
  const aiDuration = sumDurations(result.trace.aiCalls)
  const ttsDuration = sumDurations(result.trace.ttsCalls)
  const tokenEstimate = estimatePromptTokenFootprint(result)
  return (
    <header className="memory-lab-modern-run-header">
      <div>
        <div className="memory-lab-run-title-row">
          <h2>{formatRunDisplayTitle(props.run)}</h2>
          <StatusPill status={props.run.status} />
        </div>
        <p>{props.run.summary}</p>
        <small className="memory-lab-run-id-note">{props.run.id}</small>
      </div>
      <dl>
        <div>
          <dt>开始时间</dt>
          <dd>{formatRunTimestamp(props.run.createdAt)}</dd>
        </div>
        <div>
          <dt>总耗时</dt>
          <dd>{formatDuration(props.run.durationMs)}</dd>
        </div>
        <div>
          <dt>AI 耗时</dt>
          <dd>{formatDuration(aiDuration)}</dd>
        </div>
        <div>
          <dt>TTS 耗时</dt>
          <dd>{formatDuration(ttsDuration)}</dd>
        </div>
        <div>
          <dt>Token</dt>
          <dd>{tokenEstimate}</dd>
        </div>
      </dl>
    </header>
  )
}

function ModernRunTimeline(props: { result: MemoryLabActionResult }) {
  const timeline = buildModernTimeline(props.result)
  return (
    <ol className="memory-lab-modern-timeline">
      {timeline.map((step) => (
        <li key={step.id} className={`memory-lab-modern-timeline-item ${step.status}`}>
          <div className="memory-lab-modern-timeline-marker" />
          <article>
            <header>
              <div>
                <strong>{step.label}</strong>
                <span>{step.kind}</span>
              </div>
              <div>
                <span>{formatDuration(step.durationMs)}</span>
                <StatusPill status={step.status === 'error' ? 'error' : 'ok'} />
              </div>
            </header>
            <p>{step.detail}</p>
            {step.extra ? <div className="memory-lab-modern-step-extra">{step.extra}</div> : null}
          </article>
        </li>
      ))}
    </ol>
  )
}

function StructuredInspector(props: { result: MemoryLabActionResult }) {
  const result = props.result
  const promptLog = getPrimaryPromptLog(result)
  const grounding = getReplyGrounding(result)
  const usedIds = grounding?.usedContextIds ?? []
  const suppressedLayers = result.trace.layerTrace?.contextLayers.filter((layer) => !layer.includedInPrompt && layer.items.length > 0) ?? []
  const sentContextCount = getSentContextItemCount(result)
  const storageChanges = countStorageDiffItems(result.storageDiff)
  return (
    <div className="memory-lab-structured-inspector">
      <InspectorBlock title="本轮结论" badge={formatStatusLabel(result.status)}>
        <div className="memory-lab-inspector-kpi-grid">
          <div>
            <span>动作</span>
            <strong>{getActionLabel(result.action)}</strong>
          </div>
          <div>
            <span>总耗时</span>
            <strong>{formatDuration(getTotalDurationMs(result))}</strong>
          </div>
          <div>
            <span>Provider</span>
            <strong>{formatDuration(getTotalProviderDurationMs(result))}</strong>
          </div>
          <div>
            <span>写入</span>
            <strong>{storageChanges}</strong>
          </div>
        </div>
        {result.error ? <p className="memory-lab-error">{result.error}</p> : null}
      </InspectorBlock>

      <InspectorBlock title="上下文使用" badge={`${sentContextCount} 送入 / ${usedIds.length} 自报`}>
        <div className="memory-lab-inspector-context-grid">
          <div>
            <h4>本地送入 AI</h4>
            {sentContextCount === 0 ? (
              <p className="memory-lab-empty">本轮没有可审计的 context layer。</p>
            ) : (
              <ContextLayerMiniList result={result} included />
            )}
          </div>
          <div>
            <h4>模型自报使用</h4>
            <ContextIdTags ids={usedIds} empty="模型没有自报 usedContextIds。" />
          </div>
        </div>
        {grounding?.reason ? <p className="memory-lab-debug-note">{grounding.reason}</p> : null}
      </InspectorBlock>

      <InspectorBlock title="本地未送入" badge={String(suppressedLayers.length)}>
        {suppressedLayers.length === 0 ? (
          <p className="memory-lab-empty">无被 planner 屏蔽的上下文。</p>
        ) : (
          <div className="memory-lab-tag-cloud danger">
            {suppressedLayers.flatMap((layer) => layer.items.map((item) => (
              <span key={`${layer.sourceId}_${item.id}`}>{`${item.title ?? item.id} (${layer.label})`}</span>
            )))}
          </div>
        )}
      </InspectorBlock>

      <InspectorBlock title="状态变更" badge={String(storageChanges)}>
        <StorageDiffSummary result={result} />
      </InspectorBlock>

      <InspectorBlock title="请求与响应证据" badge={promptLog ? formatPromptLogKindLabel(promptLog.kind) : '无'}>
        {promptLog ? (
          <PromptEvidenceSummary promptLog={promptLog} />
        ) : (
          <p className="memory-lab-empty">本轮没有 prompt payload。</p>
        )}
      </InspectorBlock>

      <InspectorBlock title="原始数据" badge={`${JSON.stringify(result).length} B`}>
        <details className="memory-lab-prompt">
          <summary>展开完整链路日志</summary>
          <TracePanel result={result} />
        </details>
        <details className="memory-lab-prompt">
          <summary>展开原始 JSON</summary>
          <textarea readOnly value={JSON.stringify(result, null, 2)} />
        </details>
      </InspectorBlock>
    </div>
  )
}

function InspectorBlock(props: { title: string; badge?: string; children: ReactNode }) {
  return (
    <section className="memory-lab-inspector-block">
      <div>
        <h3>{props.title}</h3>
        {props.badge ? <span>{props.badge}</span> : null}
      </div>
      {props.children}
    </section>
  )
}

function ContextLayerMiniList(props: { result: MemoryLabActionResult; included: boolean }) {
  const layers = props.result.trace.layerTrace?.contextLayers.filter((layer) =>
    props.included ? layer.includedInPrompt : !layer.includedInPrompt
  ) ?? []
  const items = layers.flatMap((layer) => layer.items.map((item) => ({
    id: `${layer.sourceId}_${item.id}`,
    label: layer.label,
    title: item.title ?? item.id,
  }))).slice(0, 8)
  if (items.length === 0) {
    return <p className="memory-lab-empty">无</p>
  }
  return (
    <ul className="memory-lab-inspector-mini-list">
      {items.map((item) => (
        <li key={item.id}>
          <strong>{item.title}</strong>
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

function PromptEvidenceSummary(props: { promptLog: NonNullable<ReturnType<typeof getPrimaryPromptLog>> }) {
  const { promptLog } = props
  const requestFootprint = getPromptRequestFootprint(promptLog.request)
  const responseFootprint = getPromptResponseFootprint(promptLog.response)
  return (
    <div className="memory-lab-inspector-evidence">
      <dl className="memory-lab-inspector-kpi-grid">
        <div>
          <span>状态</span>
          <strong>{formatRuntimeStatusLabel(promptLog.status)}</strong>
        </div>
        <div>
          <span>请求</span>
          <strong>{requestFootprint ? `${requestFootprint.messageCount} 条` : '无'}</strong>
          {requestFootprint ? <small>{`~${formatNumber(requestFootprint.estimatedTokens)} tokens`}</small> : null}
        </div>
        <div>
          <span>响应</span>
          <strong>{responseFootprint ? `${formatNumber(responseFootprint.charCount)} 字符` : '无'}</strong>
        </div>
        <div>
          <span>类型</span>
          <strong>{formatPromptLogKindLabel(promptLog.kind)}</strong>
        </div>
      </dl>
      {promptLog.error ? <p className="memory-lab-error">{promptLog.error}</p> : null}
      <details className="memory-lab-prompt">
        <summary>查看提示词 payload</summary>
        <pre>{JSON.stringify(promptLog.request, null, 2)}</pre>
      </details>
      <details className="memory-lab-prompt">
        <summary>查看 AI 响应</summary>
        {promptLog.response ? (
          <pre>{JSON.stringify(promptLog.response, null, 2)}</pre>
        ) : (
          <p className="memory-lab-empty">无 AI response。</p>
        )}
      </details>
    </div>
  )
}

function MemoryLabEmptyGuide(props: { title: string; body: string; actions?: string[]; compact?: boolean }) {
  return (
    <section className={`memory-lab-empty-guide${props.compact ? ' compact' : ''}`}>
      <strong>{props.title}</strong>
      <p>{props.body}</p>
      {props.actions?.length ? (
        <ul>
          {props.actions.map((action) => <li key={action}>{action}</li>)}
        </ul>
      ) : null}
    </section>
  )
}

function StatusPill(props: { status: 'ok' | 'error' | 'skipped' | 'success' }) {
  const normalized = props.status === 'success' ? 'ok' : props.status
  return <span className={`memory-lab-status-pill ${normalized}`}>{formatStatusLabel(normalized)}</span>
}

function SidebarServiceRow(props: { label: string; state: 'online' | 'warning' | 'offline'; detail: string }) {
  return (
    <div className={`memory-lab-service-row ${props.state}`}>
      <span />
      <strong>{props.label}</strong>
      <small>{props.detail}</small>
    </div>
  )
}

function SidebarLatestRunSummary(props: { result?: MemoryLabActionResult }) {
  if (!props.result) {
    return (
      <section className="memory-lab-sidebar-section memory-lab-latest-run" aria-label="最近运行摘要">
        <h3>最近运行摘要</h3>
        <p className="memory-lab-empty">还没有运行记录。</p>
      </section>
    )
  }
  const result = props.result
  return (
    <section className="memory-lab-sidebar-section memory-lab-latest-run" aria-label="最近运行摘要">
      <h3>最近运行摘要</h3>
      <dl>
        <div>
          <dt>最近运行</dt>
          <dd>{getResultRunId(result)}</dd>
        </div>
        <div>
          <dt>动作</dt>
          <dd>{getActionLabel(result.action)}</dd>
        </div>
        <div>
          <dt>状态</dt>
          <dd>{formatStatusLabel(result.status)}</dd>
        </div>
        <div>
          <dt>总耗时</dt>
          <dd>{formatDuration(getTotalDurationMs(result))}</dd>
        </div>
        <div>
          <dt>AI 耗时</dt>
          <dd>{formatDuration(sumDurations(result.trace.aiCalls))}</dd>
        </div>
        <div>
          <dt>TTS 耗时</dt>
          <dd>{formatDuration(sumDurations(result.trace.ttsCalls))}</dd>
        </div>
      </dl>
      {result.error ? <p className="memory-lab-error">{result.error}</p> : null}
    </section>
  )
}

function formatStatusLabel(status: 'ok' | 'error' | 'skipped'): string {
  if (status === 'ok') {
    return '成功'
  }
  if (status === 'error') {
    return '失败'
  }
  return '跳过'
}

function formatActionFilterLabel(action: MemoryLabActionResult['action'] | 'all'): string {
  if (action === 'all') {
    return '全部类型'
  }
  return getActionLabel(action)
}

function ContextIdTags(props: { ids: string[]; empty: string }) {
  if (props.ids.length === 0) {
    return <p className="memory-lab-empty">{props.empty}</p>
  }
  return (
    <div className="memory-lab-tag-cloud">
      {props.ids.map((id) => <span key={id}>{id}</span>)}
    </div>
  )
}

function StorageDiffSummary(props: { result: MemoryLabActionResult }) {
  const rows = [
    ['消息', props.result.storageDiff.newMessages.map((message) => message.id)],
    ['用户记忆', props.result.storageDiff.newMemories.map((memory) => memory.id)],
    ['角色日程', props.result.storageDiff.newDayEvents.map((event) => event.id)],
    ['环境信号', props.result.storageDiff.newEnvironmentSignals.map((signal) => signal.id)],
    ['主动候选', props.result.storageDiff.newCandidates.map((candidate) => candidate.id)],
    ['主动消息箱', props.result.storageDiff.newProactiveOutboxItems.map((item) => item.id)],
    ['表现层', props.result.storageDiff.newPresentations.map((presentation) => presentation.id)],
    ['提示词日志', props.result.storageDiff.newPromptLogs.map((log) => log.id)],
    ['角色生活状态', props.result.storageDiff.newHeroineLifeStates.map((state) => state.id)],
    ['触摸反应包', props.result.storageDiff.newTouchReactionDecks.map((deck) => deck.id)],
  ].filter(([, ids]) => ids.length > 0) as Array<[string, string[]]>
  if (rows.length === 0) {
    return <p className="memory-lab-empty">无 storage diff。</p>
  }
  return (
    <dl className="memory-lab-storage-diff-summary">
      {rows.map(([label, ids]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{ids.join(' / ')}</dd>
        </div>
      ))}
    </dl>
  )
}

function getSentContextItemCount(result: MemoryLabActionResult): number {
  return result.trace.layerTrace?.contextLayers
    .filter((layer) => layer.includedInPrompt)
    .reduce((total, layer) => total + layer.items.length, 0) ?? 0
}

type ModernTimelineStep = {
  id: string
  label: string
  kind: string
  status: 'ok' | 'error' | 'skipped' | 'pending'
  detail: string
  durationMs: number
  extra?: ReactNode
}

function buildModernTimeline(result: MemoryLabActionResult): ModernTimelineStep[] {
  const logs = result.trace.executionLogs
  const inputLog = logs.find((log) => log.stage === 'message') ?? logs[0]
  const plannerLog = logs.find((log) => log.label === 'PassiveReplyPlanner') ?? logs.find((log) => log.stage === 'planner')
  const replyLog = logs.find((log) => log.stage === 'replyer')
  const presentationLog = logs.find((log) => log.stage === 'presentation')
  const memoryLog = logs.find((log) => log.stage === 'memory' || log.stage === 'storage') ?? logs.at(-1)
  return [
    makeTimelineStep('input', '输入入口', '输入', inputLog, '消息进入 runtime。'),
    makeTimelineStep('planner', '规划器', '决策', plannerLog, '判断下一步动作和允许的上下文。', renderPlannerExtra(plannerLog)),
    makeTimelineStep('context', '上下文构建', '上下文', undefined, '根据 planner 结果构建 prompt 上下文。', renderContextExtra(result)),
    makeTimelineStep('replyer', '回复器', 'AI', replyLog, '调用回复器生成可见输出。'),
    makeTimelineStep('presentation', '表现层', 'TTS / 图片', presentationLog, '把最终回复交给语音或图片表现层。'),
    makeTimelineStep('writeback', '状态写入', '存储', memoryLog, '写入消息、记忆、关系、日程或运行记录。', renderWritebackExtra(result)),
  ]
}

function makeTimelineStep(
  id: string,
  label: string,
  kind: string,
  log: MemoryLabActionResult['trace']['executionLogs'][number] | undefined,
  fallbackDetail: string,
  extra?: ReactNode,
): ModernTimelineStep {
  return {
    id,
    label,
    kind,
    status: log?.status ?? 'skipped',
    detail: log?.detail ?? fallbackDetail,
    durationMs: log?.durationMs ?? 0,
    extra,
  }
}

function renderPlannerExtra(log: MemoryLabActionResult['trace']['executionLogs'][number] | undefined): ReactNode {
  if (!log) {
    return null
  }
  return (
    <dl className="memory-lab-modern-mini-kv">
      <div>
        <dt>工具</dt>
        <dd>{log.toolName ?? 'unknown'}</dd>
      </div>
      <div>
        <dt>原因</dt>
        <dd>{log.reason ?? log.detail}</dd>
      </div>
    </dl>
  )
}

function renderContextExtra(result: MemoryLabActionResult): ReactNode {
  const layers = result.trace.layerTrace?.contextLayers ?? []
  const included = layers.filter((layer) => layer.includedInPrompt)
  const suppressed = layers.filter((layer) => !layer.includedInPrompt && layer.items.length > 0)
  return (
    <div className="memory-lab-context-build-extra">
      <div>
        <strong>{`允许进入 prompt (${included.length})`}</strong>
        <ContextIdTags ids={included.flatMap((layer) => layer.items.map((item) => item.id)).slice(0, 10)} empty="无" />
      </div>
      <div>
        <strong>{`屏蔽 (${suppressed.length})`}</strong>
        <div className="memory-lab-tag-cloud danger">
          {suppressed.flatMap((layer) => layer.items.map((item) => (
            <span key={`${layer.sourceId}_${item.id}`}>{item.id}</span>
          ))).slice(0, 10)}
        </div>
      </div>
    </div>
  )
}

function renderWritebackExtra(result: MemoryLabActionResult): ReactNode {
  const count = countStorageDiffItems(result.storageDiff)
  return <small>{`状态变更 ${count} 项`}</small>
}

function getResultRunId(result: MemoryLabActionResult): string {
  return result.runSnapshot?.id ?? result.trace.steps[0]?.id ?? `${result.action}_${getResultStartedAt(result)}`
}

function getResultStartedAt(result: MemoryLabActionResult): string {
  return result.runSnapshot?.startedAt ??
    result.storageDiff.newMessages[0]?.createdAt ??
    result.trace.promptLogs[0]?.startedAt ??
    result.trace.aiCalls[0]?.startedAt ??
    result.trace.ttsCalls[0]?.startedAt ??
    new Date(0).toISOString()
}

function getResultTotalDuration(result: MemoryLabActionResult): number {
  return result.runSnapshot?.durationMs ??
    Math.max(
      0,
      ...result.trace.steps.map((step) => step.durationMs),
      ...result.trace.executionLogs.map((log) => log.durationMs),
      sumDurations(result.trace.aiCalls),
      sumDurations(result.trace.ttsCalls),
    )
}

function summarizeMemoryLabResult(result: MemoryLabActionResult): string {
  if (result.error) {
    return result.error
  }
  if (result.reply?.text) {
    return `${result.reply.role === 'heroine' ? '回复' : '消息'}：${truncateText(result.reply.text, 42)}`
  }
  if (result.proactiveResult?.reason) {
    return `主动判断：${result.proactiveResult.reason}`
  }
  if (result.touchLog) {
    return `触摸：${result.touchLog.hotspotId} / ${result.touchLog.outcome}`
  }
  return getActionLabel(result.action)
}

function formatRunClock(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '--:--'
  }
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatRunTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'unknown'
  }
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function sumDurations(items: Array<{ durationMs?: number }>): number {
  return items.reduce((total, item) => total + (item.durationMs ?? 0), 0)
}

function getPrimaryPromptLog(result: MemoryLabActionResult) {
  return [...result.trace.promptLogs].reverse().find((log) =>
    log.kind === 'reply' ||
    log.kind === 'proactive_session' ||
    log.kind === 'proactive_teaser' ||
    log.kind === 'day_planning' ||
    log.kind === 'passive_planner'
  ) ?? result.trace.promptLogs.at(-1)
}

function estimatePromptTokenFootprint(result: MemoryLabActionResult): string {
  const log = getPrimaryPromptLog(result)
  if (!log) {
    return '-'
  }
  const requestChars = JSON.stringify(log.request).length
  const responseChars = log.response ? JSON.stringify(log.response).length : 0
  return `${Math.ceil(requestChars / 4)} / ${Math.ceil((requestChars + responseChars) / 4)}`
}

function countStorageDiffItems(diff: MemoryLabStorageDiff): number {
  return diff.newMessages.length +
    diff.newMemories.length +
    diff.newCharacterLoreCandidates.length +
    diff.newHeroineLifeStates.length +
    diff.newHeroineLifeStateHistory.length +
    diff.newTouchReactionDecks.length +
    diff.newTouchInputLogs.length +
    diff.newDayEvents.length +
    diff.newEnvironmentSignals.length +
    diff.newExternalSignalRuns.length +
    diff.newCandidates.length +
    diff.newProactiveOutboxItems.length +
    diff.changedProactiveOutboxItems.length +
    diff.newDecisionLogs.length +
    diff.newActionDecisionLogs.length +
    diff.newProactiveSourceRuns.length +
    diff.newSessions.length +
    diff.newPromptLogs.length +
    diff.newPresentations.length +
    diff.newAgenticRunTraces.length
}

function truncateText(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text
}

function mergeRunSnapshots(runs: RunSnapshot[]): RunSnapshot[] {
  const byId = new Map<string, RunSnapshot>()
  for (const run of runs) {
    byId.set(run.id, run)
  }
  return Array.from(byId.values()).sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt))
}

function attachLiveAICallsToPendingRuns(
  runs: RunSnapshot[],
  aiCalls: MemoryLabRuntime['ai'] extends { listCalls: () => infer Calls } ? Calls : never,
): RunSnapshot[] {
  const pendingCalls = Array.isArray(aiCalls)
    ? aiCalls.filter((call) => call.status === 'pending')
    : []
  if (pendingCalls.length === 0) {
    return runs
  }
  return runs.map((run) => {
    if (run.status !== 'pending') {
      return run
    }
    const existingToolIds = new Set(run.toolCalls.map((call) => call.id))
    const liveToolCalls: ToolCallLog[] = pendingCalls
      .filter((call) => !existingToolIds.has(`live_${call.id}`))
      .map((call) => ({
        id: `live_${call.id}`,
        runId: run.id,
        kind: 'ai',
        toolName: call.kind,
        provider: 'AIClient',
        requestId: call.requestId,
        status: 'pending',
        startedAt: call.startedAt,
        request: call.request,
        response: call.response,
        error: call.error,
      }))
    if (liveToolCalls.length === 0) {
      return run
    }
    return {
      ...run,
      toolCalls: [...run.toolCalls, ...liveToolCalls],
    }
  })
}

function summarizeRunSnapshot(run: RunSnapshot): string {
  const failedSteps = run.steps.filter((step) => step.status === 'error').length
  const aiCalls = run.toolCalls.filter((call) => call.kind === 'ai').length
  const mediaCalls = run.toolCalls.filter((call) => call.kind === 'tts' || call.kind === 'image').length
  const writeCount = run.stateMutations.length
  const blockedCount = run.suppressedTexts.length
  const parts = [
    `${run.steps.length} 个步骤`,
    `${aiCalls} 次 AI`,
    `${mediaCalls} 次表现层`,
    `${writeCount} 条写入`,
  ]
  if (failedSteps > 0) {
    parts.push(`${failedSteps} 个失败步骤`)
  }
  if (blockedCount > 0) {
    parts.push(`${blockedCount} 条压制文本`)
  }
  return parts.join(' · ')
}

function RuntimeRunSnapshotPanel(props: {
  runs: RunSnapshot[]
  selectedRun?: RunSnapshot
  filter: string
  onFilterChange: (filter: string) => void
  onSelectRun: (runId: string) => void
  onRefresh: () => void
}) {
  const actionOptions = ['all', ...Array.from(new Set(props.runs.map((run) => run.action)))]
  const filteredRuns = props.filter === 'all'
    ? props.runs
    : props.runs.filter((run) => run.action === props.filter)
  const selectedRun = props.selectedRun && filteredRuns.some((run) => run.id === props.selectedRun?.id)
    ? props.selectedRun
    : filteredRuns[0]
  return (
    <section className="memory-lab-panel memory-lab-runtime-audit" aria-label="Runtime run snapshots">
      <div className="memory-lab-section-title-row">
        <div>
          <h2>运行快照</h2>
          <p>这里直接读取持久化运行快照：每轮动作的步骤、工具调用、状态写入、失败文本压制都会落在这里。</p>
        </div>
        <button type="button" onClick={props.onRefresh}>
          刷新快照
        </button>
      </div>
      <label>
        <span>动作类型</span>
        <select
          aria-label="Runtime action filter"
          value={props.filter}
          onChange={(event) => props.onFilterChange(event.target.value)}
        >
          {actionOptions.map((action) => (
            <option key={action} value={action}>
              {action === 'all' ? '全部' : formatRunActionLabel(action)}
            </option>
          ))}
        </select>
      </label>
      {filteredRuns.length === 0 ? (
        <MemoryLabEmptyGuide
          title="还没有运行快照"
          body="运行快照是最完整的后台审计记录。体验页或控制台产生动作后，这里会显示每一步的输入、耗时、工具调用和写入。"
          actions={['体验页：发送一句话或点触摸热点', '控制台：发送被动回复、信息收集、生成日程、主动轮询']}
        />
      ) : (
        <div className="memory-lab-runtime-audit-grid">
          <ol className="memory-lab-shared-run-list">
            {filteredRuns.map((run) => (
              <li
                key={run.id}
                className={`${run.status}${selectedRun?.id === run.id ? ' active' : ''}`}
              >
                <button type="button" onClick={() => props.onSelectRun(run.id)}>
                  <div>
                    <strong>{`${formatRunActionLabel(run.action)} · ${formatRunSourceLabel(run.source)}`}</strong>
                    <span>{formatRuntimeStatusLabel(run.status)}</span>
                  </div>
                  <p>{summarizeRunSnapshot(run)}</p>
                  <small>{`${formatRunClock(run.startedAt)} · ${formatRunTriggerKind(run.trigger.kind)} · ${formatDuration(run.durationMs ?? 0)}`}</small>
                </button>
              </li>
            ))}
          </ol>
          {selectedRun ? <RuntimeRunSnapshotDetail run={selectedRun} /> : null}
        </div>
      )}
    </section>
  )
}

function RuntimeRunSnapshotDetail(props: { run: RunSnapshot }) {
  const run = props.run
  const totalToolMs = run.toolCalls.reduce((total, call) => total + (call.durationMs ?? 0), 0)
  return (
    <article className={`memory-lab-runtime-detail ${run.status}`}>
      <header className="memory-lab-runtime-detail__header">
        <div>
          <h3>{`${formatRunActionLabel(run.action)} · ${formatRunSourceLabel(run.source)}`}</h3>
          <p>{summarizeRunSnapshot(run)}</p>
        </div>
        <dl className="memory-lab-mini-kv">
          <dt>运行 ID</dt>
          <dd>{run.id}</dd>
          <dt>状态</dt>
          <dd>{formatRuntimeStatusLabel(run.status)}</dd>
          <dt>总耗时</dt>
          <dd>{formatDuration(run.durationMs ?? 0)}</dd>
          <dt>工具耗时合计</dt>
          <dd>{formatDuration(totalToolMs)}</dd>
          <dt>触发</dt>
          <dd>{formatRunTriggerKind(run.trigger.kind)}</dd>
          <dt>开始时间</dt>
          <dd>{formatRunTimestamp(run.startedAt)}</dd>
        </dl>
      </header>
      {run.error ? <p className="memory-lab-error">{run.error}</p> : null}
      <section className="memory-lab-log-digest" aria-label="运行快照摘要">
        <h3>运行摘要</h3>
        <RunSnapshotDigest run={run} />
      </section>
      {run.trigger.text ? (
        <section className="memory-lab-debug-section">
          <h3>触发输入</h3>
          <p>{run.trigger.text}</p>
        </section>
      ) : null}
      <section className="memory-lab-debug-section">
        <h3>步骤</h3>
        {run.steps.length === 0 ? (
          <p className="memory-lab-empty">无 step。</p>
        ) : (
          <ol className="memory-lab-execution-log">
            {run.steps.map((step) => (
              <li key={step.id} className={`memory-lab-execution-log__item memory-lab-execution-log__item--${step.status}`}>
                <div className="memory-lab-execution-log__head">
                  <span>{formatRuntimeStageLabel(step.stage)}</span>
                  <strong>{formatRuntimeStepLabel(step.label)}</strong>
                  <em>{formatRuntimeStatusLabel(step.status)}</em>
                </div>
                {step.reason ? <p>{step.reason}</p> : null}
                <div className="memory-lab-execution-log__meta">
                  <span>{formatDuration(step.durationMs ?? 0)}</span>
                  {step.error ? <span>{step.error}</span> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="memory-lab-debug-section">
        <h3>工具调用</h3>
        {run.toolCalls.length === 0 ? (
          <p className="memory-lab-empty">无工具调用。</p>
        ) : (
          <ul>
            {run.toolCalls.map((call) => (
              <li key={call.id}>
                <strong>{`${formatAllLogToolKind(call.kind)} / ${formatToolNameLabel(call.toolName)} / ${formatRuntimeStatusLabel(call.status)}`}</strong>
                <span>{formatDuration(call.durationMs ?? 0)}</span>
                {call.provider ? <small>{formatToolProviderLabel(call.provider)}</small> : null}
                {call.requestId ? <small>{`request ${call.requestId}`}</small> : null}
                {call.error ? <small className="memory-lab-error">{call.error}</small> : null}
                <details className="memory-lab-prompt">
                  <summary>请求与响应 payload</summary>
                  <pre>{JSON.stringify({ request: call.request, response: call.response }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="memory-lab-debug-section">
        <h3>状态写入</h3>
        {run.stateMutations.length === 0 ? (
          <p className="memory-lab-empty">无状态写入。</p>
        ) : (
          <ul>
            {run.stateMutations.map((mutation) => (
              <li key={mutation.id}>
                <strong>{`${formatStateMutationOperation(mutation.operation)} ${formatStateEntityLabel(mutation.entityType)}`}</strong>
                <span>{mutation.entityId}</span>
                {mutation.reason ? <small>{formatStateMutationReason(mutation.reason)}</small> : null}
                <details className="memory-lab-prompt">
                  <summary>写入前后</summary>
                  <pre>{JSON.stringify({ before: mutation.before, after: mutation.after }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="memory-lab-debug-section">
        <h3>被压制或失败文本</h3>
        {run.suppressedTexts.length === 0 ? (
          <p className="memory-lab-empty">没有被压制或失败丢失的文本。</p>
        ) : (
          <ul>
            {run.suppressedTexts.map((item) => (
              <li key={item.id}>
                <strong>{formatSuppressedTextSource(item.source)}</strong>
                <span>{item.originalText}</span>
                <small>{item.reason}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
      <details className="memory-lab-prompt">
        <summary>原始 RunSnapshot JSON</summary>
        <textarea readOnly value={JSON.stringify(run, null, 2)} />
      </details>
    </article>
  )
}

type AllRuntimeLogEntry = {
  id: string
  kind: AllRuntimeLogFilter | 'run' | 'step' | 'tool'
  label: string
  summary: string
  status: string
  source: RunSnapshot['source']
  action: string
  startedAt: string
  durationMs: number
  run: RunSnapshot
  payload?: unknown
}

const allRuntimeLogFilters: Array<{ id: AllRuntimeLogFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'error', label: '错误' },
  { id: 'ai', label: 'AI' },
  { id: 'tts', label: 'TTS' },
  { id: 'image', label: '图片' },
  { id: 'context', label: '上下文' },
  { id: 'state', label: '状态写入' },
  { id: 'suppressed', label: '压制文本' },
  { id: 'companion', label: '体验页' },
  { id: 'memory_lab', label: '控制台' },
]

function LivePendingActionCard(props: { action: string; elapsedMs: number }) {
  return (
    <aside className="memory-lab-live-action" aria-live="polite" aria-label="当前运行状态">
      <strong>{`${formatPendingActionLabel(props.action)} 运行中`}</strong>
      <span>{`已耗时 ${formatLiveDuration(props.elapsedMs)}`}</span>
      <p>{formatPendingActionHint(props.action)}</p>
    </aside>
  )
}

function AllRuntimeLogsPanel(props: {
  runs: RunSnapshot[]
  pendingAction?: string
  pendingElapsedMs: number
  filter: AllRuntimeLogFilter
  selectedLogId?: string
  onFilterChange: (filter: AllRuntimeLogFilter) => void
  onSelectLog: (logId: string) => void
  onRefresh: () => void
}) {
  const entries = buildAllRuntimeLogEntries(props.runs)
  const filteredEntries = entries.filter((entry) => matchesAllLogFilter(entry, props.filter))
  const selectedEntry = filteredEntries.find((entry) => entry.id === props.selectedLogId) ?? filteredEntries[0]
  return (
    <section className="memory-lab-panel memory-lab-all-logs" aria-label="All runtime logs">
      <div className="memory-lab-section-title-row">
        <div>
          <h2>全部日志</h2>
          <p>按时间线混合查看运行、步骤、工具调用、状态写入和被压制文本。左边扫读，右边深挖。</p>
        </div>
        <button type="button" onClick={props.onRefresh}>
          刷新日志
        </button>
      </div>
      <div className="memory-lab-log-filter-row" role="toolbar" aria-label="All log filters">
        {allRuntimeLogFilters.map((filter) => (
          <button
            type="button"
            key={filter.id}
            className={props.filter === filter.id ? 'active' : undefined}
            aria-pressed={props.filter === filter.id}
            onClick={() => props.onFilterChange(filter.id)}
          >
            {filter.label}
          </button>
        ))}
      </div>
      {props.pendingAction ? (
        <LivePendingActionCard action={props.pendingAction} elapsedMs={props.pendingElapsedMs} />
      ) : null}
      {filteredEntries.length === 0 ? (
        <MemoryLabEmptyGuide
          title="当前没有可显示日志"
          body="全部日志会把运行、步骤、AI/TTS/图片调用、上下文构建、状态写入混在一条时间线里。"
          actions={props.filter === 'all' ? ['先运行一轮真实链路'] : ['切回「全部」', '或运行包含该类型的新链路']}
        />
      ) : (
        <div className="memory-lab-all-logs-grid">
          <ol className="memory-lab-all-log-list" aria-label="All runtime log timeline">
            {filteredEntries.map((entry) => (
              <li key={entry.id} className={`${entry.status}${selectedEntry?.id === entry.id ? ' active' : ''}`}>
                <button type="button" onClick={() => props.onSelectLog(entry.id)}>
                  <div>
                    <strong>{entry.label}</strong>
                    <span>{formatRuntimeStatusLabel(entry.status)}</span>
                    <span>{formatDuration(entry.durationMs)}</span>
                  </div>
                  <p>{entry.summary}</p>
                  <small>{`${formatRunSourceLabel(entry.source)} · ${formatRunActionLabel(entry.action)} · ${new Date(entry.startedAt).toLocaleTimeString()}`}</small>
                </button>
              </li>
            ))}
          </ol>
          {selectedEntry ? <AllRuntimeLogDetail entry={selectedEntry} /> : null}
        </div>
      )}
    </section>
  )
}

function AllRuntimeLogDetail(props: { entry: AllRuntimeLogEntry }) {
  const entry = props.entry
  return (
    <aside className="memory-lab-all-log-detail" aria-label="All runtime log detail">
      <header>
        <h3>{entry.label}</h3>
        <p>{entry.summary}</p>
        <dl className="memory-lab-mini-kv">
          <dt>状态</dt>
          <dd>{formatRuntimeStatusLabel(entry.status)}</dd>
          <dt>来源</dt>
          <dd>{formatRunSourceLabel(entry.source)}</dd>
          <dt>动作</dt>
          <dd>{formatRunActionLabel(entry.action)}</dd>
          <dt>耗时</dt>
          <dd>{formatDuration(entry.durationMs)}</dd>
          <dt>运行 ID</dt>
          <dd>{entry.run.id}</dd>
        </dl>
      </header>
      <section className="memory-lab-log-digest" aria-label="当前日志摘要">
        <h3>当前条目</h3>
        <LogPayloadDigest entry={entry} />
      </section>
      <section className="memory-lab-log-digest" aria-label="关联运行摘要">
        <h3>所属运行</h3>
        <RunSnapshotDigest run={entry.run} />
      </section>
      {entry.payload ? (
        <details className="memory-lab-prompt">
          <summary>查看当前日志原始 payload</summary>
          <pre>{JSON.stringify(entry.payload, null, 2)}</pre>
        </details>
      ) : null}
      <details className="memory-lab-prompt">
        <summary>展开完整运行快照</summary>
        <RuntimeRunSnapshotDetail run={entry.run} />
      </details>
    </aside>
  )
}

function LogPayloadDigest(props: { entry: AllRuntimeLogEntry }) {
  const payload = props.entry.payload
  if (!payload || typeof payload !== 'object') {
    return <p className="memory-lab-empty">这条日志没有额外 payload。</p>
  }
  const fields = describeLogPayload(props.entry, payload as Record<string, unknown>)
  return (
    <dl className="memory-lab-log-digest-list">
      {fields.map((field) => (
        <div key={field.label}>
          <dt>{field.label}</dt>
          <dd>{field.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function RunSnapshotDigest(props: { run: RunSnapshot }) {
  const run = props.run
  const failedSteps = run.steps.filter((step) => step.status === 'error').length
  const aiCalls = run.toolCalls.filter((call) => call.kind === 'ai').length
  const mediaCalls = run.toolCalls.filter((call) => call.kind === 'tts' || call.kind === 'image').length
  return (
    <dl className="memory-lab-log-digest-list">
      <div>
        <dt>动作</dt>
        <dd>{formatRunActionLabel(run.action)}</dd>
      </div>
      <div>
        <dt>状态</dt>
        <dd>{formatRuntimeStatusLabel(run.status)}</dd>
      </div>
      <div>
        <dt>链路</dt>
        <dd>{`${run.steps.length} 步 · ${failedSteps > 0 ? `${failedSteps} 个失败步骤` : '无失败步骤'}`}</dd>
      </div>
      <div>
        <dt>工具</dt>
        <dd>{`${aiCalls} 次 AI · ${mediaCalls} 次表现层`}</dd>
      </div>
      <div>
        <dt>写入</dt>
        <dd>{`${run.stateMutations.length} 条状态变更`}</dd>
      </div>
    </dl>
  )
}

function describeLogPayload(entry: AllRuntimeLogEntry, payload: Record<string, unknown>): Array<{ label: string; value: string }> {
  if (entry.kind === 'step') {
    return compactDigestFields([
      ['阶段', formatRuntimeStageLabel(String(payload.stage ?? 'unknown'))],
      ['步骤', formatRuntimeStepLabel(String(payload.label ?? entry.label))],
      ['原因', String(payload.reason ?? payload.error ?? entry.summary)],
      ['耗时', formatDuration(entry.durationMs)],
    ])
  }
  if (entry.kind === 'ai' || entry.kind === 'tts' || entry.kind === 'image' || entry.kind === 'context' || entry.kind === 'tool') {
    return describeToolPayload(entry, payload)
  }
  if (entry.kind === 'state') {
    return compactDigestFields([
      ['操作', formatStateMutationOperation(String(payload.operation ?? 'unknown'))],
      ['对象', formatStateEntityLabel(String(payload.entityType ?? 'unknown'))],
      ['对象 ID', String(payload.entityId ?? '-')],
      ['原因', formatStateMutationReason(String(payload.reason ?? '未记录原因'))],
    ])
  }
  if (entry.kind === 'suppressed') {
    return compactDigestFields([
      ['来源', formatSuppressedTextSource(String(payload.source ?? 'unknown'))],
      ['原因', String(payload.reason ?? entry.summary)],
      ['原文', trimDisplayText(String(payload.originalText ?? ''), 120)],
    ])
  }
  return compactDigestFields([
    ['触发类型', formatRunTriggerKind(String(payload.kind ?? 'unknown'))],
    ['输入', trimDisplayText(String(payload.text ?? entry.summary), 120)],
  ])
}

function describeToolPayload(entry: AllRuntimeLogEntry, payload: Record<string, unknown>): Array<{ label: string; value: string }> {
  const requestFootprint = getPromptRequestFootprint(payload.request)
  const responseFootprint = getPromptResponseFootprint(payload.response)
  return compactDigestFields([
    ['工具', `${formatAllLogToolKind(String(payload.kind ?? 'tool') as RunSnapshot['toolCalls'][number]['kind'])} · ${formatToolNameLabel(String(payload.toolName ?? entry.label))}`],
    ['服务', String(payload.provider ?? '未记录')],
    ['请求 ID', String(payload.requestId ?? '无')],
    ['请求规模', requestFootprint
      ? `${requestFootprint.messageCount} 条消息 · ~${formatNumber(requestFootprint.estimatedTokens)} tokens`
      : '无结构化请求'],
    ['响应规模', responseFootprint
      ? `${formatNumber(responseFootprint.charCount)} 字符`
      : '无结构化响应'],
    ['结果', String(payload.error ?? formatRuntimeStatusLabel(entry.status))],
  ])
}

function compactDigestFields(fields: Array<[string, string | undefined]>): Array<{ label: string; value: string }> {
  return fields
    .filter((field): field is [string, string] => Boolean(field[1] && field[1].trim()))
    .map(([label, value]) => ({ label, value }))
}

function getPromptResponseFootprint(response: unknown): { charCount: number } | undefined {
  if (response === undefined || response === null) {
    return undefined
  }
  const text = typeof response === 'string' ? response : JSON.stringify(response)
  return { charCount: text.length }
}

function trimDisplayText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) {
    return normalized || '无'
  }
  return `${normalized.slice(0, maxLength)}...`
}

function buildAllRuntimeLogEntries(runs: RunSnapshot[]): AllRuntimeLogEntry[] {
  const entries: AllRuntimeLogEntry[] = []
  for (const run of runs) {
    entries.push({
      id: `${run.id}_run`,
      kind: 'run',
      label: '运行开始',
      summary: `${formatRunActionLabel(run.action)} · ${formatRunSourceLabel(run.source)}`,
      status: run.status,
      source: run.source,
      action: run.action,
      startedAt: run.startedAt,
      durationMs: run.durationMs ?? 0,
      run,
      payload: run.trigger,
    })
    for (const step of run.steps) {
      entries.push({
        id: step.id,
        kind: 'step',
        label: `步骤 · ${formatRuntimeStepLabel(step.label)}`,
        summary: step.reason ?? step.error ?? formatRuntimeStageLabel(step.stage),
        status: step.status,
        source: run.source,
        action: run.action,
        startedAt: step.startedAt,
        durationMs: step.durationMs ?? 0,
        run,
        payload: step,
      })
    }
    for (const call of run.toolCalls) {
      entries.push({
        id: call.id,
        kind: call.kind === 'ai' || call.kind === 'tts' || call.kind === 'image' || call.kind === 'context'
          ? call.kind
          : 'tool',
        label: `${formatAllLogToolKind(call.kind)} · ${formatToolNameLabel(call.toolName)}`,
        summary: formatToolCallLogSummary(call),
        status: call.status,
        source: run.source,
        action: run.action,
        startedAt: call.startedAt,
        durationMs: call.durationMs ?? 0,
        run,
        payload: call,
      })
    }
    for (const mutation of run.stateMutations) {
      entries.push({
        id: mutation.id,
        kind: 'state',
        label: `状态写入 · ${formatStateMutationOperation(mutation.operation)} ${formatStateEntityLabel(mutation.entityType)}`,
        summary: `${formatStateEntityLabel(mutation.entityType)} ${mutation.entityId}${mutation.reason ? ` · ${formatStateMutationReason(mutation.reason)}` : ''}`,
        status: 'ok',
        source: run.source,
        action: run.action,
        startedAt: mutation.createdAt,
        durationMs: 0,
        run,
        payload: mutation,
      })
    }
    for (const suppressed of run.suppressedTexts) {
      entries.push({
        id: suppressed.id,
        kind: 'suppressed',
        label: `压制文本 · ${formatSuppressedTextSource(suppressed.source)}`,
        summary: suppressed.reason,
        status: 'suppressed',
        source: run.source,
        action: run.action,
        startedAt: suppressed.createdAt,
        durationMs: 0,
        run,
        payload: suppressed,
      })
    }
  }
  return entries.sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt))
}

function formatToolCallLogSummary(call: ToolCallLog): string {
  if (call.error) {
    return call.error
  }
  if (call.kind === 'ai') {
    return `${call.status === 'pending' ? '等待 provider 返回' : 'provider 调用完成'} · ${formatPromptRequestFootprint(call.request)}`
  }
  return call.provider ? formatToolProviderLabel(call.provider) : '工具调用完成'
}

function formatToolProviderLabel(provider: string): string {
  const labels: Record<string, string> = {
    tool: '本地工具',
    planner: '规划器',
    replyer: '回复器',
    presentation: '表现层',
    memory: '记忆系统',
    agentic: 'Agentic 追踪',
    local: '本地构建',
  }
  return labels[provider] ?? provider
}

function formatPromptRequestFootprint(request: unknown): string {
  const metrics = getPromptRequestFootprint(request)
  if (!metrics) {
    return 'payload unknown'
  }
  return `${metrics.messageCount} messages · ${formatNumber(metrics.charCount)} chars · ~${formatNumber(metrics.estimatedTokens)} tokens · max ${formatNumber(metrics.maxMessageChars)} chars/msg`
}

function getPromptRequestFootprint(request: unknown): {
  messageCount: number
  charCount: number
  estimatedTokens: number
  maxMessageChars: number
} | undefined {
  if (!request || typeof request !== 'object') {
    return undefined
  }
  const record = request as { systemPrompt?: unknown; messages?: unknown }
  const systemPrompt = typeof record.systemPrompt === 'string' ? record.systemPrompt : ''
  const messages = Array.isArray(record.messages) ? record.messages : []
  const messageContents = messages.map((message) => {
    if (!message || typeof message !== 'object') {
      return ''
    }
    const content = (message as { content?: unknown }).content
    return typeof content === 'string' ? content : JSON.stringify(content ?? '')
  })
  const charCount = systemPrompt.length + messageContents.reduce((total, content) => total + content.length, 0)
  return {
    messageCount: messages.length + (systemPrompt ? 1 : 0),
    charCount,
    estimatedTokens: Math.ceil(charCount / 4),
    maxMessageChars: Math.max(systemPrompt.length, ...messageContents.map((content) => content.length), 0),
  }
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

function matchesAllLogFilter(entry: AllRuntimeLogEntry, filter: AllRuntimeLogFilter): boolean {
  if (filter === 'all') {
    return true
  }
  if (filter === 'error') {
    return entry.status === 'error' || entry.status === 'failed'
  }
  if (filter === 'companion') {
    return entry.source === 'companion-lab'
  }
  if (filter === 'memory_lab') {
    return entry.source === 'memory-lab'
  }
  return entry.kind === filter
}

function formatAllLogToolKind(kind: RunSnapshot['toolCalls'][number]['kind']): string {
  if (kind === 'ai') {
    return 'AI'
  }
  if (kind === 'tts') {
    return 'TTS'
  }
  if (kind === 'image') {
    return '图片'
  }
  if (kind === 'context') {
    return '上下文'
  }
  return '工具'
}

function formatToolNameLabel(toolName: string): string {
  const labels: Record<string, string> = {
    'Message Ingested': '消息入库',
    'Presentation TTS': '表现层语音',
    'AgenticTrace passive_reply': '被动回复 Agentic 追踪',
    prepare_touch_reaction_deck: '触摸反应预制',
    day_planning: '角色日程规划',
    reply: '回复器',
    replyer: '回复器',
    proactive_teaser: '主动预告',
    proactive_session: '主动开场',
    memory_extraction: '记忆抽取',
    state_extraction: '状态抽取',
    context_builder: '上下文构建',
    presentation_tts: '语音合成',
    image_generation: '图片生成',
    info_collect: '信息收集',
    external_signals: '外部信号',
    passive_planner: '被动规划器',
    synthesize: '语音合成',
  }
  return labels[toolName] ?? toolName
}

function formatRuntimeStepLabel(label: string): string {
  const labels: Record<string, string> = {
    'LocalBrain.receiveUserMessage': '被动回复链路',
    'LocalBrain.planHerDay': '角色日程规划链路',
    'LocalBrain.tick': '主动轮询链路',
    'LocalBrain.openProactiveCandidate': '打开主动候选链路',
    'LocalBrain.receiveProactiveMessage': '主动会话回复链路',
    'LocalBrain.prepareTouchReactionDeck': '触摸反应预制链路',
    'LocalBrain.receiveTouchInput': '触摸输入链路',
  }
  return labels[label] ?? label
}

function formatRunActionLabel(action: string): string {
  const labels: Record<string, string> = {
    passive_reply: '被动回复',
    info_collect: '信息收集',
    day_planning: '角色日程规划',
    proactive_tick: '主动轮询',
    open_proactive: '打开主动候选',
    dismiss_proactive: '忽略主动候选',
    proactive_reply: '主动会话回复',
    touch_deck: '触摸反应预制',
    touch_input: '触摸输入',
    scheduler_tick: '调度轮询',
  }
  return labels[action] ?? action
}

function formatRunSourceLabel(source: RunSnapshot['source']): string {
  const labels: Record<RunSnapshot['source'], string> = {
    'memory-lab': '控制台',
    'companion-lab': '体验页',
    scheduler: '调度器',
    'local-brain': 'LocalBrain',
  }
  return labels[source] ?? source
}

function formatRuntimeStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    ok: '成功',
    success: '成功',
    partial: '部分成功',
    skipped: '跳过',
    blocked: '已屏蔽',
    error: '错误',
    failed: '失败',
    suppressed: '已压制',
    pending: '运行中',
  }
  return labels[status] ?? status
}

function formatTraceStatusLabel(status: string): string {
  return formatRuntimeStatusLabel(status)
}

function formatPromptLogKindLabel(kind: string): string {
  const labels: Record<string, string> = {
    reply: '回复器',
    memory_extraction: '记忆抽取',
    state_extraction: '状态抽取',
    day_planning: '角色日程规划',
    proactive_teaser: '主动预告',
    proactive_session: '主动开场',
    image_prompt: '图片提示词',
  }
  return labels[kind] ?? kind
}

function formatRunTriggerKind(kind: string): string {
  const labels: Record<string, string> = {
    manual: '手动触发',
    user_message: '用户消息',
    touch: '触摸输入',
    prepare_touch: '触摸反应预制',
    scheduler: '调度触发',
    candidate: '主动候选',
    system: '系统触发',
  }
  return labels[kind] ?? kind
}

function formatRuntimeStageLabel(stage: string): string {
  const labels: Record<string, string> = {
    memory_lab: 'Memory Lab 外壳',
    input_gate: '输入门禁',
    state_extraction: '状态抽取',
    context_build: '上下文构建',
    decision_center: '判断中枢',
    tool_execution: '工具执行',
    reply: '回复器',
    session: '会话',
    state_writeback: '状态回写',
    outbox: '主动消息箱',
    planning: '规划',
    presentation: '表现层',
    memory: '记忆',
    context: '上下文',
  }
  return labels[stage] ?? stage
}

function formatStateMutationOperation(operation: string): string {
  const labels: Record<string, string> = {
    create: '新增',
    update: '更新',
    delete: '删除',
    upsert: '写入',
  }
  return labels[operation] ?? operation
}

function formatStateEntityLabel(entityType: string): string {
  const labels: Record<string, string> = {
    actionDecisionLog: '行动决策日志',
    agenticRunTrace: 'Agentic 运行追踪',
    message: '消息',
    memory: '用户记忆',
    promptLog: '提示词日志',
    replyPresentation: '回复表现层',
    relationship: '关系状态',
    relationshipSignal: '关系信号',
    userProfile: '用户画像',
    userSchedule: '用户日程',
    environmentSignal: '环境信号',
    herDayEvent: '角色日程',
    proactiveCandidate: '主动候选',
    proactiveOutbox: '主动消息箱',
    storyArc: '剧情状态',
    characterLoreCandidate: '角色经历候选',
    runSnapshot: '运行快照',
    touchDeck: '触摸反应包',
    touchReactionDeck: '触摸反应包',
    touchLog: '触摸日志',
    heroineLifeState: '角色生活状态',
    heroineLifeStateHistory: '生活状态历史',
  }
  return labels[entityType] ?? entityType
}

function formatStateMutationReason(reason: string): string {
  const labels: Record<string, string> = {
    'created by Memory Lab runtime action': '由 Memory Lab 真实链路写入',
    'relationship changed during runtime action': '运行中关系状态发生变化',
  }
  return labels[reason] ?? reason
}

function formatSuppressedTextSource(source: string): string {
  const labels: Record<string, string> = {
    fallback_reply: '兜底回复',
    failed_tts: '失败语音',
    failed_ai: '失败 AI',
    redaction: '脱敏',
  }
  return labels[source] ?? source
}

function formatTraceTextForResult(result: MemoryLabActionResult, text: string): string {
  if (result.status === 'error' && result.action !== 'touch_input') {
    return text.trim() ? '[失败运行后的兜底文本已压制]' : ''
  }
  return text
}

function ResultCard(props: { result: MemoryLabActionResult }) {
  const result = props.result
  return (
    <article className={`memory-lab-turn ${result.status}`}>
      <div className="memory-lab-result-title">
        <strong>{getActionLabel(result.action)}</strong>
        <span>{result.status}</span>
      </div>
      {result.reply ? (
        <div className="memory-lab-message heroine">
          <strong>{nagisaHeroinePersona.name}</strong>
          <p>{result.reply.text}</p>
        </div>
      ) : null}
      {result.session?.openingMessages.map((message) => (
        <div className="memory-lab-message heroine" key={message.id}>
          <strong>{nagisaHeroinePersona.name}</strong>
          <p>{message.text}</p>
        </div>
      ))}
      {result.proactiveResult ? (
        <p>{result.proactiveResult.reason}</p>
      ) : null}
      {result.storageDiff.newPresentations.map((presentation) => (
        <div className="memory-lab-presentation" key={presentation.id}>
          <span>{`voice ${presentation.voice.status}`}</span>
          <span>{formatMemoryLabVoiceDetail(presentation)}</span>
          <small>{formatProductPresentationVoice(presentation)}</small>
          {result.status === 'ok' ? (
            <dl className="memory-lab-mini-kv">
              <dt>screen text</dt>
              <dd>{presentation.text}</dd>
              <dt>voice text</dt>
              <dd>{presentation.voiceText?.trim() || presentation.text}</dd>
            </dl>
          ) : null}
          {presentation.voice.status === 'ready' && presentation.voice.audioUrl ? (
            <audio
              aria-label="语音播放"
              controls
              preload="metadata"
              src={presentation.voice.audioUrl}
            />
          ) : null}
          {presentation.voice.status === 'ready' && !presentation.voice.audioUrl ? (
            <small className="memory-lab-error">语音已合成，但缺少可播放 audioUrl。</small>
          ) : null}
        </div>
      ))}
      {result.generatedImages?.map((image, index) => (
        <div className="memory-lab-image-result" key={`${image.requestId ?? image.imageUrl ?? 'image'}_${index}`}>
          <span>{`image ${image.status}`}</span>
          <small>{image.provider}</small>
          {image.requestId ? <small>{`req ${image.requestId}`}</small> : null}
          {image.imageUrl ? (
            <img alt="生成的角色自拍" src={image.imageUrl} />
          ) : null}
          {image.b64Json ? (
            <img alt="生成的角色自拍" src={`data:image/png;base64,${image.b64Json}`} />
          ) : null}
          {image.error ? <small className="memory-lab-error">{image.error}</small> : null}
        </div>
      ))}
      {result.error ? <p className="memory-lab-error">{result.error}</p> : null}
    </article>
  )
}

function CharacterBiblePanel() {
  const biographyGateStats = relationshipStages
    .map((stage) => ({
      stage,
      count: nagisaCharacterBiography.filter((event) => event.revealGate === stage).length,
    }))
    .filter((item) => item.count > 0)
  const topBiographyTags = getTopBiographyTags(nagisaCharacterBiography, 8)
  return (
    <section className="memory-lab-panel memory-lab-bible" aria-label="Character Bible">
      <div className="memory-lab-editor-header">
        <div>
          <h2>人物卡与传记库</h2>
          <p>这里展示稳定人设、越界保护和完整编年体传记。展示层用中文，底层 canon id 保持不变，方便 trace 对照。</p>
        </div>
      </div>
      <div className="memory-lab-bible-summary">
        <article>
          <span>传记事件</span>
          <strong>{nagisaCharacterBiography.length}</strong>
          <small>完整编年体事件</small>
        </article>
        <article>
          <span>关系门槛</span>
          <strong>{countBiographyGates(nagisaCharacterBiography)}</strong>
          <small>按阶段控制可聊深度</small>
        </article>
        <article>
          <span>OOC 规则</span>
          <strong>{nagisaHeroinePersona.oocGuards?.length ?? 0}</strong>
          <small>回复器稳定性保护</small>
        </article>
      </div>
      <div className="memory-lab-bible-grid">
        <article className="memory-lab-bible-card">
          <div className="memory-lab-bible-card__head">
            <div>
              <h3>{nagisaHeroinePersona.name}</h3>
              <span>稳定角色卡</span>
            </div>
            <span className="memory-lab-origin-pill origin-builtin">内置</span>
          </div>
          <p>{nagisaHeroinePersona.profile}</p>
          <p>{nagisaHeroinePersona.speakingStyle}</p>
          <div className="memory-lab-source-chip-row">
            {(nagisaHeroinePersona.interests ?? []).map((interest) => (
              <span key={interest}>{interest}</span>
            ))}
          </div>
        </article>
        <article className="memory-lab-bible-card">
          <div className="memory-lab-bible-card__head">
            <div>
              <h3>OOC 保护</h3>
              <span>防止角色跑偏</span>
            </div>
            <span className="memory-lab-origin-pill origin-builtin">内置</span>
          </div>
          <ul>
            {(nagisaHeroinePersona.oocGuards ?? []).map((guard) => (
              <li key={guard}>{guard}</li>
            ))}
          </ul>
        </article>
      </div>
      <section className="memory-lab-biography-map" aria-label="传记开放地图">
        <div>
          <h3>传记开放地图</h3>
          <p>这些门槛决定哪些经历可以进入 prompt。低关系阶段不会把深层家庭创伤直接交给模型。</p>
        </div>
        <div className="memory-lab-biography-map-grid">
          {biographyGateStats.map((item) => (
            <article key={item.stage}>
              <span>{formatRelationshipStageLabel(item.stage)}</span>
              <strong>{`${item.count} 条`}</strong>
              <small>{formatBiographyGateHint(item.stage)}</small>
            </article>
          ))}
        </div>
        <div className="memory-lab-source-chip-row">
          {topBiographyTags.map((tag) => (
            <span key={tag}>{formatBiographyTag(tag)}</span>
          ))}
        </div>
      </section>
      <section className="memory-lab-biography-full" aria-label="Full biography library">
        <h3>{`完整编年体事件 ${nagisaCharacterBiography.length} 条`}</h3>
        <div className="memory-lab-biography-grid">
          {nagisaCharacterBiography.map((event) => (
            <article key={event.id}>
              <div className="memory-lab-biography-card-head">
                <div>
                  <strong>{formatBiographyTitle(event)}</strong>
                  <span>{event.id}</span>
                </div>
                <span className="memory-lab-origin-pill">{formatRelationshipStageLabel(event.revealGate)}</span>
              </div>
              <p>{formatBiographySummary(event)}</p>
              {event.event ? <p>{event.event}</p> : null}
              {event.detail ? <p>{event.detail}</p> : null}
              {event.personalityLink ? <p>{event.personalityLink}</p> : null}
              {event.currentBehavior ? <p>{event.currentBehavior}</p> : null}
              <dl className="memory-lab-biography-meta">
                {event.age ? (
                  <div>
                    <dt>年龄</dt>
                    <dd>{event.age}</dd>
                  </div>
                ) : null}
                {event.period ? (
                  <div>
                    <dt>时期</dt>
                    <dd>{event.period}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>提示词</dt>
                  <dd>{event.cuePhrases?.join(' / ') || '无'}</dd>
                </div>
              </dl>
              <div className="memory-lab-source-chip-row">
                {event.tags.map((tag) => (
                  <span key={tag}>{formatBiographyTag(tag)}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  )
}

const biographyDisplayText: Record<string, { title: string; summary: string }> = {
  nagisa_000_birth: { title: '出生时体弱', summary: '她一开始就带着脆弱的身体，因此“被照顾”和“坚持”构成了她理解生活的底色。' },
  nagisa_001_family_small_house: { title: '古河家的小屋', summary: '她对家的感觉来自温暖、热闹、稍微吵闹的家庭空间，而不是宏大的成就。' },
  nagisa_002_parents_theater_dream: { title: '父母的剧场梦', summary: '父母曾经有表演的梦想，这后来成为她安静的愧疚和敬佩。' },
  nagisa_003_illness_in_childhood: { title: '童年长期生病', summary: '长久的童年病弱让她习惯慢一点，也会在意别人是不是愿意等她。' },
  nagisa_004_kindergarten_group_games: { title: '幼儿园里的集体游戏', summary: '她记得自己想加入大家，却常常迟到或站在圈子外一步。' },
  nagisa_005_elementary_school_friends: { title: '小学时的朋友', summary: '早期友谊让她知道，小小的善意能让害羞的人鼓起勇气开口。' },
  nagisa_006_elementary_absence_pattern: { title: '小学反复缺席', summary: '反复请假让她对“被继续前进的班级忘掉”这件事很敏感。' },
  nagisa_007_first_love_for_old_songs: { title: '旧歌与安心感', summary: '简单的旧歌和孩子气的短句会让她安心，因为它们像安全的节奏。' },
  nagisa_008_middle_school_trying_to_join: { title: '中学时努力加入', summary: '即使身体让稳定出勤变得困难，她也一直想加入普通的学校生活。' },
  nagisa_009_middle_school_quiet_student: { title: '中学里的安静学生', summary: '她变成会先观察房间气氛，再决定自己是否属于这里的安静学生。' },
  nagisa_010_high_school_start: { title: '高中开始', summary: '进入高中让她觉得，普通的日子也许仍然能从小步开始慢慢建立。' },
  nagisa_011_drama_club_dream: { title: '戏剧部的梦想', summary: '戏剧部代表她想和别人站在一起，让脆弱的梦想被看见。' },
  nagisa_012_school_life_interrupted: { title: '被打断的学校生活', summary: '她对“在学校里落后，看着别人继续往前走”有很敏感的联想。' },
  nagisa_013_repeating_third_year: { title: '重读三年级', summary: '重读让她在“被落下”“停在原地”这类语言面前格外谨慎。' },
  nagisa_014_self_encouragement_on_hill: { title: '坡道上的自我鼓励', summary: '当别人害怕下一步时，她会用小而稳定的方式鼓励对方。' },
  nagisa_015_meeting_someone_who_waits: { title: '遇见愿意等待的人', summary: '被一个不催促、愿意等她的人遇见，改变了她对陪伴的理解。' },
  nagisa_016_rebuilding_drama_club: { title: '重建戏剧部', summary: '从几乎没有东西开始重建社团，让她知道梦想可以靠邀请一点点拼起来。' },
  nagisa_017_first_stage_courage: { title: '第一次站上舞台', summary: '站上舞台对她来说不是表演技巧，而是证明自己能和别人站在一起。' },
  nagisa_018_family_work_and_bread: { title: '家里的工作与面包', summary: '家务、食物和笨拙的鼓励，构成了她理解爱的日常模型。' },
  nagisa_019_discovering_old_guilt: { title: '发现旧日愧疚', summary: '知道有人为她放弃过东西，会让她害怕自己的幸福代价太高。' },
  nagisa_020_truth_of_parents_sacrifice: { title: '父母牺牲的真相', summary: '她深处害怕自己的存在成了亲近之人的负担。' },
  nagisa_021_after_graduation_life: { title: '毕业后的生活', summary: '离开学校后，普通生活本身也像舞台，她仍想继续选择明天。' },
  nagisa_022_motherhood_and_fragility: { title: '母性与脆弱', summary: '她被想象的后续人生同时带有温柔与脆弱，亲密话题需要很深的信任。' },
  nagisa_023_small_family_future: { title: '小小家庭的未来', summary: '她希望的未来不是宏大成功，而是像小家庭一样被记得、能继续下去。' },
}

function formatBiographyTitle(event: CharacterBiographyEvent): string {
  return biographyDisplayText[event.id]?.title ?? event.title
}

function formatBiographyIdTitle(id: string): string {
  return biographyDisplayText[id]?.title ?? id
}

function formatBiographySummary(event: CharacterBiographyEvent): string {
  return biographyDisplayText[event.id]?.summary ?? event.summary
}

function countBiographyGates(events: CharacterBiographyEvent[]): string {
  return String(new Set(events.map((event) => event.revealGate)).size)
}

function getTopBiographyTags(events: CharacterBiographyEvent[], limit: number): string[] {
  const counts = new Map<string, number>()
  for (const event of events) {
    for (const tag of event.tags) {
      if (tag === 'biography') {
        continue
      }
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag)
}

function formatBiographyGateHint(stage: RelationshipStage): string {
  const hints: Record<RelationshipStage, string> = {
    stranger: '只放稳定身份和轻量事实。',
    acquaintance: '允许日常、家庭氛围和学校生活。',
    friend: '可进入梦想、落后感和较深经历。',
    close: '才开放家庭亏欠、牺牲和深层脆弱。',
  }
  return hints[stage] ?? '按关系阶段开放。'
}

function formatRelationshipStageLabel(stage: RelationshipStage): string {
  const labels: Record<RelationshipStage, string> = {
    stranger: '陌生',
    acquaintance: '认识',
    friend: '朋友',
    close: '亲近',
  }
  return labels[stage] ?? stage
}

function createFallbackRelationshipState(): RelationshipState {
  return {
    affection: 0,
    trust: 0,
    familiarity: 0,
    mood: 'calm',
    stage: 'friend',
    updatedAt: new Date(0).toISOString(),
    origin: 'unknown_legacy',
  }
}

function formatBiographyTag(tag: string): string {
  const labels: Record<string, string> = {
    biography: '传记',
    health: '健康',
    fragility: '脆弱',
    family: '家庭',
    home: '家',
    dream: '梦想',
    childhood: '童年',
    belonging: '归属感',
    friendship: '友谊',
    school: '学校',
    absence: '缺席',
    comfort: '安心',
    songs: '歌曲',
    effort: '努力',
    quiet: '安静',
    hope: '希望',
    'drama-club': '戏剧部',
    stagnation: '停滞',
    encouragement: '鼓励',
    'small-step': '小步前进',
    companionship: '陪伴',
    stage: '舞台',
    courage: '勇气',
    'daily-life': '日常',
    'deep-biography': '深层传记',
    guilt: '愧疚',
    'after-school': '毕业后',
    future: '未来',
    'relationship_stage:close': '亲近阶段',
    'relationship_stage:friend': '朋友阶段',
  }
  return labels[tag] ?? tag
}

function formatLabTagLabel(tag: string): string {
  const labels: Record<string, string> = {
    ...Object.fromEntries(Object.keys(biographyDisplayText).map((id) => [id, formatBiographyIdTitle(id)])),
    weather: '天气',
    rain: '下雨',
    care: '关心',
    news: '新闻',
    holiday: '节日',
    trend: '趋势',
    interview: '面试',
    exam: '考试',
    work: '工作',
    promise: '承诺',
    reminder: '提醒',
    personal: '个人事项',
    family: '家庭',
    origin_family: '原生家庭',
    stagnation: '停在原地',
    falling_behind: '觉得落后',
    encouragement: '鼓励',
    confidence: '信心',
    school: '学校',
    'drama-club': '戏剧部',
    sensitive: '敏感话题',
    relationship: '关系',
    close: '亲近',
    friend: '朋友',
    acquaintance: '认识',
    stranger: '陌生',
    biography: '传记',
    story: '剧情',
    proactive: '主动消息',
  }
  return labels[tag] ?? formatBiographyTag(tag)
}

function DataSourceOverviewPanel(props: {
  memories: Memory[]
  userProfile?: UserProfile
  userSchedule: UserScheduleItem[]
  environmentSignals: EnvironmentSignal[]
  dayEvents: HerDayEvent[]
  storyArcs: StoryArcState[]
  characterLoreCandidates: CharacterLoreCandidate[]
  voiceConfig: MemoryLabTTSConfig
  imageConfig: MemoryLabImageConfig
}) {
  const acceptedLoreCount = props.characterLoreCandidates.filter((candidate) => candidate.status === 'accepted').length
  const sourceCards: DataSourceOverviewCard[] = [
    {
      group: '角色侧',
      title: '角色卡',
      origin: 'builtin',
      count: 1,
      scope: '稳定人设',
      status: '必进 prompt',
      detail: nagisaHeroinePersona.name,
      sampleIds: [nagisaHeroinePersona.name],
      sampleLabels: [nagisaHeroinePersona.name],
    },
    {
      group: '角色侧',
      title: '角色传记',
      origin: 'builtin',
      count: nagisaCharacterBiography.length,
      scope: '经历召回',
      status: '按关系/话题进入',
      detail: '内置 Canon 传记库',
      sampleIds: nagisaCharacterBiography.slice(0, 3).map((event) => event.id),
      sampleLabels: nagisaCharacterBiography.slice(0, 3).map((event) => formatBiographyTitle(event)),
    },
    {
      group: '角色侧',
      title: '角色补充经历',
      origin: summarizeOrigins(props.characterLoreCandidates),
      count: acceptedLoreCount,
      scope: '候选回填',
      status: acceptedLoreCount > 0 ? '已接受进入 prompt' : '等待审核',
      detail: `候选 ${props.characterLoreCandidates.length} 条，接受后才进入 prompt。`,
      sampleIds: props.characterLoreCandidates.slice(0, 3).map((candidate) => candidate.id),
      sampleLabels: props.characterLoreCandidates.slice(0, 3).map((candidate) => candidate.summary),
    },
    {
      group: '用户侧',
      title: '用户记忆',
      origin: summarizeOrigins(props.memories),
      count: props.memories.length,
      scope: '用户事实/偏好',
      status: props.memories.length > 0 ? '可召回' : '暂无',
      detail: props.memories.length > 0 ? '来自状态抽取或测试种子，按话题进入上下文。' : '还没有本地用户记忆。',
      sampleIds: props.memories.slice(0, 4).map((memory) => memory.id),
      sampleLabels: props.memories.slice(0, 4).map((memory) => memory.summary),
    },
    {
      group: '用户侧',
      title: '用户画像/日程',
      origin: summarizeOrigins([...(props.userProfile ? [props.userProfile] : []), ...props.userSchedule]),
      count: (props.userProfile ? 1 : 0) + props.userSchedule.length,
      scope: '作息/日程/约定',
      status: props.userSchedule.length > 0 ? '可参与主动判断' : '画像待补齐',
      detail: props.userProfile ? props.userProfile.summary : '无用户画像',
      sampleIds: [props.userProfile?.id, ...props.userSchedule.slice(0, 3).map((item) => item.id)].filter(Boolean) as string[],
      sampleLabels: [props.userProfile?.summary, ...props.userSchedule.slice(0, 3).map((item) => item.title)].filter(Boolean) as string[],
    },
    {
      group: '生活与世界',
      title: '她的日程',
      origin: summarizeOrigins(props.dayEvents),
      count: props.dayEvents.length,
      scope: '生活状态',
      status: props.dayEvents.length > 0 ? '可产生主动候选' : '等待生成日程',
      detail: props.dayEvents.length > 0 ? `当前有 ${props.dayEvents.length} 个生活事件会参与主动候选。` : '运行“生成日程”后写入。',
      sampleIds: props.dayEvents.slice(0, 4).map((event) => event.id),
      sampleLabels: props.dayEvents.slice(0, 4).map((event) => event.title),
    },
    {
      group: '生活与世界',
      title: '环境信号',
      origin: summarizeOrigins(props.environmentSignals),
      count: props.environmentSignals.length,
      scope: '天气/新闻/节日',
      status: props.environmentSignals.length > 0 ? '可参与候选池' : '等待信息收集',
      detail: props.environmentSignals.length > 0 ? '这些外部/测试信号会影响主动候选与回复上下文。' : '运行“信息收集”后写入。',
      sampleIds: props.environmentSignals.slice(0, 4).map((signal) => signal.id),
      sampleLabels: props.environmentSignals.slice(0, 4).map((signal) => signal.title),
    },
    {
      group: '关系与剧情',
      title: '好感度剧情',
      origin: summarizeOrigins(props.storyArcs),
      count: props.storyArcs.length,
      scope: '剧情门槛',
      status: props.storyArcs.length > 0 ? '可判断触发/屏蔽' : '暂无剧情状态',
      detail: props.storyArcs.length > 0 ? '剧情会根据关系阶段、话题和已聊状态决定开放或屏蔽。' : '暂无可判断的剧情状态。',
      sampleIds: props.storyArcs.slice(0, 4).map((arc) => arc.id),
      sampleLabels: props.storyArcs.slice(0, 4).map((arc) => arc.title),
    },
    {
      group: '表现层',
      title: '语音',
      origin: 'tts_config',
      count: props.voiceConfig.minimaxApiKey && props.voiceConfig.voiceId ? 1 : 0,
      scope: 'TTS',
      status: props.voiceConfig.minimaxApiKey && props.voiceConfig.voiceId ? '已配置' : '未配置完整',
      detail: props.voiceConfig.voiceId || '未配置声音 ID',
      sampleIds: props.voiceConfig.voiceId ? [props.voiceConfig.voiceId] : [],
      sampleLabels: props.voiceConfig.voiceId ? ['当前 MiniMax 声线'] : [],
    },
    {
      group: '表现层',
      title: '图片/人设图',
      origin: 'image_config',
      count: props.imageConfig.apiKey && props.imageConfig.referenceImageUrl ? 1 : 0,
      scope: 'Seedream',
      status: props.imageConfig.apiKey && props.imageConfig.referenceImageUrl ? '已配置' : '未配置完整',
      detail: props.imageConfig.model,
      sampleIds: props.imageConfig.referenceImageUrl ? ['人设参考图'] : [],
      sampleLabels: props.imageConfig.referenceImageUrl ? ['人设参考图'] : [],
    },
  ]
  const groupedCards = groupDataSourceCards(sourceCards)
  const totalItems = sourceCards.reduce((total, card) => total + card.count, 0)
  const readyCards = sourceCards.filter((card) => card.count > 0).length
  const externalCount = props.environmentSignals.filter((signal) => signal.origin === 'external_api').length
  const voiceReady = isMemoryLabVoiceConfigReady(props.voiceConfig)
  const imageReady = isMemoryLabImageConfigReady(props.imageConfig)
  const stateReadyCount = [
    nagisaHeroinePersona.name,
    nagisaCharacterBiography.length > 0,
    props.userProfile,
    props.memories.length > 0,
    props.environmentSignals.length > 0,
    props.storyArcs.length > 0,
  ].filter(Boolean).length
  const dashboardCards: MemoryLabOverviewDashboardCard[] = [
    {
      title: '真实链路',
      value: '可运行',
      detail: '被动回复、信息收集、日程规划和主动轮询都走同一套沙盒 runtime。',
      tone: 'success',
    },
    {
      title: '状态库完整度',
      value: `${stateReadyCount}/6`,
      detail: '角色、人设、传记、用户侧、环境和剧情这些层会决定上下文质量。',
      tone: stateReadyCount >= 5 ? 'success' : 'warning',
    },
    {
      title: '主动闭环',
      value: props.dayEvents.length > 0 ? '有日程' : '待规划',
      detail: props.dayEvents.length > 0 ? '角色日程已能参与候选生成。' : '还没有她的一天，主动消息会缺少生活状态。',
      tone: props.dayEvents.length > 0 ? 'success' : 'warning',
    },
    {
      title: '表现层',
      value: `${[voiceReady, imageReady].filter(Boolean).length}/2`,
      detail: '语音和图片配置决定体验页是否能把回复变成声音和自拍。',
      tone: voiceReady && imageReady ? 'success' : 'warning',
    },
  ]
  const nextActions = buildOverviewNextActions({
    memories: props.memories,
    userProfile: props.userProfile,
    environmentSignals: props.environmentSignals,
    dayEvents: props.dayEvents,
    voiceReady,
    imageReady,
    pendingLoreCount: props.characterLoreCandidates.filter((candidate) => candidate.status === 'candidate').length,
  })

  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-source-overview" aria-label="Data source overview">
      <div className="memory-lab-overview-dashboard" aria-label="总览仪表盘">
        <div className="memory-lab-overview-lead">
          <span>Memory Lab Console</span>
          <h2>总览仪表盘</h2>
          <p>先看当前沙盒是否具备完整聊天闭环，再下钻到数据源、日志、状态库和配置。这里不展示模型臆测，只展示本地可审计状态。</p>
        </div>
        <div className="memory-lab-overview-card-grid">
          {dashboardCards.map((card) => (
            <article key={card.title} className={`memory-lab-overview-card ${card.tone}`}>
              <span>{card.title}</span>
              <strong>{card.value}</strong>
              <p>{card.detail}</p>
            </article>
          ))}
        </div>
        <aside className="memory-lab-overview-next" aria-label="建议下一步">
          <h3>建议下一步</h3>
          <ol>
            {nextActions.map((action) => (
              <li key={action.title}>
                <strong>{action.title}</strong>
                <span>{action.detail}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <div className="memory-lab-editor-header">
        <div>
          <h2>数据源总览</h2>
          <p>这里按数据来源查看当前沙盒里哪些层可以进入 prompt，以及它们来自 preset、内置配置、AI 生成还是本地设置。</p>
        </div>
      </div>
      <div className="memory-lab-source-hero" aria-label="数据源概况">
        <div>
          <span>当前沙盒数据层</span>
          <strong>{`${readyCards}/${sourceCards.length}`}</strong>
          <small>有内容的数据源</small>
        </div>
        <div>
          <span>可审计条目</span>
          <strong>{totalItems}</strong>
          <small>人物、记忆、日程、环境与表现层</small>
        </div>
        <div>
          <span>真实外部信号</span>
          <strong>{externalCount}</strong>
          <small>来源为外部 API 或 RSS</small>
        </div>
      </div>
      <div className="memory-lab-source-groups">
        {groupedCards.map((group) => (
          <section key={group.name} className="memory-lab-source-group">
            <header>
              <h3>{group.name}</h3>
              <span>{`${group.cards.reduce((total, card) => total + card.count, 0)} 条`}</span>
            </header>
            <div className="memory-lab-source-card-grid">
              {group.cards.map((card) => (
                <DataSourceCard key={card.title} card={card} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  )
}

type MemoryLabOverviewDashboardCard = {
  title: string
  value: string
  detail: string
  tone: 'success' | 'warning'
}

function buildOverviewNextActions(input: {
  memories: Memory[]
  userProfile?: UserProfile
  environmentSignals: EnvironmentSignal[]
  dayEvents: HerDayEvent[]
  voiceReady: boolean
  imageReady: boolean
  pendingLoreCount: number
}): Array<{ title: string; detail: string }> {
  const actions: Array<{ title: string; detail: string }> = []
  if (input.environmentSignals.length === 0) {
    actions.push({ title: '先跑信息收集', detail: '补齐天气、新闻、节日和信息圈，主动候选才有外部素材。' })
  }
  if (input.dayEvents.length === 0) {
    actions.push({ title: '生成她的一天', detail: '角色日程会驱动生活状态、触摸反应和主动消息。' })
  }
  if (!input.userProfile || input.memories.length === 0) {
    actions.push({ title: '补用户侧状态', detail: '用被动回复或编辑页沉淀用户记忆、画像、日程和关系。' })
  }
  if (!input.voiceReady) {
    actions.push({ title: '检查语音配置', detail: '语音没通时，体验页会缺少自动播放和声音链路日志。' })
  }
  if (!input.imageReady) {
    actions.push({ title: '检查图片配置', detail: '自拍/照片意图需要人设图、Ark 密钥、模型和接口地址。' })
  }
  if (input.pendingLoreCount > 0) {
    actions.push({ title: '审核角色经历回填', detail: 'AI 补充经历只进候选池，接受后才会进入角色补充经历层。' })
  }
  if (actions.length === 0) {
    actions.push({ title: '运行一次完整链路', detail: '从被动回复或主动轮询开始，看本轮 prompt、模型自报、耗时和状态写入是否符合预期。' })
  }
  return actions.slice(0, 4)
}

type DataSourceOverviewCard = {
  group: string
  title: string
  origin: LabDataOrigin
  count: number
  scope: string
  status: string
  detail: string
  sampleIds: string[]
  sampleLabels: string[]
}

function groupDataSourceCards(cards: DataSourceOverviewCard[]): Array<{ name: string; cards: DataSourceOverviewCard[] }> {
  const groups = new Map<string, DataSourceOverviewCard[]>()
  for (const card of cards) {
    groups.set(card.group, [...(groups.get(card.group) ?? []), card])
  }
  return Array.from(groups.entries()).map(([name, groupCards]) => ({ name, cards: groupCards }))
}

function DataSourceCard(props: { card: DataSourceOverviewCard }) {
  const card = props.card
  return (
    <article className="memory-lab-source-card">
      <div className="memory-lab-source-card__head">
        <div>
          <strong>{card.title}</strong>
          <span>{card.scope}</span>
        </div>
        <span className={`memory-lab-origin-pill origin-${card.origin}`}>{formatOriginLabel(card.origin, card.count === 0 && card.origin === 'unknown_legacy')}</span>
      </div>
      <div className="memory-lab-source-card__body">
        <div>
          <span>数量</span>
          <strong>{card.count}</strong>
        </div>
        <div>
          <span>状态</span>
          <strong>{card.status}</strong>
        </div>
      </div>
      <p>{card.detail}</p>
      {card.sampleLabels.length > 0 ? (
        <div className="memory-lab-source-chip-row" aria-label={`${card.title} 样例`}>
          {card.sampleLabels.map((label, index) => (
            <span key={`${card.sampleIds[index] ?? label}-${index}`} title={card.sampleIds[index]}>
              {label}
            </span>
          ))}
        </div>
      ) : (
        <small>暂无样例</small>
      )}
    </article>
  )
}

function StateOverviewPanel(props: {
  memories: Memory[]
  relationship: RelationshipState
  userProfile?: UserProfile
  userSchedule: UserScheduleItem[]
  environmentSignals: EnvironmentSignal[]
  dayEvents: HerDayEvent[]
  storyArcs: StoryArcState[]
  characterLoreCandidates: CharacterLoreCandidate[]
  voiceReady: boolean
  imageReady: boolean
}) {
  const acceptedLore = props.characterLoreCandidates.filter((candidate) => candidate.status === 'accepted').length
  const pendingLore = props.characterLoreCandidates.filter((candidate) => candidate.status === 'candidate').length
  const unlockedStories = props.storyArcs.filter((story) => story.status !== 'locked').length
  const plannedDayEvents = props.dayEvents.filter((event) => event.status === 'planned').length
  const activeDayEvents = props.dayEvents.filter((event) => event.status === 'active').length
  const externalSignals = props.environmentSignals.filter((signal) => signal.origin === 'external_api').length
  const overviewGroups: StateOverviewGroup[] = [
    {
      title: '角色侧',
      description: '稳定人设、传记和角色补充经历，是防 OOC 和角色连续性的基础。',
      cards: [
        { title: '角色卡', value: nagisaHeroinePersona.name, detail: '稳定身份和说话风格每轮可用。', status: 'ready' },
        { title: 'Canon 传记', value: `${nagisaCharacterBiography.length} 条`, detail: '按关系阶段和话题进入 prompt。', status: nagisaCharacterBiography.length > 0 ? 'ready' : 'warning' },
        { title: '补充经历', value: `${acceptedLore}/${props.characterLoreCandidates.length}`, detail: pendingLore > 0 ? `${pendingLore} 条候选等待审核。` : '候选接受后才进入上下文。', status: pendingLore > 0 ? 'warning' : 'ready' },
      ],
    },
    {
      title: '用户侧',
      description: '用户记忆、画像、日程和关系数值会共同决定回复边界与主动打扰风险。',
      cards: [
        { title: '关系阶段', value: formatRelationshipStageLabel(props.relationship.stage), detail: `${formatRelationshipMoodLabel(props.relationship.mood)} · 好感 ${props.relationship.affection} · 信任 ${props.relationship.trust}`, status: 'ready' },
        { title: '用户记忆', value: `${props.memories.length} 条`, detail: props.memories[0]?.summary ?? '还没有可召回记忆。', status: props.memories.length > 0 ? 'ready' : 'warning' },
        { title: '画像/日程', value: `${props.userProfile ? 1 : 0}+${props.userSchedule.length}`, detail: props.userProfile?.summary ?? '用户画像还未形成。', status: props.userProfile && props.userSchedule.length > 0 ? 'ready' : 'warning' },
      ],
    },
    {
      title: '生活与世界',
      description: '她的日程、外部信息圈和环境信号支撑“像活着”的主动消息。',
      cards: [
        { title: '她的一天', value: `${props.dayEvents.length} 个事件`, detail: `${plannedDayEvents} 个待发生，${activeDayEvents} 个进行中。`, status: props.dayEvents.length > 0 ? 'ready' : 'warning' },
        { title: '环境信号', value: `${props.environmentSignals.length} 条`, detail: externalSignals > 0 ? `${externalSignals} 条来自外部 API/RSS。` : '当前多为测试种子或待收集。', status: props.environmentSignals.length > 0 ? 'ready' : 'warning' },
        { title: '主动素材', value: props.dayEvents.length + props.environmentSignals.length > 0 ? '可生成' : '不足', detail: '主动候选会从日程、天气、新闻、剧情和最近聊天里产生。', status: props.dayEvents.length + props.environmentSignals.length > 0 ? 'ready' : 'warning' },
      ],
    },
    {
      title: '剧情与表现',
      description: '好感度剧情、语音和图片决定陪伴体验能否从文字走向完整表达。',
      cards: [
        { title: '好感度剧情', value: `${unlockedStories}/${props.storyArcs.length}`, detail: props.storyArcs[0]?.title ?? '暂无剧情状态。', status: props.storyArcs.length > 0 ? 'ready' : 'warning' },
        { title: '语音', value: props.voiceReady ? '已配置' : '待配置', detail: '影响体验页自动播放和 TTS 链路日志。', status: props.voiceReady ? 'ready' : 'warning' },
        { title: '图片/自拍', value: props.imageReady ? '已配置' : '待配置', detail: '影响自拍意图和图片生成链路。', status: props.imageReady ? 'ready' : 'warning' },
      ],
    },
  ]

  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-state-overview" aria-label="状态库总览">
      <div className="memory-lab-editor-header">
        <div>
          <h2>状态库总览</h2>
          <p>这里不是 raw store，而是把当前沙盒的角色侧、用户侧、生活世界、剧情和表现层整理成可审计的状态地图。</p>
        </div>
      </div>
      <div className="memory-lab-state-map">
        {overviewGroups.map((group) => (
          <section key={group.title} className="memory-lab-state-map-group">
            <header>
              <div>
                <h3>{group.title}</h3>
                <p>{group.description}</p>
              </div>
            </header>
            <div className="memory-lab-state-map-card-grid">
              {group.cards.map((card) => (
                <article key={card.title} className={`memory-lab-state-map-card ${card.status}`}>
                  <span>{card.title}</span>
                  <strong>{card.value}</strong>
                  <p>{card.detail}</p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  )
}

type StateOverviewGroup = {
  title: string
  description: string
  cards: Array<{
    title: string
    value: string
    detail: string
    status: 'ready' | 'warning'
  }>
}

function summarizeOrigins(items: Array<{ origin?: LabDataOrigin }>): LabDataOrigin {
  if (items.length === 0) {
    return 'unknown_legacy'
  }
  const origins = new Set(items.map((item) => item.origin ?? 'unknown_legacy'))
  return origins.size === 1 ? [...origins][0] : 'mixed'
}

function formatOriginLabel(origin: LabDataOrigin | string, empty = false): string {
  if (empty) {
    return '暂无来源'
  }
  const labels: Record<LabDataOrigin, string> = {
    builtin: '内置',
    scenario_seed: '测试种子',
    user_edit: '手动编辑',
    ai_generated: 'AI 生成',
    external_api: '外部 API',
    runtime_chat: '运行会话',
    memory_extraction: '记忆抽取',
    tts_config: '语音配置',
    image_config: '图片配置',
    mixed: '混合来源',
    unknown_legacy: '未知来源',
  }
  return labels[origin as LabDataOrigin] ?? origin
}

function CharacterSchedulePanel(props: {
  dayEvents: HerDayEvent[]
  editorStatus?: string
  pending: boolean
  onRunPlanning: () => void
  onUpdateDayEvent: (eventId: string, patch: Partial<HerDayEvent>) => void
}) {
  const activeEvents = props.dayEvents.filter((event) => event.status === 'active').length
  const plannedEvents = props.dayEvents.filter((event) => event.status === 'planned').length
  const avgContactDesire = props.dayEvents.length > 0
    ? props.dayEvents.reduce((total, event) => total + event.contactDesire, 0) / props.dayEvents.length
    : 0
  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-schedule-panel" aria-label="Character schedule">
      <div className="memory-lab-editor-header">
        <div>
          <h2>角色日程</h2>
          <p>这是她自己的日程层。生成日程只规划她的一天，不会继续发送主动消息。</p>
        </div>
        {props.editorStatus ? <span>{props.editorStatus}</span> : null}
      </div>
      <div className="memory-lab-section-title-row">
        <h3>她的一天</h3>
        <button type="button" onClick={props.onRunPlanning} disabled={props.pending}>
          生成日程
        </button>
      </div>
      <div className="memory-lab-schedule-summary" aria-label="角色日程摘要">
        <article>
          <span>日程事件</span>
          <strong>{props.dayEvents.length}</strong>
          <small>{`${plannedEvents} 个待发生，${activeEvents} 个进行中`}</small>
        </article>
        <article>
          <span>平均联系欲望</span>
          <strong>{formatScorePercent(avgContactDesire)}</strong>
          <small>越高越可能产生主动候选</small>
        </article>
        <article>
          <span>来源</span>
          <strong>{formatOriginLabel(summarizeOrigins(props.dayEvents), props.dayEvents.length === 0)}</strong>
          <small>每条事件下方保留真实来源</small>
        </article>
      </div>
      {props.dayEvents.length === 0 ? (
        <MemoryLabEmptyGuide
          title="还没有她的一天"
          body="角色日程是主动消息和触摸反应的生活状态来源。生成后会看到她在什么时间做什么、能否被打扰、是否适合联系你。"
          actions={['点击「生成日程」', '日程生成后再运行「主动轮询」']}
        />
      ) : (
        <ul className="memory-lab-memory-editor-list">
          {props.dayEvents.map((event) => (
            <li key={event.id}>
              <div className="memory-lab-memory-editor-meta">
                <strong>{event.title}</strong>
                <span className={`memory-lab-origin-pill origin-${event.origin ?? 'unknown_legacy'}`}>
                  {formatOriginLabel(event.origin ?? 'unknown_legacy')}
                </span>
              </div>
              <small>{formatDayEventWindow(event)}</small>
              <dl className="memory-lab-compact-kv">
                <div>
                  <dt>状态</dt>
                  <dd>{formatDayEventStatusLabel(event.status)}</dd>
                </div>
                <div>
                  <dt>活动</dt>
                  <dd>{formatDayEventActivityLabel(event.activityType)}</dd>
                </div>
                <div>
                  <dt>地点</dt>
                  <dd>{event.location ?? '未指定'}</dd>
                </div>
                <div>
                  <dt>可打扰性</dt>
                  <dd>{formatAvailabilityLabel(event.availability)}</dd>
                </div>
                <div>
                  <dt>联系欲望</dt>
                  <dd>{formatScorePercent(event.contactDesire)}</dd>
                </div>
                <div>
                  <dt>打扰风险</dt>
                  <dd>{formatScorePercent(event.interruptionRisk)}</dd>
                </div>
              </dl>
              <label>
                <span>标题</span>
                <input
                  aria-label={`角色日程标题 ${event.id}`}
                  value={event.title}
                  onChange={(changeEvent) => props.onUpdateDayEvent(event.id, { title: changeEvent.target.value })}
                />
              </label>
              <label>
                <span>摘要</span>
                <textarea
                  aria-label={`角色日程摘要 ${event.id}`}
                  value={event.summary}
                  onChange={(changeEvent) => props.onUpdateDayEvent(event.id, { summary: changeEvent.target.value })}
                />
              </label>
              <div className="memory-lab-source-chip-row">
                <span>{`ID ${event.id}`}</span>
                <span>{`时段 ${event.routineSlot ?? '未指定'}`}</span>
                {event.tags.length > 0 ? event.tags.map((tag) => <span key={tag}>{formatLabTagLabel(tag)}</span>) : <span>无标签</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function TouchLabPanel(props: {
  result?: MemoryLabActionResult
  pending: boolean
  onPrepareDeck: () => void
  onTriggerTouch: (deckId: string | undefined, hotspotId: string, gesture?: TouchGesture) => void
}) {
  const latestDeck = props.result?.touchDeck ?? props.result?.storageDiff.newTouchReactionDecks.at(-1)
  const latestLog = props.result?.touchLog ?? props.result?.storageDiff.newTouchInputLogs.at(-1)
  const enabledHotspots = latestDeck?.hotspots.filter((hotspot) => hotspot.enabled).length ?? 0
  return (
    <section className="memory-lab-panel" aria-label="Touch reaction lab">
      <header className="memory-lab-editor-header">
        <div>
          <h2>触摸互动</h2>
          <p>先按当前日程/生活状态预制触摸反应包；触发时只走本地判断、表现层和日志。</p>
        </div>
        <button type="button" onClick={props.onPrepareDeck} disabled={props.pending}>
          预制触摸反应
        </button>
      </header>
      <div className="memory-lab-schedule-summary" aria-label="触摸互动摘要">
        <article>
          <span>反应包</span>
          <strong>{latestDeck ? '已预制' : '未预制'}</strong>
          <small>{latestDeck ? formatTouchDeckWindow(latestDeck.validFrom, latestDeck.validUntil) : '体验页触摸前需要先生成'}</small>
        </article>
        <article>
          <span>可触摸热点</span>
          <strong>{latestDeck ? `${enabledHotspots}/${latestDeck.hotspots.length}` : '0'}</strong>
          <small>由关系阶段和当前生活状态决定</small>
        </article>
        <article>
          <span>最近触摸</span>
          <strong>{latestLog ? formatTouchOutcomeLabel(latestLog.outcome) : '无'}</strong>
          <small>{latestLog ? `${formatTouchHotspotLabel(latestLog.hotspotId)} · ${formatTouchGestureLabel(latestLog.gesture)}` : '触发后会写入日志'}</small>
        </article>
      </div>
      {latestDeck ? (
        <div className="memory-lab-candidate-grid">
          <article className="memory-lab-candidate-card">
            <div className="memory-lab-candidate-head">
              <div>
                <h3>当前触摸反应包</h3>
                <strong>{formatTouchSceneLabel(latestDeck.scene)}</strong>
              </div>
              <span>{formatRelationshipStageLabel(latestDeck.basedOnRelationshipStage)}</span>
            </div>
            <dl className="memory-lab-compact-kv">
              <div>
                <dt>热点数</dt>
                <dd>{latestDeck.hotspots.length}</dd>
              </div>
              <div>
                <dt>反应数</dt>
                <dd>{latestDeck.reactions.length}</dd>
              </div>
              <div>
                <dt>有效期</dt>
                <dd>{formatTouchDeckWindow(latestDeck.validFrom, latestDeck.validUntil)}</dd>
              </div>
            </dl>
            <ul>
              {latestDeck.hotspots.map((hotspot) => (
                <li key={hotspot.id}>
                  <strong>{hotspot.label}</strong>
                  <span>{`${formatTouchTargetLabel(hotspot.target)} · 需要 ${formatRelationshipStageLabel(hotspot.minRelationshipStage)}`}</span>
                  <small>{hotspot.enabled ? '当前关系允许触发' : hotspot.blockedReason ?? '当前不可触发'}</small>
                  <button
                    type="button"
                    onClick={() => props.onTriggerTouch(latestDeck.id, hotspot.id, 'tap')}
                    disabled={props.pending}
                  >
                    轻点
                  </button>
                </li>
              ))}
            </ul>
            <details className="memory-lab-prompt">
              <summary>查看反应包来源</summary>
              <pre>{JSON.stringify({ deckId: latestDeck.id, lifeStateId: latestDeck.basedOnLifeStateId }, null, 2)}</pre>
            </details>
          </article>
          <article className="memory-lab-candidate-card">
            <h3>最近触摸结果</h3>
            {latestLog ? (
              <>
                <strong>{formatTouchOutcomeLabel(latestLog.outcome)}</strong>
                <span>{`${formatTouchHotspotLabel(latestLog.hotspotId)} · ${formatTouchGestureLabel(latestLog.gesture)}`}</span>
                <small>{`震动意图：${formatHapticPatternLabel(latestLog.hapticPattern)}`}</small>
                <small>{latestLog.reason}</small>
                {props.result?.reply ? <p>{props.result.reply.text}</p> : null}
              </>
            ) : (
              <p className="memory-lab-empty">还没有触发触摸输入。</p>
            )}
          </article>
        </div>
      ) : (
        <MemoryLabEmptyGuide
          title="还没有触摸反应包"
            body="触摸反应会按当前生活状态、关系阶段和可触摸区域预制。体验页触摸时会直接使用这里生成的反应。"
            actions={['点击「预制触摸反应」', '生成后可在这里模拟轻点热点']}
          />
      )}
    </section>
  )
}

function ProactiveCandidatePoolPanel(props: { result?: MemoryLabActionResult }) {
  const evaluations = props.result?.proactiveResult?.diagnostics?.candidateEvaluations ?? []
  const readyCount = evaluations.filter((evaluation) => evaluation.finalDecision === 'ready').length
  const blockedCount = evaluations.filter((evaluation) => evaluation.finalDecision === 'blocked').length
  const sourceRows = Array.from(new Map(evaluations.map((evaluation) => [
    evaluation.sourceId,
    {
      sourceId: evaluation.sourceId,
      sourceLabel: evaluation.sourceLabel,
      total: evaluations.filter((item) => item.sourceId === evaluation.sourceId).length,
      ready: evaluations.filter((item) => item.sourceId === evaluation.sourceId && item.finalDecision === 'ready').length,
      blocked: evaluations.filter((item) => item.sourceId === evaluation.sourceId && item.finalDecision === 'blocked').length,
    },
  ])).values())
  const blockedRows = evaluations.flatMap((evaluation) =>
    evaluation.blockedReasons.map((reason) => ({
      eventId: evaluation.eventId,
      eventTitle: evaluation.eventTitle,
      factorId: reason.factorId,
      label: reason.label,
      reason: reason.reason,
    })),
  )
  return (
    <section className="memory-lab-panel memory-lab-proactive-pool" aria-label="Proactive candidate pool">
      <header className="memory-lab-editor-header">
        <div>
          <h2>主动候选池</h2>
          <p>展示本轮 tick 里每个候选来自哪里、哪些因素加分/扣分、为什么通过或屏蔽。</p>
        </div>
      </header>
      <div className="memory-lab-schedule-summary" aria-label="主动候选摘要">
        <article>
          <span>候选总数</span>
          <strong>{evaluations.length}</strong>
          <small>来自她的日程、用户日程、环境、剧情等来源</small>
        </article>
        <article>
          <span>可发送</span>
          <strong>{readyCount}</strong>
          <small>通过全部决策因素</small>
        </article>
        <article>
          <span>被屏蔽</span>
          <strong>{blockedCount}</strong>
          <small>保留原因，方便调试</small>
        </article>
        <article>
          <span>来源数</span>
          <strong>{sourceRows.length}</strong>
          <small>来源越清楚，主动消息越可解释</small>
        </article>
      </div>
      <div className="memory-lab-candidate-flow" aria-label="主动消息闭环状态">
        {[
          { title: '1. 信息收集', detail: '天气、新闻、节日和信息圈先写入状态库。', state: props.result?.action === 'info_collect' ? 'active' : 'ready' },
          { title: '2. 角色日程', detail: '她的一天决定生活状态和可联系窗口。', state: props.result?.action === 'day_planning' ? 'active' : 'ready' },
          { title: '3. 主动轮询', detail: '统一候选池收集来源并跑判断器。', state: props.result?.action === 'proactive_tick' ? 'active' : evaluations.length > 0 ? 'ready' : 'waiting' },
          { title: '4. 打开候选', detail: '通过判断后生成主动开场并进入会话。', state: readyCount > 0 ? 'ready' : 'waiting' },
        ].map((item) => (
          <article key={item.title} className={item.state}>
            <strong>{item.title}</strong>
            <span>{item.detail}</span>
          </article>
        ))}
      </div>
      <div className="memory-lab-candidate-grid">
        <article className="memory-lab-candidate-card">
          <h3>候选来源矩阵</h3>
          {sourceRows.length === 0 ? (
            <p className="memory-lab-empty">暂无候选来源</p>
          ) : (
            <ul>
              {sourceRows.map((row) => (
                <li key={row.sourceId}>
                  <strong>{row.sourceLabel}</strong>
                  <span>{row.sourceId}</span>
                  <small>{`总数 ${row.total} · 可发 ${row.ready} · 屏蔽 ${row.blocked}`}</small>
                </li>
              ))}
            </ul>
          )}
        </article>
        <article className="memory-lab-candidate-card">
          <h3>屏蔽原因矩阵</h3>
          {blockedRows.length === 0 ? (
            <p className="memory-lab-empty">无屏蔽原因</p>
          ) : (
            <ul>
              {blockedRows.map((row) => (
                <li key={`${row.eventId}-${row.factorId}`}>
                  <strong>{row.label}</strong>
                  <span>{formatDecisionFactorLabel(row.factorId)}</span>
                  <small>{row.eventTitle}</small>
                  <small>{row.reason}</small>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
      {evaluations.length === 0 ? (
        <MemoryLabEmptyGuide
          title="还没有主动候选"
          body="主动候选来自她的日程、用户日程、天气/新闻、约定、剧情和最近聊天后续。候选生成后会进入统一判断器。"
          actions={['先运行「信息收集」刷新环境', '运行「生成日程」写入她的一天', '运行「主动轮询」生成候选池']}
        />
      ) : (
        <div className="memory-lab-candidate-grid">
          {evaluations.map((evaluation) => (
            <article key={evaluation.eventId} className="memory-lab-candidate-card">
              <div className="memory-lab-candidate-head">
                <div>
                  <strong>{evaluation.eventTitle}</strong>
                  <span>{evaluation.sourceLabel}</span>
                </div>
                <span>{formatProactiveDecisionLabel(evaluation.finalDecision)}</span>
              </div>
              <dl className="memory-lab-compact-kv">
                <div>
                  <dt>事件 ID</dt>
                  <dd>{evaluation.eventId}</dd>
                </div>
                <div>
                  <dt>来源</dt>
                  <dd>{evaluation.sourceId}</dd>
                </div>
                <div>
                  <dt>分数</dt>
                  <dd>{evaluation.score === undefined ? '未评分' : evaluation.score}</dd>
                </div>
              </dl>
              <section>
                <h3>评分因素</h3>
                {evaluation.scoreBreakdown.length === 0 ? (
                  <p className="memory-lab-empty">无评分因素</p>
                ) : (
                  <ul>
                    {evaluation.scoreBreakdown.map((factor) => (
                      <li key={factor.factorId}>
                        <strong>{factor.label || formatDecisionFactorLabel(factor.factorId)}</strong>
                        <span>{factor.value}</span>
                        <small>{factor.reason}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3>屏蔽原因</h3>
                {evaluation.blockedReasons.length === 0 ? (
                  <p className="memory-lab-empty">无屏蔽原因</p>
                ) : (
                  <ul>
                    {evaluation.blockedReasons.map((reason) => (
                      <li key={reason.factorId}>
                        <strong>{reason.label || formatDecisionFactorLabel(reason.factorId)}</strong>
                        <small>{reason.reason}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {evaluation.contextIds.length > 0 ? (
                <section>
                  <h3>关联上下文</h3>
                  <div className="memory-lab-source-chip-row">
                    {evaluation.contextIds.map((contextId) => <span key={contextId}>{contextId}</span>)}
                  </div>
                </section>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function EnvironmentInfoPanel(props: { environmentSignals: EnvironmentSignal[] }) {
  const groupedSignals = groupEnvironmentSignals(props.environmentSignals)
  const averageRelevance = props.environmentSignals.length > 0
    ? Math.round((props.environmentSignals.reduce((total, signal) => total + signal.relevance, 0) / props.environmentSignals.length) * 100)
    : 0
  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-environment-panel" aria-label="Environment and information circle">
      <div className="memory-lab-editor-header">
        <div>
          <h2>环境与信息圈</h2>
          <p>天气和新闻默认走真实外部来源；测试种子只作为可辨认的 fixture。</p>
        </div>
      </div>
      <div className="memory-lab-environment-summary" aria-label="环境信号摘要">
        <article>
          <span>环境信号</span>
          <strong>{props.environmentSignals.length}</strong>
          <small>天气 / 新闻 / 节日 / 趋势</small>
        </article>
        <article>
          <span>平均相关度</span>
          <strong>{`${averageRelevance}%`}</strong>
          <small>用于主动候选过滤</small>
        </article>
        <article>
          <span>外部来源</span>
          <strong>{props.environmentSignals.filter((signal) => signal.origin === 'external_api').length}</strong>
          <small>外部 API 或 RSS</small>
        </article>
      </div>

      <div className="memory-lab-environment-layout">
        <article className="memory-lab-info-circle-card">
          <header>
            <div>
              <strong>角色信息圈</strong>
              <span>她会自然关注什么</span>
            </div>
            <span className="memory-lab-origin-pill origin-builtin">内置</span>
          </header>
          <section>
            <h3>信息源</h3>
            {nagisaHeroinePersona.informationSources?.length ? (
              <div className="memory-lab-source-chip-row">
                {nagisaHeroinePersona.informationSources.map((source) => (
                  <span key={source}>{source}</span>
                ))}
              </div>
            ) : (
              <p className="memory-lab-empty">无</p>
            )}
          </section>
          <section>
            <h3>兴趣标签</h3>
            <div className="memory-lab-source-chip-row">
              {(nagisaHeroinePersona.interests ?? []).map((interest) => (
                <span key={interest}>{interest}</span>
              ))}
            </div>
          </section>
          <p>这些不是新闻本身，而是筛选新闻/趋势候选时的角色视角。主动消息应该从这里判断“她为什么会看到这个”。</p>
        </article>

        <div className="memory-lab-environment-groups">
          {props.environmentSignals.length === 0 ? (
            <article className="memory-lab-empty-card">
              <strong>暂无环境信号</strong>
              <p>先运行“信息收集”。失败时这里不会写假天气或假新闻，只在日志里显示真实错误。</p>
            </article>
          ) : (
            groupedSignals.map((group) => (
              <section key={group.kind} className="memory-lab-environment-group">
                <header>
                  <h3>{formatEnvironmentKindLabel(group.kind)}</h3>
                  <span>{`${group.signals.length} 条`}</span>
                </header>
                <div className="memory-lab-environment-signal-grid">
                  {group.signals.map((signal) => (
                    <article key={signal.id} className="memory-lab-environment-signal">
                      <div className="memory-lab-environment-signal__head">
                        <div>
                          <strong>{signal.title}</strong>
                          <span>{signal.id}</span>
                        </div>
                        <span className={`memory-lab-origin-pill origin-${signal.origin ?? 'unknown_legacy'}`}>
                          {formatOriginLabel(signal.origin ?? 'unknown_legacy')}
                        </span>
                      </div>
                      <p>{signal.summary}</p>
                      <div className="memory-lab-relevance-meter" aria-label={`相关度 ${signal.relevance}`}>
                        <span style={{ width: `${Math.max(4, Math.min(100, Math.round(signal.relevance * 100)))}%` }} />
                      </div>
                      <dl className="memory-lab-compact-kv">
                        <div>
                          <dt>相关度</dt>
                          <dd>{signal.relevance}</dd>
                        </div>
                        <div>
                          <dt>时间窗</dt>
                          <dd>{formatEnvironmentWindow(signal)}</dd>
                        </div>
                        <div>
                          <dt>运行来源</dt>
                          <dd>{signal.sourceRunId ?? '无'}</dd>
                        </div>
                      </dl>
                      {signal.tags.length > 0 ? (
                        <div className="memory-lab-source-chip-row">
                          {signal.tags.map((tag) => (
                            <span key={tag}>{formatLabTagLabel(tag)}</span>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </section>
  )
}

function groupEnvironmentSignals(signals: EnvironmentSignal[]): Array<{ kind: EnvironmentSignal['kind']; signals: EnvironmentSignal[] }> {
  const groups = new Map<EnvironmentSignal['kind'], EnvironmentSignal[]>()
  for (const signal of signals) {
    groups.set(signal.kind, [...(groups.get(signal.kind) ?? []), signal])
  }
  return Array.from(groups.entries()).map(([kind, groupSignals]) => ({ kind, signals: groupSignals }))
}

function formatEnvironmentKindLabel(kind: EnvironmentSignal['kind']): string {
  const labels: Record<EnvironmentSignal['kind'], string> = {
    weather: '天气',
    news: '新闻',
    holiday: '节日',
    trend: '趋势',
    local_event: '本地事件',
  }
  return labels[kind]
}

function formatEnvironmentWindow(signal: EnvironmentSignal): string {
  const start = new Date(signal.startsAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  if (!signal.endsAt) {
    return start
  }
  const end = new Date(signal.endsAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  return `${start} - ${end}`
}

function CharacterLoreBackfillPanel(props: {
  candidates: CharacterLoreCandidate[]
  editorStatus?: string
  pending: boolean
  onUpdateStatus: (candidateId: string, action: 'accept' | 'reject' | 'conflict') => void
}) {
  return (
    <section className="memory-lab-panel memory-lab-editor" aria-label="Character lore backfill">
      <div className="memory-lab-editor-header">
        <div>
          <h2>角色经历回填</h2>
          <p>模型补充的角色经历默认只进候选池。接受后才作为“角色补充经历”进入下一轮 context；内置传记仍然是 canon。</p>
        </div>
        {props.editorStatus ? <span>{props.editorStatus}</span> : null}
      </div>
      {props.candidates.length === 0 ? (
        <p className="memory-lab-empty">暂无候选。对话回复里出现 characterLoreCandidateHints 后会显示在这里。</p>
      ) : (
        <div className="memory-lab-candidate-grid">
          {props.candidates.map((candidate) => (
            <article key={candidate.id} className="memory-lab-candidate-card">
              <div className="memory-lab-candidate-head">
                <div>
                  <strong>{candidate.summary}</strong>
                  <span>{candidate.id}</span>
                </div>
                <span>{formatCharacterLoreStatusLabel(candidate.status)}</span>
              </div>
              <dl className="memory-lab-compact-kv">
                <div>
                  <dt>置信度</dt>
                  <dd>{formatScorePercent(candidate.confidence)}</dd>
                </div>
                <div>
                  <dt>来源</dt>
                  <dd>AI 对话候选</dd>
                </div>
              </dl>
              {candidate.relatedBiographyIds.length > 0 ? (
                <div className="memory-lab-source-chip-row">
                  {candidate.relatedBiographyIds.map((id) => <span key={id}>{`传记 ${formatBiographyIdTitle(id)}`}</span>)}
                </div>
              ) : null}
              {candidate.contextIds.length > 0 ? (
                <div className="memory-lab-source-chip-row">
                  {candidate.contextIds.map((id) => <span key={id}>{id}</span>)}
                </div>
              ) : null}
              {candidate.conflictReason ? <small>{`冲突原因：${candidate.conflictReason}`}</small> : null}
              <details>
                <summary>原始回复</summary>
                <p>{candidate.originalReplyText}</p>
              </details>
              <div className="memory-lab-inline-actions">
                <button type="button" disabled={props.pending} onClick={() => props.onUpdateStatus(candidate.id, 'accept')}>
                  {`接受 ${candidate.id}`}
                </button>
                <button type="button" disabled={props.pending} onClick={() => props.onUpdateStatus(candidate.id, 'reject')}>
                  {`拒绝 ${candidate.id}`}
                </button>
                <button type="button" disabled={props.pending} onClick={() => props.onUpdateStatus(candidate.id, 'conflict')}>
                  {`标记冲突 ${candidate.id}`}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function MeetingPlanPanel() {
  const summaryCards = [
    {
      label: '已可验收',
      value: '3 项',
      detail: '真实链路、日志、触摸/主动沙盒已能跑。',
      tone: 'success',
    },
    {
      label: '需要补强',
      value: '3 项',
      detail: '人格配置、用户画像、日程提醒仍需扩展。',
      tone: 'warning',
    },
    {
      label: '未完整',
      value: '1 项',
      detail: '好感度剧情还不是可执行剧情系统。',
      tone: 'danger',
    },
  ]
  const nextPriorities = meetingImplementationPlan.slice(0, 3)
  return (
    <section className="memory-lab-panel memory-lab-plan" aria-label="Meeting goals and implementation plan">
      <header className="memory-lab-plan-header">
        <div>
          <h2>会议目标与差距</h2>
          <p>本页只看聊天闭环，不按主应用完成度计分。先把被动回复、主动消息、记忆分层、用户画像和日志验证做成可反复测试的标准链路。</p>
        </div>
      </header>

      <div className="memory-lab-plan-summary" aria-label="会议目标覆盖度摘要">
        {summaryCards.map((item) => (
          <article key={item.label} className={item.tone}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <p>{item.detail}</p>
          </article>
        ))}
      </div>

      <section className="memory-lab-plan-focus" aria-label="下一步优先级">
        <div>
          <span>下一步优先级</span>
          <h3>先把聊天闭环的后端心智补完整</h3>
          <p>从用户画像、关系态度、剧情触发三块开始，避免继续只堆页面和按钮。</p>
        </div>
        <ol>
          {nextPriorities.map((item) => (
            <li key={item.title}>
              <strong>{item.title.replace(/^\d+\.\s*/, '')}</strong>
              <small>{item.verification}</small>
            </li>
          ))}
        </ol>
      </section>

      <div className="memory-lab-plan-grid">
        <section>
          <h3>覆盖度明细</h3>
          <ul className="memory-lab-plan-list compact">
            {meetingGapItems.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <p>{item.status}</p>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>聊天闭环实现计划</h3>
          <ol className="memory-lab-plan-list compact">
            {meetingImplementationPlan.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <p>{item.detail}</p>
                <small>{`验证：${item.verification}`}</small>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h3>MaiBot 日志差距</h3>
          <ul className="memory-lab-plan-list compact">
            {maiBotLogGapItems.map((item) => (
              <li key={item.title}>
                <strong>{item.title}</strong>
                <p>{`我们现在：${item.current}`}</p>
                <p>{`MaiBot：${item.maibot}`}</p>
                <small>{`差距：${item.gap}`}</small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  )
}

function VoiceConfigPanel(props: {
  config: MemoryLabTTSConfig
  savedConfig: MemoryLabTTSConfig
  status?: string
  voiceList: MemoryLabVoiceListItem[]
  voiceListStatus?: string
  onChange: (patch: Partial<MemoryLabTTSConfig>) => void
  onSave: () => void
  onClear: () => void
  onQueryVoices: () => void
}) {
  const ready = isMemoryLabVoiceConfigReady(props.savedConfig)
  const missingVoiceItems = [
    !props.savedConfig.minimaxApiKey ? 'MiniMax 密钥' : undefined,
    !props.savedConfig.voiceId ? '声音 ID' : undefined,
    !props.savedConfig.baseUrl ? '请求地址' : undefined,
    !props.savedConfig.model ? '模型' : undefined,
  ].filter((item): item is string => Boolean(item))
  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-voice-config" aria-label="Voice config">
      <div className="memory-lab-editor-header">
        <div>
          <h2>语音配置</h2>
          <p>这里配置 Memory Lab 的 MiniMax TTS。配置只保存在当前浏览器本地，链路日志不会显示密钥明文。</p>
        </div>
        <span>{ready ? 'MiniMax TTS 已配置' : 'MiniMax TTS 未就绪'}</span>
      </div>

      <div className="memory-lab-voice-status-grid">
        <div className={props.savedConfig.minimaxApiKey ? 'ready' : 'warning'}>
          <span>密钥</span>
          <strong>{props.savedConfig.minimaxApiKey ? '已保存' : '未配置'}</strong>
          <small>日志不会显示明文</small>
        </div>
        <div className={props.savedConfig.voiceId ? 'ready' : 'warning'}>
          <span>声音 ID</span>
          <strong>{props.savedConfig.voiceId || '未配置'}</strong>
          <small>{props.savedConfig.voiceLabel || '决定角色声音'}</small>
        </div>
        <div className={props.savedConfig.model ? 'ready' : 'warning'}>
          <span>模型</span>
          <strong>{props.savedConfig.model || 'speech-2.8-hd'}</strong>
          <small>MiniMax TTS 模型</small>
        </div>
        <div className={props.savedConfig.baseUrl ? 'ready' : 'warning'}>
          <span>请求地址</span>
          <strong>{props.savedConfig.baseUrl || 'https://api.minimaxi.com'}</strong>
          <small>provider base URL</small>
        </div>
      </div>

      <section className="memory-lab-config-section memory-lab-voice-readiness" aria-label="语音链路状态">
        <div>
          <h3>{ready ? '语音链路可用' : '语音链路待补配置'}</h3>
          <p>{ready
            ? '下一次对话会把最终 voice text 送入 MiniMax，并把音频耗时写进运行日志。'
            : 'TTS 不会静默假成功；缺项会进入运行日志，体验页也不会伪装成已播放。'}</p>
        </div>
        <ul className="memory-lab-config-checklist">
          {missingVoiceItems.length > 0 ? (
            missingVoiceItems.map((item) => <li key={item}>{`待配置：${item}`}</li>)
          ) : (
            <>
              <li>已保存密钥、声音 ID、模型和请求地址。</li>
              <li>回复文本与语音文本会分开记录，方便排查 TTS 串词。</li>
            </>
          )}
        </ul>
      </section>

      <div className="memory-lab-voice-form">
        <label>
          <span>MiniMax 密钥</span>
          <input
            aria-label="MiniMax API Key"
            type="password"
            value={props.config.minimaxApiKey}
            autoComplete="off"
            onChange={(event) => props.onChange({ minimaxApiKey: event.target.value })}
            placeholder="sk-..."
          />
        </label>
        <label>
          <span>声音 ID</span>
          <input
            aria-label="MiniMax Voice ID"
            value={props.config.voiceId}
            onChange={(event) => props.onChange({ voiceId: event.target.value })}
            placeholder="输入 demo 中使用的 voice_id"
          />
        </label>
        <label>
          <span>声音显示名</span>
          <input
            aria-label="MiniMax Voice Label"
            value={props.config.voiceLabel ?? ''}
            onChange={(event) => props.onChange({ voiceLabel: event.target.value })}
            placeholder="Nagisa MiniMax"
          />
        </label>
        <label>
          <span>请求地址</span>
          <input
            aria-label="MiniMax Base URL"
            value={props.config.baseUrl ?? ''}
            onChange={(event) => props.onChange({ baseUrl: event.target.value })}
            placeholder="https://api.minimaxi.com"
          />
        </label>
        <label>
          <span>模型</span>
          <input
            aria-label="MiniMax TTS Model"
            value={props.config.model ?? ''}
            onChange={(event) => props.onChange({ model: event.target.value })}
            placeholder="speech-2.8-hd"
          />
        </label>
      </div>

      <div className="memory-lab-voice-actions">
        <button type="button" onClick={props.onSave}>
          保存语音配置
        </button>
        <button type="button" onClick={props.onQueryVoices}>
          查询声音 ID
        </button>
        <button type="button" onClick={props.onClear}>
          清空语音配置
        </button>
      </div>

      {props.status ? <p className="memory-lab-debug-note">{props.status}</p> : null}
      {props.voiceListStatus ? <p className="memory-lab-debug-note">{props.voiceListStatus}</p> : null}
      {!ready ? (
        <p className="memory-lab-error">{`当前还缺 ${missingVoiceItems.join('、')}；发送对话时 TTS 会跳过并在链路日志里显示具体缺项。`}</p>
      ) : null}
      {props.voiceList.length > 0 ? (
        <section className="memory-lab-voice-list" aria-label="MiniMax Voice ID list">
          <h3>可用声音 ID</h3>
          <ul>
            {props.voiceList.slice(0, 80).map((voice) => (
              <li key={`${voice.category}_${voice.id}`}>
                <button
                  type="button"
                  onClick={() => props.onChange({ voiceId: voice.id, voiceLabel: voice.label })}
                >
                  <strong>{voice.id}</strong>
                  <span>{voice.label}</span>
                  <small>{voice.category}{voice.createdTime ? ` · ${voice.createdTime}` : ''}</small>
                  {voice.description ? <small>{voice.description}</small> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  )
}

function ImageConfigPanel(props: {
  config: MemoryLabImageConfig
  savedConfig: MemoryLabImageConfig
  status?: string
  onChange: (patch: Partial<MemoryLabImageConfig>) => void
  onSave: () => void
  onReset: () => void
}) {
  const ready = isMemoryLabImageConfigReady(props.savedConfig)
  const imagePromptLineCount = props.config.imagePrompt.split('\n').filter((line) => line.trim()).length
  const textPromptLineCount = props.config.textPrompt.split('\n').filter((line) => line.trim()).length
  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-image-config" aria-label="Image config">
      <div className="memory-lab-editor-header">
        <div>
          <h2>图片与人设图</h2>
          <p>这里配置 Memory Lab 的 Ark 图片生成。自拍请求会使用人设参考图走图生图，链路日志不会显示密钥明文。</p>
        </div>
        <span>{ready ? 'Ark 图片生成已配置' : 'Ark 图片生成未就绪'}</span>
      </div>

      <div className="memory-lab-image-config-grid">
        <article className="memory-lab-image-reference">
          <div className="memory-lab-image-reference__head">
            <div>
              <h3>当前人设参考图</h3>
              <span>自拍生成会用这张图保持角色外观</span>
            </div>
            <span className="memory-lab-origin-pill origin-image_config">图片配置</span>
          </div>
          <img alt="当前人设参考图" src={props.config.referenceImageUrl} />
          <small>{props.config.referenceImageUrl}</small>
        </article>
        <section className="memory-lab-image-status-panel" aria-label="图片生成配置概况">
          <header>
            <h3>图片生成链路</h3>
            <span>{ready ? '可用' : '待配置'}</span>
          </header>
          <div className="memory-lab-image-status-grid">
            <article>
              <span>Ark 密钥</span>
              <strong>{props.savedConfig.apiKey ? '已保存' : '未配置'}</strong>
              <small>日志不会显示明文</small>
            </article>
            <article>
              <span>模型</span>
              <strong>{props.savedConfig.model || '未配置'}</strong>
              <small>Seedream 图生图/文生图</small>
            </article>
            <article>
              <span>尺寸</span>
              <strong>{props.savedConfig.size}</strong>
              <small>当前生成规格</small>
            </article>
            <article>
              <span>同源代理</span>
              <strong>{memoryLabImageApiPrefix}</strong>
              <small>避免前端直接暴露跨域请求</small>
            </article>
          </div>
        </section>
      </div>

      <div className="memory-lab-config-section">
        <div>
          <h3>基础连接</h3>
          <p>这些字段决定图片工具是否可用。长提示词放在下方高级区，避免配置页一打开就是大段文本。</p>
        </div>
        <div className="memory-lab-voice-form">
          <label>
            <span>Ark 密钥</span>
            <input
              aria-label="Ark Image API Key"
              type="password"
              value={props.config.apiKey}
              autoComplete="off"
              onChange={(event) => props.onChange({ apiKey: event.target.value })}
              placeholder="ark-..."
            />
          </label>
          <label>
            <span>接口地址</span>
            <input
              aria-label="Ark Image Endpoint"
              value={props.config.endpoint}
              onChange={(event) => props.onChange({ endpoint: event.target.value })}
              placeholder="https://ark.cn-beijing.volces.com/api/v3/images/generations"
            />
          </label>
          <label>
            <span>模型</span>
            <input
              aria-label="Ark Image Model"
              value={props.config.model}
              onChange={(event) => props.onChange({ model: event.target.value })}
              placeholder="doubao-seedream-5-0-260128"
            />
          </label>
          <label>
            <span>人设参考图 URL</span>
            <input
              aria-label="人设参考图 URL"
              value={props.config.referenceImageUrl}
              onChange={(event) => props.onChange({ referenceImageUrl: event.target.value })}
              placeholder="/memory-lab/nakojo-persona.png"
            />
          </label>
          <label>
            <span>尺寸</span>
            <input
              aria-label="Ark Image Size"
              value={props.config.size}
              onChange={(event) => props.onChange({ size: event.target.value })}
              placeholder="2K"
            />
          </label>
          <label className="memory-lab-inline-check">
            <input
              aria-label="Ark Image Watermark"
              type="checkbox"
              checked={props.config.watermark}
              onChange={(event) => props.onChange({ watermark: event.target.checked })}
            />
            <span>启用水印</span>
          </label>
        </div>
      </div>

      <details className="memory-lab-config-details">
        <summary>
          <span>高级提示词</span>
          <small>{`文生图 ${textPromptLineCount || 1} 段 · 图生图 ${imagePromptLineCount || 1} 段`}</small>
        </summary>
        <div className="memory-lab-voice-form memory-lab-config-long-form">
          <label>
            <span>文生图示例提示词</span>
            <textarea
              aria-label="Ark Text Prompt"
              value={props.config.textPrompt}
              onChange={(event) => props.onChange({ textPrompt: event.target.value })}
            />
          </label>
          <label>
            <span>图生图自拍提示词</span>
            <textarea
              aria-label="Ark Image Prompt"
              value={props.config.imagePrompt}
              onChange={(event) => props.onChange({ imagePrompt: event.target.value })}
            />
          </label>
        </div>
      </details>

      <div className="memory-lab-voice-actions">
        <button type="button" onClick={props.onSave}>
          保存图片配置
        </button>
        <button type="button" onClick={props.onReset}>
          恢复默认图片配置
        </button>
      </div>

      {props.status ? <p className="memory-lab-debug-note">{props.status}</p> : null}
      {!ready ? (
        <p className="memory-lab-error">当前还缺 Ark 密钥、接口地址、模型或人设图；请求自拍时会在链路日志里显示具体失败。</p>
      ) : null}
    </section>
  )
}

function PromptConfigPanel(props: {
  config: RuntimePromptConfig
  savedConfig: RuntimePromptConfig
  status?: string
  onChange: (patch: Partial<RuntimePromptConfig>) => void
  onSave: () => void
  onReset: () => void
}) {
  const promptStats = [
    {
      label: '规划器',
      title: '私聊决策层',
      detail: '决定下一步动作，不直接生成可见回复。',
      value: `${props.config.passivePlannerSystemPrompt.length.toLocaleString('zh-CN')} 字符`,
    },
    {
      label: '回复器',
      title: '结构化输出契约',
      detail: '约束 screen/voice/segments/grounding/media intent。',
      value: `${props.config.replySystemPrompt.length.toLocaleString('zh-CN')} 字符`,
    },
    {
      label: '风格',
      title: '关系与语气边界',
      detail: '让回复像角色本人，但不替代关系态度配置。',
      value: `${props.config.replyStylePrompt.length.toLocaleString('zh-CN')} 字符`,
    },
  ]
  return (
    <section className="memory-lab-panel memory-lab-editor memory-lab-prompt-config" aria-label="规划器与提示词配置">
      <div className="memory-lab-editor-header">
        <div>
          <h2>规划器与提示词</h2>
          <p>这里配置私聊规划器、回复器 JSON 契约和回复风格。规划器不是角色本人，只负责决定下一步动作和允许哪些上下文进入回复器。</p>
        </div>
        <span>{props.savedConfig.passivePlannerSystemPrompt ? '已保存' : '使用默认'}</span>
      </div>

      <div className="memory-lab-prompt-role-grid" aria-label="提示词职责分层">
        {promptStats.map((item) => (
          <article key={item.label}>
            <span>{item.label}</span>
            <strong>{item.title}</strong>
            <small>{item.detail}</small>
            <em>{item.value}</em>
          </article>
        ))}
      </div>

      <div className="memory-lab-config-section">
        <div>
          <h3>编辑原则</h3>
          <p>默认只展示职责和规模；真正的大段系统提示词收在下面，避免控制台被 prompt 淹没。保存后会重建沙盒 runtime。</p>
        </div>
        <ul className="memory-lab-config-checklist">
          <li>规划器负责动作决策和上下文筛选。</li>
          <li>回复器负责自然语言、语音文本和媒体意图。</li>
          <li>风格提示词只管表达边界，不承担记忆事实。</li>
        </ul>
      </div>

      <details className="memory-lab-config-details">
        <summary>
          <span>编辑私聊规划器提示词</span>
          <small>决定回不回、怎么回、哪些上下文可进入回复器</small>
        </summary>
        <label>
          <span>私聊规划器系统提示词</span>
          <textarea
            aria-label="Passive Planner Prompt"
            value={props.config.passivePlannerSystemPrompt}
            onChange={(event) => props.onChange({ passivePlannerSystemPrompt: event.target.value })}
          />
        </label>
      </details>
      <details className="memory-lab-config-details">
        <summary>
          <span>编辑回复器输出契约</span>
          <small>屏幕文本、语音文本、分段、grounding、媒体意图</small>
        </summary>
        <label>
          <span>回复器系统提示词</span>
          <textarea
            aria-label="Replyer System Prompt"
            value={props.config.replySystemPrompt}
            onChange={(event) => props.onChange({ replySystemPrompt: event.target.value })}
          />
        </label>
      </details>
      <details className="memory-lab-config-details">
        <summary>
          <span>编辑回复风格提示词</span>
          <small>关系阶段、亲密度、角色稳定性和表达边界</small>
        </summary>
        <label>
          <span>回复风格提示词</span>
          <textarea
            aria-label="Reply Style Prompt"
            value={props.config.replyStylePrompt}
            onChange={(event) => props.onChange({ replyStylePrompt: event.target.value })}
          />
        </label>
      </details>

      <div className="memory-lab-voice-actions">
        <button type="button" onClick={props.onSave}>
          保存提示词配置
        </button>
        <button type="button" onClick={props.onReset}>
          恢复默认提示词
        </button>
      </div>

      {props.status ? <p className="memory-lab-debug-note">{props.status}</p> : null}
      <p className="memory-lab-debug-note">保存后会重建 Memory Lab 沙盒。下一轮被动回复会先跑 passive_planner，再按 planner 的 allowed/suppressed context 构建 reply prompt。</p>
    </section>
  )
}

function UserStateEditor(props: {
  memories: Memory[]
  relationship?: RelationshipState
  editorStatus?: string
  pending: boolean
  onAddMemory: () => void
  onDeleteMemory: (memoryId: string) => void
  onUpdateMemory: (memoryId: string, patch: Partial<Memory>) => void
  onUpdateRelationship: (patch: Partial<RelationshipState>) => void
}) {
  const memoryCount = props.memories.length
  const averageConfidence = memoryCount > 0
    ? props.memories.reduce((total, memory) => total + memory.confidence, 0) / memoryCount
    : 0
  const promiseCount = props.memories.filter((memory) => memory.kind === 'promise').length
  const relationshipLabel = props.relationship
    ? `${formatRelationshipStageLabel(props.relationship.stage)} · ${formatRelationshipMoodLabel(props.relationship.mood)}`
    : '未初始化'
  return (
    <section className="memory-lab-panel memory-lab-editor" aria-label="User memories and relationship editor">
      <div className="memory-lab-editor-header">
        <div>
          <h2>用户记忆与关系</h2>
          <p>这里编辑的是本轮隔离沙盒。保存后，后续被动回复和主动 tick 会读取这些值。</p>
        </div>
        {props.editorStatus ? <span>{props.editorStatus}</span> : null}
      </div>

      <div className="memory-lab-relationship-summary" aria-label="用户关系与记忆摘要">
        <article>
          <span>关系态度</span>
          <strong>{relationshipLabel}</strong>
          <p>{props.relationship
            ? `好感 ${props.relationship.affection} · 信任 ${props.relationship.trust} · 熟悉 ${props.relationship.familiarity}`
            : '沙盒初始化后会显示关系数值。'}</p>
        </article>
        <article>
          <span>本地记忆</span>
          <strong>{`${memoryCount} 条`}</strong>
          <p>{memoryCount > 0 ? `平均置信度 ${formatScorePercent(averageConfidence)}` : '暂无可召回用户记忆。'}</p>
        </article>
        <article>
          <span>承诺/提醒</span>
          <strong>{`${promiseCount} 条`}</strong>
          <p>承诺类记忆会影响主动提醒和打扰判断。</p>
        </article>
      </div>

      <section className="memory-lab-editor-section" aria-label="Relationship editor">
        <h3>关系状态</h3>
        {props.relationship ? (
          <div className="memory-lab-relationship-editor">
            <label>
              <span>关系阶段</span>
              <select
                aria-label="关系阶段"
                value={props.relationship.stage}
                onChange={(event) => props.onUpdateRelationship({ stage: event.target.value as RelationshipStage })}
              >
                {relationshipStages.map((stage) => (
                  <option key={stage} value={stage}>
                    {formatRelationshipStageLabel(stage)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>心情</span>
              <select
                aria-label="心情"
                value={props.relationship.mood}
                onChange={(event) => props.onUpdateRelationship({ mood: event.target.value as RelationshipMood })}
              >
                {relationshipMoods.map((mood) => (
                  <option key={mood} value={mood}>
                    {formatRelationshipMoodLabel(mood)}
                  </option>
                ))}
              </select>
            </label>
            <RelationshipNumberInput label="好感度" value={props.relationship.affection} onChange={(affection) => props.onUpdateRelationship({ affection })} />
            <RelationshipNumberInput label="信任度" value={props.relationship.trust} onChange={(trust) => props.onUpdateRelationship({ trust })} />
            <RelationshipNumberInput label="熟悉度" value={props.relationship.familiarity} onChange={(familiarity) => props.onUpdateRelationship({ familiarity })} />
          </div>
        ) : (
          <p className="memory-lab-empty">{props.pending ? '沙盒初始化中。' : '没有关系状态。'}</p>
        )}
      </section>

      <section className="memory-lab-editor-section" aria-label="User memory editor">
        <div className="memory-lab-section-title-row">
          <h3>本地用户记忆</h3>
          <button type="button" onClick={props.onAddMemory} disabled={props.pending}>
            新增记忆
          </button>
        </div>
        {props.memories.length === 0 ? (
          <p className="memory-lab-empty">无本地用户记忆。</p>
        ) : (
          <ul className="memory-lab-memory-editor-list">
            {props.memories.map((memory) => (
              <li key={memory.id}>
                <div className="memory-lab-memory-editor-meta">
                  <div>
                    <strong>{memory.summary}</strong>
                    <span>{memory.id}</span>
                  </div>
                  <button type="button" onClick={() => props.onDeleteMemory(memory.id)}>
                    删除
                  </button>
                </div>
                <label>
                  <span>摘要</span>
                  <textarea
                    aria-label={`记忆摘要 ${memory.id}`}
                    value={memory.summary}
                    onChange={(event) => props.onUpdateMemory(memory.id, { summary: event.target.value })}
                  />
                </label>
                <div className="memory-lab-memory-editor-controls">
                  <label>
                    <span>类型</span>
                    <select
                      aria-label={`记忆类型 ${memory.id}`}
                      value={memory.kind}
                      onChange={(event) => props.onUpdateMemory(memory.id, { kind: event.target.value as MemoryKind })}
                    >
                      {memoryKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {formatMemoryKindLabel(kind)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>置信度</span>
                    <input
                      aria-label={`记忆置信度 ${memory.id}`}
                      type="number"
                      min="0"
                      max="1"
                      step="0.01"
                      value={memory.confidence}
                      onChange={(event) => props.onUpdateMemory(memory.id, { confidence: Number(event.target.value) })}
                    />
                  </label>
                </div>
                <div className="memory-lab-source-chip-row">
                  <span>{formatMemoryKindLabel(memory.kind)}</span>
                  <span>{`置信度 ${formatScorePercent(memory.confidence)}`}</span>
                  <span>{`创建 ${formatCompactDateTime(memory.createdAt)}`}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}

function UserProfileSchedulePanel(props: {
  profile?: UserProfile
  schedule: UserScheduleItem[]
  environmentSignals: EnvironmentSignal[]
  editorStatus?: string
  pending: boolean
  onUpdateProfile: (patch: Partial<UserProfile>) => void
  onUpdateScheduleItem: (itemId: string, patch: Partial<UserScheduleItem>) => void
}) {
  return (
    <section className="memory-lab-panel memory-lab-editor" aria-label="User profile and schedule editor">
      <div className="memory-lab-editor-header">
        <div>
          <h2>用户画像与日程</h2>
          <p>这是用户侧事实源：画像、作息、兴趣、日程和环境信号会进入被动回复与主动判断。</p>
        </div>
        {props.editorStatus ? <span>{props.editorStatus}</span> : null}
      </div>

      <section className="memory-lab-editor-section">
        <h3>用户画像</h3>
        {props.profile ? (
          <div className="memory-lab-profile-editor">
            <div className="memory-lab-profile-edit-grid">
              <label>
                <span>画像摘要</span>
                <textarea
                  aria-label="用户画像摘要"
                  value={props.profile.summary}
                  onChange={(event) => props.onUpdateProfile({ summary: event.target.value })}
                />
              </label>
              <label>
                <span>称呼偏好</span>
                <input
                  aria-label="称呼偏好"
                  value={props.profile.preferredAddress ?? ''}
                  onChange={(event) => props.onUpdateProfile({ preferredAddress: event.target.value })}
                />
              </label>
            </div>
            <div className="memory-lab-profile-fact-grid" aria-label="用户画像摘要卡片">
              <ProfileFactCard title="兴趣" values={props.profile.interests} empty="无兴趣标签" />
              <ProfileFactCard title="敏感点" values={props.profile.sensitivities} empty="无敏感点" tone="warning" />
              <ProfileFactCard
                title="活跃时段"
                values={[props.profile.activeHours ? `${props.profile.activeHours.startHour}:00 - ${props.profile.activeHours.endHour}:00` : '未设置']}
              />
              <ProfileFactCard
                title="睡眠时段"
                values={[props.profile.sleepHours ? `${props.profile.sleepHours.startHour}:00 - ${props.profile.sleepHours.endHour}:00` : '未设置']}
              />
            </div>
          </div>
        ) : (
          <p className="memory-lab-empty">{props.pending ? '沙盒初始化中。' : '没有用户画像。'}</p>
        )}
      </section>

      <section className="memory-lab-editor-section">
        <h3>用户日程</h3>
        {props.schedule.length === 0 ? (
          <p className="memory-lab-empty">无用户日程。</p>
        ) : (
          <ul className="memory-lab-memory-editor-list memory-lab-state-card-list">
            {props.schedule.map((item) => (
              <li key={item.id}>
                <div className="memory-lab-memory-editor-meta">
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.id}</span>
                  </div>
                  <span>{`${formatUserScheduleKindLabel(item.kind)} · ${formatUserScheduleStatusLabel(item.status)}`}</span>
                </div>
                <label>
                  <span>摘要</span>
                  <textarea
                    aria-label={`用户日程摘要 ${item.id}`}
                    value={item.summary}
                    onChange={(event) => props.onUpdateScheduleItem(item.id, { summary: event.target.value })}
                  />
                </label>
                <div className="memory-lab-source-chip-row">
                  <span>{formatUserScheduleWindow(item)}</span>
                  <span>{`重要性 ${formatScorePercent(item.importance)}`}</span>
                  <span>{`打扰风险 ${formatScorePercent(item.interruptionRisk)}`}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="memory-lab-editor-section">
        <h3>环境信号</h3>
        {props.environmentSignals.length === 0 ? (
          <p className="memory-lab-empty">无环境信号。</p>
        ) : (
          <ul className="memory-lab-memory-editor-list memory-lab-state-card-list">
            {props.environmentSignals.map((signal) => (
              <li key={signal.id}>
                <div className="memory-lab-memory-editor-meta">
                  <div>
                    <strong>{signal.title}</strong>
                    <span>{signal.id}</span>
                  </div>
                  <span>{`${formatEnvironmentKindLabel(signal.kind)} · ${formatOriginLabel(signal.origin ?? 'unknown_legacy')} · 相关度 ${signal.relevance}`}</span>
                </div>
                <small>{signal.summary}</small>
                <div className="memory-lab-source-chip-row">
                  <span>{formatEnvironmentKindLabel(signal.kind)}</span>
                  <span>{formatOriginLabel(signal.origin ?? 'unknown_legacy')}</span>
                  <span>{`相关度 ${formatScorePercent(signal.relevance)}`}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}

function ProfileFactCard(props: { title: string; values: string[]; empty?: string; tone?: 'warning' }) {
  return (
    <article className={`memory-lab-profile-fact ${props.tone ?? ''}`}>
      <strong>{props.title}</strong>
      <div className="memory-lab-source-chip-row">
        {(props.values.length > 0 ? props.values : [props.empty ?? '无']).map((value) => (
          <span key={value}>{value}</span>
        ))}
      </div>
    </article>
  )
}

function formatUserScheduleKindLabel(kind: UserScheduleItem['kind']): string {
  const labels: Record<UserScheduleItem['kind'], string> = {
    flight: '航班',
    interview: '面试',
    exam: '考试',
    work: '工作',
    promise: '承诺',
    reminder: '提醒',
    personal: '个人事项',
  }
  return labels[kind] ?? kind
}

function formatUserScheduleStatusLabel(status: UserScheduleItem['status']): string {
  const labels: Record<UserScheduleItem['status'], string> = {
    planned: '计划中',
    active: '进行中',
    done: '已完成',
    dismissed: '已忽略',
  }
  return labels[status] ?? status
}

function formatUserScheduleWindow(item: UserScheduleItem): string {
  const start = new Date(item.timeWindow.start).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  const end = new Date(item.timeWindow.end).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  return `${start} - ${end}`
}

function StoryStatePanel(props: { storyArcs: StoryArcState[]; pending: boolean }) {
  const availableCount = props.storyArcs.filter((story) => story.status === 'available' || story.status === 'active').length
  const lockedCount = props.storyArcs.filter((story) => story.status === 'locked' || story.status === 'blocked').length
  const discussedCount = props.storyArcs.filter((story) => story.status === 'discussed').length
  return (
    <section className="memory-lab-panel memory-lab-editor" aria-label="Story state">
      <div className="memory-lab-editor-header">
        <div>
          <h2>剧情状态</h2>
          <p>好感度剧情独立于传记：这里看触发条件、关系门槛、是否已聊过，以及为什么被屏蔽。</p>
        </div>
      </div>
      {props.storyArcs.length === 0 ? (
        <p className="memory-lab-empty">{props.pending ? '沙盒初始化中。' : '没有剧情状态。'}</p>
      ) : (
        <>
          <div className="memory-lab-story-summary" aria-label="剧情触发概况">
            <article>
              <span>剧情总数</span>
              <strong>{`${props.storyArcs.length} 条`}</strong>
              <p>剧情只负责关系门槛和话题开放，不替代 canon 传记。</p>
            </article>
            <article>
              <span>可触发</span>
              <strong>{`${availableCount} 条`}</strong>
              <p>满足关系阶段和重复策略后，才允许进入 prompt 或主动候选。</p>
            </article>
            <article>
              <span>未开放/被挡</span>
              <strong>{`${lockedCount} 条`}</strong>
              <p>低好感、重复话题或敏感边界会在这里变成明确屏蔽原因。</p>
            </article>
            <article>
              <span>已聊过</span>
              <strong>{`${discussedCount} 条`}</strong>
              <p>用于防止同一段深层剧情反复触发。</p>
            </article>
          </div>

          <section className="memory-lab-story-flow" aria-label="剧情进入回复链路">
            <div>
              <span>触发链路</span>
              <strong>话题识别 → 关系门槛 → 重复检查 → 上下文放行</strong>
              <p>剧情通过后才会把对应传记和 opening seed 交给回复器；失败时只展示屏蔽原因，不靠模型自由发挥。</p>
            </div>
          </section>

          <div className="memory-lab-story-grid">
            {props.storyArcs.map((story) => (
              <article key={story.id} className={`memory-lab-story-card story-${story.status}`}>
                <header>
                  <div>
                    <strong>{story.title}</strong>
                    <span>{story.id}</span>
                  </div>
                  <span className="memory-lab-origin-pill">{formatStoryStatusLabel(story.status)}</span>
                </header>
                <p>{story.summary}</p>
                <dl className="memory-lab-compact-kv">
                  <div>
                    <dt>当前结论</dt>
                    <dd>{formatStoryDecisionHint(story)}</dd>
                  </div>
                  <div>
                    <dt>关系门槛</dt>
                    <dd>{formatRelationshipStageLabel(story.requiredStage)}</dd>
                  </div>
                  <div>
                    <dt>触发标签</dt>
                    <dd>{story.triggerTags.map(formatLabTagLabel).join(' / ') || '无'}</dd>
                  </div>
                  <div>
                    <dt>关联传记</dt>
                    <dd>{story.relatedBiographyIds.map(formatBiographyIdTitle).join(' / ') || '无'}</dd>
                  </div>
                  <div>
                    <dt>已聊证据</dt>
                    <dd>{story.discussedMemoryIds.join(' / ') || '未聊过'}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function formatStoryDecisionHint(story: StoryArcState): string {
  const hints: Record<StoryArcState['status'], string> = {
    locked: `需要达到${formatRelationshipStageLabel(story.requiredStage)}关系后开放`,
    available: '已满足基础条件，可作为被动回复或主动候选来源',
    active: '正在进行，继续对话会保留剧情上下文',
    blocked: '当前条件不适合触发，会显示屏蔽原因',
    discussed: '已聊过，默认不重复触发',
  }
  return hints[story.status] ?? formatStoryStatusLabel(story.status)
}

function formatStoryStatusLabel(status: StoryArcState['status']): string {
  const labels: Record<StoryArcState['status'], string> = {
    locked: '未解锁',
    available: '可触发',
    active: '进行中',
    blocked: '已屏蔽',
    discussed: '已聊过',
  }
  return labels[status] ?? status
}

function formatRelationshipMoodLabel(mood: RelationshipMood): string {
  const labels: Record<RelationshipMood, string> = {
    low: '低落',
    calm: '平静',
    bright: '明亮',
    shy: '害羞',
    upset: '不安',
  }
  return labels[mood] ?? mood
}

function formatMemoryKindLabel(kind: MemoryKind): string {
  const labels: Record<MemoryKind, string> = {
    preference: '偏好',
    habit: '习惯',
    fact: '事实',
    relationship: '关系',
    promise: '承诺',
  }
  return labels[kind] ?? kind
}

function formatCompactDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function RelationshipNumberInput(props: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label>
      <span>{props.label}</span>
      <input
        aria-label={props.label}
        type="number"
        min="0"
        max="100"
        value={props.value}
        onChange={(event) => props.onChange(clampRelationshipScore(Number(event.target.value)))}
      />
    </label>
  )
}

function TracePanel(props: { result: MemoryLabActionResult }) {
  const result = props.result
  return (
    <>
      <RunSummary result={result} />
      <PassiveAgenticView result={result} />
      <ExecutionLogPanel result={result} />
      <AgenticTracePanel result={result} />
      <OutboxDeliveryPanel result={result} />
      <ActionDecisionPanel result={result} />
      <MemoryAuditPanel result={result} />
      <TimingSummary result={result} />

      <section className="memory-lab-debug-section" aria-label="AI calls">
        <h3>AI 调用</h3>
        {result.trace.aiCalls.length === 0 ? (
          <p className="memory-lab-empty">无 AI 调用。</p>
        ) : (
          <ul>
            {result.trace.aiCalls.map((call) => (
              <li key={call.id}>
                <strong>{`${call.kind} ${call.status}`}</strong>
                <span>{formatDuration(call.durationMs)}</span>
                {call.requestId ? <small>{call.requestId}</small> : null}
                {call.errorCode ? <small>{call.errorCode}</small> : null}
                {call.requestUrl ? <small>{call.requestUrl}</small> : null}
                {call.cause ? <small>{call.cause}</small> : null}
                {call.error ? <small>{call.error}</small> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="memory-lab-debug-section" aria-label="Voice calls">
        <h3>语音调用</h3>
        {result.trace.ttsCalls.length === 0 ? (
          <p className="memory-lab-empty">无 TTS 调用。</p>
        ) : (
          <ul>
            {result.trace.ttsCalls.map((call) => (
              <li key={call.id}>
                <strong>{`${call.kind} ${call.status}`}</strong>
                <span>{formatDuration(call.durationMs)}</span>
                {call.requestId ? <small>{call.requestId}</small> : null}
                {call.provider ? <small>{formatTTSProviderForLab(call.provider)}</small> : null}
                {call.error ? <small>{call.error}</small> : null}
                <dl className="memory-lab-mini-kv">
                  <dt>TTS request text</dt>
                  <dd>{formatTraceTextForResult(result, call.request.text)}</dd>
                  <dt>messageId</dt>
                  <dd>{call.request.messageId}</dd>
                  <dt>voiceStyle</dt>
                  <dd>{call.request.voiceStyle}</dd>
                </dl>
                <details className="memory-lab-prompt">
                  <summary>查看 TTS raw payload</summary>
                  <pre>{JSON.stringify({
                    request: {
                      ...call.request,
                      text: formatTraceTextForResult(result, call.request.text),
                    },
                    response: call.response,
                  }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="memory-lab-debug-section" aria-label="Image calls">
        <h3>图片调用</h3>
        {result.trace.imageCalls.length === 0 ? (
          <p className="memory-lab-empty">无图片调用。</p>
        ) : (
          <ul>
            {result.trace.imageCalls.map((call) => (
              <li key={call.id}>
                <strong>{`${call.kind} ${call.status}`}</strong>
                <span>{formatDuration(call.durationMs)}</span>
                {call.requestId ? <small>{call.requestId}</small> : null}
                {call.provider ? <small>{call.provider}</small> : null}
                <small>{call.request.model}</small>
                <small>{call.request.endpoint}</small>
                {call.response?.imageUrl ? <small>{call.response.imageUrl}</small> : null}
                {call.error ? <small>{call.error}</small> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="memory-lab-debug-section" aria-label="Prompt logs">
        <h3>提示词日志</h3>
        {result.trace.promptLogs.length === 0 ? (
          <p className="memory-lab-empty">无提示词日志。</p>
        ) : (
          <ul>
            {result.trace.promptLogs.map((log) => (
              <li key={log.id}>
                <strong>{`提示词日志 · ${formatPromptLogKindLabel(log.kind)} · ${formatTraceStatusLabel(log.status)}`}</strong>
                <span>{formatDuration(log.durationMs ?? 0)}</span>
                {log.requestId ? <small>{`请求 ${log.requestId}`}</small> : null}
                {log.error ? <small>{log.error}</small> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {result.storageDiff.newDecisionLogs.length > 0 ? (
        <section className="memory-lab-debug-section">
          <h3>主动判断器</h3>
          {result.storageDiff.newDecisionLogs.map((log) => (
            <p key={log.id}>{`decision ${log.reason}`}</p>
          ))}
        </section>
      ) : null}

      <details className="memory-lab-prompt">
        <summary>查看原始 trace JSON</summary>
        <textarea readOnly value={JSON.stringify(result, null, 2)} />
      </details>
    </>
  )
}

function AgenticTracePanel(props: { result: MemoryLabActionResult }) {
  const traces = props.result.storageDiff.newAgenticRunTraces
  return (
    <section className="memory-lab-debug-section" aria-label="Agentic traces">
      <h3>Agentic 时间线</h3>
      {!traces || traces.length === 0 ? (
        <p className="memory-lab-empty">无 agentic trace。</p>
      ) : (
        <ul>
          {traces.map((trace) => (
            <li key={trace.id}>
              <strong>{`${trace.kind} ${trace.status}`}</strong>
              <span>{formatDuration(trace.durationMs)}</span>
              <small>{trace.id}</small>
              {trace.error ? <small className="memory-lab-error">{trace.error}</small> : null}
              <ul>
                {trace.steps.map((step) => (
                  <li key={step.id}>
                    <strong>{`${step.label} ${step.status}`}</strong>
                    <span>{formatDuration(step.durationMs)}</span>
                    <small>{step.stage}</small>
                    {step.reason ? <small>{step.reason}</small> : null}
                    {step.error ? <small className="memory-lab-error">{step.error}</small> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OutboxDeliveryPanel(props: { result: MemoryLabActionResult }) {
  const items = [
    ...(props.result.storageDiff.newProactiveOutboxItems ?? []),
    ...(props.result.storageDiff.changedProactiveOutboxItems ?? []),
  ]
  return (
    <section className="memory-lab-debug-section" aria-label="Proactive outbox">
      <h3>主动 Outbox</h3>
      {items.length === 0 ? (
        <p className="memory-lab-empty">无 outbox 变化。</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={`${item.id}_${item.deliveryStatus}`}>
              <strong>{`${item.deliveryStatus} / ${item.sourceLabel ?? item.sourceId ?? 'unknown source'}`}</strong>
              <span>{item.teaser}</span>
              <small>{`candidate ${item.candidateId}`}</small>
              <small>{`event ${item.eventId}`}</small>
              {item.shownAt ? <small>{`shown ${item.shownAt}`}</small> : null}
              {item.openedAt ? <small>{`opened ${item.openedAt}`}</small> : null}
              {item.deliveredAt ? <small>{`delivered ${item.deliveredAt}`}</small> : null}
              {item.ignoredAt ? <small>{`ignored ${item.ignoredAt}`}</small> : null}
              {item.failedAt ? <small>{`failed ${item.failedAt}`}</small> : null}
              {item.expiresAt ? <small>{`expires ${item.expiresAt}`}</small> : null}
              {item.error ? <small className="memory-lab-error">{item.error}</small> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function PassiveAgenticView(props: { result: MemoryLabActionResult }) {
  if (props.result.action !== 'passive_reply') {
    return null
  }
  const decision = props.result.storageDiff.newActionDecisionLogs.find((item) => item.phase === 'passive_reply')
  const replyLog = props.result.trace.executionLogs.find((log) => log.label === 'Replyer generateReply')
  const ttsLog = props.result.trace.executionLogs.find((log) => log.label === 'Presentation TTS')
  const memoryLog = props.result.trace.executionLogs.find((log) => log.label === 'MemoryExtractor')
  const contextSummary = {
    layerCount: props.result.trace.layerTrace?.contextLayers.length ?? 0,
    localMemoryIds: props.result.trace.layerTrace?.userMemories.map((memory) => memory.id) ?? [],
    biographyIds: props.result.trace.layerTrace?.characterBiography.map((event) => event.id) ?? [],
  }
  const actionName = decision?.action === 'reply_text'
    ? 'reply'
    : decision?.action === 'send_image'
      ? 'send_image'
      : decision?.action === 'wait'
        ? 'wait'
        : 'no_action'
  const stages = [
    {
      id: 'agentic_input_gate',
      label: 'Input Gate',
      status: 'ok',
      detail: '用户输入进入隔离沙盒。',
      durationMs: 0,
    },
    {
      id: 'agentic_decision_center',
      label: 'Decision Center',
      status: decision ? 'ok' : props.result.status,
      detail: decision?.reason ?? props.result.error ?? '没有找到被动回复判断结果。',
      durationMs: 0,
      toolName: decision?.toolName ?? 'unknown',
    },
    {
      id: 'agentic_tool_registry',
      label: 'Tool Registry',
      status: decision ? 'ok' : props.result.status,
      detail: decision ? `选择工具 ${decision.toolName} 执行动作 ${decision.action}。` : props.result.error ?? '没有可执行工具。',
      durationMs: 0,
      toolName: decision?.toolName ?? 'unknown',
    },
    {
      id: 'agentic_context_builder',
      label: 'Context Builder',
      status: actionName === 'reply' ? 'ok' : 'skipped',
      detail: actionName === 'reply'
        ? `构建 ${contextSummary.layerCount} 个上下文层并送入 reply prompt。`
        : '当前决策不需要构建文本回复上下文。',
      durationMs: 0,
      toolName: 'context_builder',
      outputIds: [...contextSummary.localMemoryIds, ...contextSummary.biographyIds],
    },
    {
      id: 'agentic_replyer',
      label: 'Replyer',
      status: replyLog?.status ?? 'skipped',
      detail: replyLog?.detail ?? '本轮没有调用文本回复器。',
      durationMs: replyLog?.durationMs ?? 0,
      toolName: 'reply',
      requestId: replyLog?.requestId,
      outputIds: replyLog?.outputIds,
    },
    {
      id: 'agentic_tts',
      label: 'Presentation TTS',
      status: ttsLog?.status ?? 'skipped',
      detail: ttsLog?.detail ?? '本轮没有进入表现层语音。',
      durationMs: ttsLog?.durationMs ?? 0,
      toolName: 'presentation_tts',
      requestId: ttsLog?.requestId,
      outputIds: ttsLog?.outputIds,
    },
    {
      id: 'agentic_memory',
      label: 'MemoryExtractor',
      status: memoryLog?.status ?? 'skipped',
      detail: memoryLog?.detail ?? '本轮没有触发用户记忆提取。',
      durationMs: memoryLog?.durationMs ?? 0,
      toolName: 'memory_extraction',
      requestId: memoryLog?.requestId,
      outputIds: memoryLog?.outputIds,
    },
  ]

  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Passive agentic trace">
      <h3>被动 Agentic Runtime</h3>
      <p>{`passive_reply / ${actionName} / ${decision?.toolName ?? 'unknown'}`}</p>
      <small>{decision?.reason ?? props.result.error ?? '没有找到被动回复判断结果。'}</small>
      <ol className="memory-lab-execution-log">
        {stages.map((stage) => (
          <li
            key={stage.id}
            className={`memory-lab-execution-log__item memory-lab-execution-log__item--${stage.status}`}
          >
            <div className="memory-lab-execution-log__head">
              <span>agentic</span>
              <strong>{stage.label}</strong>
              <em>{stage.status}</em>
            </div>
            <p>{stage.detail}</p>
            <div className="memory-lab-execution-log__meta">
              <span>{formatDuration(stage.durationMs)}</span>
              {stage.toolName ? <span>{stage.toolName}</span> : null}
              {stage.requestId ? <span>{`request ${stage.requestId}`}</span> : null}
            </div>
            {stage.outputIds && stage.outputIds.length > 0 ? <small>{`outputs ${stage.outputIds.join(' / ')}`}</small> : null}
          </li>
        ))}
      </ol>
      <div className="memory-lab-trigger-summary">
        <div>
          <strong>送入 prompt 的用户记忆</strong>
          <span>{contextSummary.localMemoryIds.join(' / ') || '无'}</span>
        </div>
        <div>
          <strong>送入 prompt 的传记</strong>
          <span>{contextSummary.biographyIds.join(' / ') || '无'}</span>
        </div>
        <div>
          <strong>上下文层数</strong>
          <span>{contextSummary.layerCount}</span>
        </div>
      </div>
    </section>
  )
}

function ExecutionLogPanel(props: { result: MemoryLabActionResult }) {
  const logs = props.result.trace.executionLogs
  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Planner tool execution log">
      <h3>规划与工具链路日志</h3>
      {logs.length === 0 ? (
        <p className="memory-lab-empty">本轮没有链路日志。</p>
      ) : (
        <ol className="memory-lab-execution-log">
          {logs.map((log) => (
            <li key={log.id} className={`memory-lab-execution-log__item memory-lab-execution-log__item--${log.status}`}>
              <div className="memory-lab-execution-log__head">
                <span>{formatExecutionStage(log.stage)}</span>
                <strong>{log.label}</strong>
                <em>{log.status}</em>
              </div>
              <p>{log.detail}</p>
              <div className="memory-lab-execution-log__meta">
                <span>{formatDuration(log.durationMs)}</span>
                {log.toolName ? <span>{log.toolName}</span> : null}
                {log.requestId ? <span>{`request ${log.requestId}`}</span> : null}
              </div>
              {log.reason ? <small>{log.reason}</small> : null}
              {log.inputIds && log.inputIds.length > 0 ? <small>{`inputs ${log.inputIds.join(' / ')}`}</small> : null}
              {log.outputIds && log.outputIds.length > 0 ? <small>{`outputs ${log.outputIds.join(' / ')}`}</small> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function ActionDecisionPanel(props: { result: MemoryLabActionResult }) {
  const decisions = props.result.storageDiff.newActionDecisionLogs
  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Action decision center">
      <h3>行动决策中枢</h3>
      {decisions.length === 0 ? (
        <p className="memory-lab-empty">本轮没有新增 action decision。</p>
      ) : (
        <ul className="memory-lab-context-layer-list">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <div>
                <strong>{`${decision.action} / ${decision.toolName}`}</strong>
                <span>{decision.phase}</span>
                <small>{decision.reason}</small>
              </div>
              {decision.targetIds.length > 0 ? <small>{`targets ${decision.targetIds.join(' / ')}`}</small> : null}
              {decision.factors.length > 0 ? (
                <ul>
                  {decision.factors.map((factor) => (
                    <li key={`${decision.id}-${factor.factorId}`}>
                      <strong>{`${factor.factorId} ${factor.outcome}`}</strong>
                      {factor.value !== undefined ? <span>{String(factor.value)}</span> : null}
                      <small>{factor.reason}</small>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function formatExecutionStage(stage: MemoryLabActionResult['trace']['executionLogs'][number]['stage']): string {
  const labels: Record<typeof stage, string> = {
    message: 'Message',
    timing_gate: 'Timing',
    scheduler: 'Scheduler',
    external: 'External',
    source: 'Source',
    outbox: 'Outbox',
    agentic: 'Agentic',
    planner: 'Planner',
    tool: 'Tool',
    replyer: 'Replyer',
    memory: 'Memory',
    presentation: 'Presentation',
    storage: 'Storage',
  }
  return labels[stage]
}

function RunSummary(props: { result: MemoryLabActionResult }) {
  const result = props.result
  const slowest = getDetailedTimingRows(result).sort((left, right) => right.durationMs - left.durationMs)[0]
  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Run summary">
      <h3>本轮结论</h3>
      <div className="memory-lab-timing-grid">
        <div>
          <span>动作</span>
          <strong>{getActionLabel(result.action)}</strong>
        </div>
        <div>
          <span>状态</span>
          <strong>{result.status}</strong>
        </div>
        <div>
          <span>最慢步骤</span>
          <strong>{slowest ? formatDuration(slowest.durationMs) : '0 ms'}</strong>
          {slowest ? <small>{slowest.label}</small> : null}
        </div>
      </div>
      {result.error ? <p className="memory-lab-error">{result.error}</p> : null}
    </section>
  )
}

function MemoryAuditPanel(props: { result: MemoryLabActionResult }) {
  const result = props.result
  const trace = result.trace.layerTrace
  const grounding = getReplyGrounding(result)
  const replyPromptLog = [...result.trace.promptLogs].reverse().find((log) => log.kind === 'reply')
  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Memory audit">
      <h3>记忆审计</h3>
      {trace ? (
        <>
          <div className="memory-lab-audit-block">
            <h4>本地选中并送入 AI 的记忆</h4>
            <p className="memory-lab-debug-note">来源：调用 DeepSeek 前，本地 ContextBuilder 选中并写入本轮 prompt。不是 DeepSeek 返回后的判断。</p>
          </div>
          <div className="memory-lab-hit-grid">
            <MemoryHitStat label="角色传记" value={trace.characterBiography.length} />
            <MemoryHitStat label="角色补充经历" value={trace.characterLore.length} />
            <MemoryHitStat label="用户记忆" value={trace.userMemories.length} />
            <MemoryHitStat label="日程事件" value={trace.dayEvents.length} />
            <MemoryHitStat label="最近对话" value={trace.recentMessages.length} />
          </div>
          <ContextLayerList layers={trace.contextLayers} />
          <LayerList title="用户记忆" items={trace.userMemories} compact />
          <LayerList title="角色传记" items={trace.characterBiography} compact />
          <LayerList title="角色补充经历" items={trace.characterLore} compact />
          <LayerList title="日程事件" items={trace.dayEvents} compact />
          {grounding ? (
            <div className="memory-lab-grounding">
              <h4>模型自报依据</h4>
              <p className="memory-lab-debug-note">来源：DeepSeek 返回 JSON 的 grounding 字段。它说明模型自称依据了哪些上下文，不等于可审计事实。</p>
              <p>{grounding.reason || '模型没有提供依据说明。'}</p>
              <small>{`confidence ${grounding.confidence}`}</small>
              {grounding.usedContextIds.length > 0 ? (
                <>
                  <h4>模型自报使用的记忆/上下文</h4>
                  <ul>
                    {describeGroundingIds(grounding.usedContextIds, trace).map((item) => (
                      <li key={item.id}>
                        <strong>{`${item.kind}：${item.id}`}</strong>
                        {item.summary ? <span>{item.summary}</span> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : (
            <p className="memory-lab-empty">
              {replyPromptLog?.status === 'error'
                ? '模型没有成功返回 reply JSON，所以没有 grounding；请看下方 AI 调用错误。'
                : '模型没有返回 grounding 字段。'}
            </p>
          )}
          <div className="memory-lab-relationship-strip">
            <span>关系层</span>
            <strong>{trace.relationship.stage}</strong>
            <small>{`affection ${trace.relationship.affection}, trust ${trace.relationship.trust}, familiarity ${trace.relationship.familiarity}`}</small>
          </div>
          <NewMemoryList memories={result.storageDiff.newMemories} />
        </>
      ) : (
        <p className="memory-lab-empty">本轮没有回复提示词层快照；查看下方 AI 调用和提示词日志。</p>
      )}
    </section>
  )
}

function TimingSummary(props: { result: MemoryLabActionResult }) {
  const result = props.result
  return (
    <section className="memory-lab-debug-section memory-lab-priority-section" aria-label="Timing summary">
      <h3>耗时细分</h3>
      <div className="memory-lab-timing-grid">
        <div>
          <span>总耗时</span>
          <strong>{formatDuration(getTotalDurationMs(result))}</strong>
        </div>
        <div>
          <span>Provider 请求</span>
          <strong>{formatDuration(getTotalProviderDurationMs(result))}</strong>
          <small>包含在总耗时里</small>
        </div>
        <div>
          <span>本地开销估算</span>
          <strong>{formatDuration(getEstimatedLocalOverheadMs(result))}</strong>
          <small>总耗时 - provider 请求</small>
        </div>
      </div>
      <p className="memory-lab-debug-note">下面是嵌套耗时，不是相加项：prompt wrapper 包含 provider request，LocalBrain 步骤又包含 prompt wrapper。</p>
      <ol className="memory-lab-step-timeline">
        {getDetailedTimingRows(result).map((row) => (
          <li className={row.status} key={row.id}>
            <div>
              <strong>{row.label}</strong>
              <span>{formatDuration(row.durationMs)}</span>
            </div>
            <p>{row.detail}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function MemoryHitStat(props: { label: string; value: number }) {
  return (
    <div>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  )
}

function LayerList(props: { title: string; items: Array<{ id: string; title?: string; summary?: string }>; compact?: boolean }) {
  return (
    <div className={props.compact ? 'memory-lab-layer-list compact' : 'memory-lab-layer-list'}>
      <h4>{props.title}</h4>
      {props.items.length === 0 ? (
        <p className="memory-lab-empty">无</p>
      ) : (
        <ul>
          {props.items.map((item) => (
            <li key={item.id}>
              <strong>{item.id}</strong>
              {item.title ? <span>{item.title}</span> : null}
              {item.summary ? <small>{item.summary}</small> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ContextLayerList(props: { layers: NonNullable<MemoryLabActionResult['trace']['layerTrace']>['contextLayers'] }) {
  return (
    <div className="memory-lab-context-layer-list">
      <h4>上下文来源层</h4>
      {props.layers.length === 0 ? (
        <p className="memory-lab-empty">无</p>
      ) : (
        <ul>
          {props.layers.map((layer) => (
            <li key={layer.sourceId}>
              <div>
                <strong>{layer.sourceId}</strong>
                <span>{layer.label}</span>
                <small>{formatContextLayerMeta(layer)}</small>
              </div>
              <p>{layer.reason}</p>
              {layer.planner?.allowed === false && layer.planner.reason ? (
                <p className="memory-lab-debug-note">{`规划器屏蔽原因：${layer.planner.reason}`}</p>
              ) : null}
              {layer.items.length > 0 ? (
                <small>{layer.items.map((item) => item.title ?? item.id).join(' / ')}</small>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function formatContextLayerMeta(layer: NonNullable<MemoryLabActionResult['trace']['layerTrace']>['contextLayers'][number]): string {
  const state = layer.includedInPrompt
    ? '送入 AI'
    : layer.items.length > 0 && layer.planner?.allowed === false
      ? 'planner 屏蔽'
      : '无可用项'
  return `origin ${layer.dataOrigin ?? 'unknown'} · priority ${layer.priority} · budget ${layer.tokenBudget} · ${state}`
}

function NewMemoryList(props: { memories: MemoryLabActionResult['storageDiff']['newMemories'] }) {
  return (
    <div className="memory-lab-new-memory-list">
      <h4>本轮新增用户记忆</h4>
      {props.memories.length === 0 ? (
        <p className="memory-lab-empty">无</p>
      ) : (
        <ul>
          {props.memories.map((memory) => (
            <li key={memory.id}>
              <strong>{memory.summary}</strong>
              <span>{`${memory.kind} · confidence ${memory.confidence}`}</span>
              <small>{memory.id}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function findScenario(id: MemoryLabScenarioId) {
  const scenario = memoryLabScenarioPresets.find((candidate) => candidate.id === id)
  if (!scenario) {
    throw new Error(`Memory Lab scenario not found: ${id}`)
  }
  return scenario
}

function getActionLabel(action: MemoryLabActionResult['action']): string {
  if (action === 'passive_reply') {
    return '被动回复'
  }
  if (action === 'day_planning') {
    return '角色日程规划'
  }
  if (action === 'info_collect') {
    return '信息收集'
  }
  if (action === 'proactive_tick') {
    return '主动 Tick'
  }
  if (action === 'open_proactive') {
    return '主动开场'
  }
  if (action === 'dismiss_proactive') {
    return '忽略主动候选'
  }
  if (action === 'touch_deck') {
    return '触摸反应预制'
  }
  if (action === 'touch_input') {
    return '触摸输入'
  }
  return '主动会话回复'
}

function formatPendingActionLabel(action: string): string {
  if (action === 'planning') {
    return '生成日程 / day_planning'
  }
  if (action === 'info_collect') {
    return '信息收集 / external_signals'
  }
  if (action === 'tick') {
    return '主动轮询 / proactive_tick'
  }
  if (action === 'open') {
    return '打开候选'
  }
  if (action === 'dismiss') {
    return '忽略候选'
  }
  if (action === 'passive') {
    return '被动回复'
  }
  if (action === 'continue') {
    return '主动会话继续'
  }
  if (action === 'touch_deck') {
    return '触摸反应预制'
  }
  if (action.startsWith('touch_')) {
    return '触摸输入'
  }
  return action
}

function formatPendingActionHint(action: string): string {
  if (action === 'planning') {
    return '正在请求 DeepSeek 生成她的一天；只读取已存环境/信息圈，不会现场抓新闻或天气。'
  }
  if (action === 'info_collect') {
    return '正在采集天气、新闻和信息圈信号；这些结果会持久化，供日程规划和主动消息后续读取。'
  }
  if (action === 'tick') {
    return '正在读取已存日程/环境/信息圈，跑主动候选收集、评分和判断；不会现场抓新闻或天气。'
  }
  return '当前链路仍在执行；完成或失败后会写入正式 run log。'
}

function formatLiveDuration(durationMs: number): string {
  if (durationMs >= 1000) {
    return `${(durationMs / 1000).toFixed(1)} s`
  }
  return `${Math.max(0, Math.round(durationMs))} ms`
}

function formatDuration(durationMs: number): string {
  return `${Math.max(0, Math.round(durationMs))} ms`
}

function formatScorePercent(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '-'
  }
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

function formatDayEventStatusLabel(status: HerDayEvent['status']): string {
  const labels: Record<HerDayEvent['status'], string> = {
    planned: '待发生',
    active: '进行中',
    done: '已结束',
    dismissed: '已忽略',
  }
  return labels[status] ?? status
}

function formatDayEventActivityLabel(activity?: HerDayEvent['activityType']): string {
  if (!activity) {
    return '未分类'
  }
  const labels: Record<NonNullable<HerDayEvent['activityType']>, string> = {
    sleep: '睡觉',
    wake: '起床',
    meal: '吃饭',
    study: '学习',
    work: '工作',
    household: '家务',
    walk: '散步',
    rest: '休息',
    hobby: '兴趣活动',
    social: '社交',
    chat: '聊天',
    quiet: '安静独处',
    other: '其他',
  }
  return labels[activity] ?? activity
}

function formatAvailabilityLabel(availability?: HerDayEvent['availability']): string {
  if (!availability) {
    return '未指定'
  }
  const labels: Record<NonNullable<HerDayEvent['availability']>, string> = {
    available: '可被打扰',
    busy: '忙碌',
    quiet: '安静/低打扰',
  }
  return labels[availability] ?? availability
}

function formatTouchTargetLabel(target: string): string {
  const labels: Record<string, string> = {
    body: '身体热点',
    object: '物件热点',
    scene: '场景热点',
  }
  return labels[target] ?? target
}

function formatTouchSceneLabel(scene: string): string {
  const labels: Record<string, string> = {
    room: '房间',
    desk: '桌前',
    cafe: '咖啡店',
    street: '街边',
  }
  return labels[scene] ?? scene
}

function formatTouchGestureLabel(gesture: TouchGesture): string {
  const labels: Record<TouchGesture, string> = {
    tap: '轻点',
    hold: '长按',
    stroke: '轻抚',
  }
  return labels[gesture] ?? gesture
}

function formatTouchOutcomeLabel(outcome: string): string {
  const labels: Record<string, string> = {
    accept: '接受互动',
    dodge: '躲开',
    boundary: '边界提醒',
    ignore: '没有回应',
  }
  return labels[outcome] ?? outcome
}

function formatHapticPatternLabel(pattern: string): string {
  const labels: Record<string, string> = {
    none: '无',
    light_tick: '轻触一下',
    double_light: '轻触两下',
    soft_pulse: '柔和脉冲',
  }
  return labels[pattern] ?? pattern
}

function formatTouchDeckWindow(start: string, end: string): string {
  const startTime = new Date(start).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const endTime = new Date(end).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  return `${startTime} - ${endTime}`
}

function formatProactiveDecisionLabel(decision: string): string {
  const labels: Record<string, string> = {
    ready: '可发送',
    blocked: '已屏蔽',
  }
  return labels[decision] ?? decision
}

function formatDecisionFactorLabel(factorId: string): string {
  const labels: Record<string, string> = {
    quiet_hours: '深夜勿扰',
    user_sleep_hours: '用户睡眠',
    user_schedule_busy: '用户日程忙碌',
    relationship_stage: '关系门槛',
    relationship_stage_blocked: '关系门槛',
    cooldown: '冷却时间',
    recently_dismissed_event: '最近忽略',
    recently_completed_event: '同类已完成',
    story_discussed: '剧情已聊过',
    story_repeated: '剧情重复',
    interruption_risk: '打扰风险',
    information_match: '信息匹配',
    heroine_availability: '她的状态',
  }
  return labels[factorId] ?? factorId
}

function formatCharacterLoreStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    candidate: '待审核',
    accepted: '已接受',
    rejected: '已拒绝',
    conflicted: '有冲突',
  }
  return labels[status] ?? status
}

function clampRelationshipScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  return Math.min(100, Math.max(0, Math.round(value)))
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  return Math.min(1, Math.max(0, Number(value.toFixed(2))))
}

function sortMemoriesForEditor(memories: Memory[]): Memory[] {
  return [...memories].sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
}

function sortUserProfilesForEditor(profiles: UserProfile[]): UserProfile[] {
  return [...profiles].sort((left, right) => Date.parse(left.updatedAt) - Date.parse(right.updatedAt))
}

function sortUserScheduleForEditor(items: UserScheduleItem[]): UserScheduleItem[] {
  return [...items].sort((left, right) => Date.parse(left.timeWindow.start) - Date.parse(right.timeWindow.start))
}

function sortStoryArcsForEditor(storyArcs: StoryArcState[]): StoryArcState[] {
  return [...storyArcs].sort((left, right) => left.id.localeCompare(right.id))
}

function sortEnvironmentSignalsForEditor(signals: EnvironmentSignal[]): EnvironmentSignal[] {
  return [...signals].sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt))
}

function sortDayEventsForEditor(events: HerDayEvent[]): HerDayEvent[] {
  return [...events].sort((left, right) => Date.parse(left.timeWindow.start) - Date.parse(right.timeWindow.start))
}

function formatDayEventWindow(event: HerDayEvent): string {
  return `${formatUtcClock(event.timeWindow.start)}-${formatUtcClock(event.timeWindow.end)} · ${event.timeWindow.start} - ${event.timeWindow.end}`
}

function formatUtcClock(timestamp: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return '--:--'
  }
  return `${date.getUTCHours().toString().padStart(2, '0')}:${date.getUTCMinutes().toString().padStart(2, '0')}`
}

function sortCharacterLoreForEditor(candidates: CharacterLoreCandidate[]): CharacterLoreCandidate[] {
  return [...candidates].sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
}

function getTotalDurationMs(result: MemoryLabActionResult): number {
  return result.trace.steps.reduce((total, step) => total + step.durationMs, 0)
}

function getTotalProviderDurationMs(result: MemoryLabActionResult): number {
  return [
    ...result.trace.aiCalls,
    ...result.trace.ttsCalls,
    ...result.trace.imageCalls,
  ].reduce((total, call) => total + call.durationMs, 0)
}

function getEstimatedLocalOverheadMs(result: MemoryLabActionResult): number {
  return Math.max(0, getTotalDurationMs(result) - getTotalProviderDurationMs(result))
}

function formatMemoryLabVoiceDetail(presentation: MemoryLabStorageDiff['newPresentations'][number]): string {
  const base = `TTS ${presentation.voice.status}: ${formatTTSProviderForLab(presentation.voice.provider)}`
  return presentation.voice.error ? `${base} - ${presentation.voice.error}` : base
}

function formatTTSProviderForLab(provider: string): string {
  if (provider === 'null') {
    return '未配置真实 TTS'
  }
  return provider
}

type TimingRow = {
  id: string
  label: string
  status: 'pending' | 'ok' | 'error'
  detail: string
  durationMs: number
}

function getDetailedTimingRows(result: MemoryLabActionResult): TimingRow[] {
  const rows: TimingRow[] = result.trace.steps.map((step) => ({
    id: `step_${step.id}`,
    label: step.label,
    status: step.status,
    detail: step.detail,
    durationMs: step.durationMs,
  }))

  result.trace.promptLogs.forEach((log) => {
    rows.push({
      id: `prompt_${log.id}`,
      label: `${log.kind} prompt wrapper`,
      status: log.status,
      detail: log.error ?? `inclusive: contains ${log.kind} provider request plus local schema/log handling`,
      durationMs: log.durationMs ?? 0,
    })
  })

  result.trace.aiCalls.forEach((call) => {
    rows.push({
      id: `ai_${call.id}`,
      label: `${call.kind} provider request`,
      status: call.status,
      detail: call.error ?? call.requestId ?? 'provider request duration',
      durationMs: call.durationMs,
    })
  })

  result.trace.ttsCalls.forEach((call) => {
    rows.push({
      id: `tts_${call.id}`,
      label: 'tts provider request',
      status: call.status === 'ok' ? 'ok' : 'error',
      detail: call.error ?? call.requestId ?? formatTTSProviderForLab(call.provider ?? ''),
      durationMs: call.durationMs,
    })
  })

  result.trace.imageCalls.forEach((call) => {
    rows.push({
      id: `image_${call.id}`,
      label: 'image provider request',
      status: call.status === 'ok' ? 'ok' : 'error',
      detail: call.error ?? call.requestId ?? call.request.model,
      durationMs: call.durationMs,
    })
  })

  return rows
}

function describeGroundingIds(ids: string[], trace: NonNullable<MemoryLabActionResult['trace']['layerTrace']>): Array<{ id: string; kind: string; summary?: string }> {
  return ids.map((id) => {
    const userMemory = trace.userMemories.find((item) => item.id === id)
    if (userMemory) {
      return { id, kind: '用户记忆', summary: userMemory.summary }
    }
    const biography = trace.characterBiography.find((item) => item.id === id)
    if (biography) {
      return { id, kind: '角色传记', summary: biography.summary ?? biography.title }
    }
    const characterLore = trace.characterLore.find((item) => item.id === id)
    if (characterLore) {
      return { id, kind: '角色补充经历', summary: characterLore.summary }
    }
    const dayEvent = trace.dayEvents.find((item) => item.id === id)
    if (dayEvent) {
      return { id, kind: '日程事件', summary: dayEvent.summary ?? dayEvent.title }
    }
    const recentMessage = trace.recentMessages.find((item) => item.id === id)
    if (recentMessage) {
      return { id, kind: '最近对话', summary: recentMessage.text }
    }
    return { id, kind: '未匹配' }
  })
}

type ReplyGrounding = {
  usedContextIds: string[]
  reason: string
  confidence: number
}

function getReplyGrounding(result: MemoryLabActionResult): ReplyGrounding | undefined {
  const replyLog = [...result.trace.promptLogs].reverse().find((log) => log.kind === 'reply' && log.status === 'ok')
  if (!replyLog || !replyLog.response || typeof replyLog.response !== 'object') {
    return undefined
  }

  const grounding = (replyLog.response as { grounding?: unknown }).grounding
  if (!grounding || typeof grounding !== 'object') {
    return undefined
  }

  const usedContextIds = (grounding as { usedContextIds?: unknown }).usedContextIds
  const reason = (grounding as { reason?: unknown }).reason
  const confidence = (grounding as { confidence?: unknown }).confidence
  return {
    usedContextIds: Array.isArray(usedContextIds)
      ? usedContextIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [],
    reason: typeof reason === 'string' ? reason : '',
    confidence: typeof confidence === 'number' && Number.isFinite(confidence) ? confidence : 0,
  }
}
