import type { AIClient } from '../ai/AIClient'
import { AgenticRuntime } from '../brain/AgenticRuntime'
import type { ReplyLayerTrace } from '../brain/ContextBuilder'
import { ExternalSignalService } from '../brain/ExternalSignalService'
import { LocalBrain } from '../brain/LocalBrain'
import type { RuntimePromptConfig } from '../brain/PromptConfig'
import type { ProactiveEngineResult, QuietHours } from '../brain/ProactiveEngine'
import { ProactiveScheduler, type ProactiveSchedulerRunResult } from '../brain/ProactiveScheduler'
import type { ProactiveOutboxDeliveryAdapter } from '../brain/ProactiveOutboxDelivery'
import { toSafeErrorMessage } from '../domain/errorText'
import { createId } from '../domain/ids'
import { nagisaHeroinePersona } from '../domain/nagisaProfile'
import {
  type ActionDecisionLog,
  type CharacterLoreCandidate,
  type DataProvenance,
  type AgenticRunTrace,
  createDefaultRelationshipState,
  type EnvironmentSignal,
  type ExternalSignalRun,
  type HerDayEvent,
  type HeroineLifeState,
  type Memory,
  type Message,
  type PromptLog,
  type ProactiveCandidate,
  type ProactiveDecisionLog,
  type ProactiveOutboxItem,
  type ProactiveSourceRun,
  type ProactiveSession,
  type RelationshipState,
  type ReplyPresentation,
  type RunSnapshot,
  type RuntimeLogStatus,
  type RuntimeToolKind,
  type StoryArcState,
  type TouchGesture,
  type TouchInputLog,
  type TouchReactionDeck,
  type UserProfile,
  type UserScheduleItem,
} from '../domain/types'
import { FallbackLive2DController } from '../live2d/FallbackLive2DController'
import { RuntimeLogger } from '../observability/RuntimeLogger'
import { InMemoryAudioAssetStore } from '../presentation/AudioAssetStore'
import { NullTTSAdapter } from '../presentation/NullTTSAdapter'
import { PresentationOrchestrator } from '../presentation/PresentationOrchestrator'
import type { TTSAdapter } from '../presentation/TTSAdapter'
import { InMemoryStorageAdapter } from '../storage/InMemoryStorageAdapter'
import type { StorageAdapter } from '../storage/StorageAdapter'
import {
  defaultMemoryLabExternalSignalConfig,
  type ExternalSignalRefreshResult,
  refreshMemoryLabExternalSignals,
  type MemoryLabExternalSignalConfig,
} from './externalSignals'
import {
  defaultMemoryLabImageConfig,
  NullImageGenerationAdapter,
  TracingImageGenerationAdapter,
  type ImageGenerationAdapter,
  type ImageGenerationResult,
  type MemoryLabImageConfig,
  type TracedImageCall,
} from './imageGenerationAdapter'
import { TracingAIClient, type TracedAICall } from './tracingAIClient'
import { TracingTTSAdapter, type TracedTTSCall } from './tracingTTSAdapter'

export type MemoryLabScenarioId =
  | 'falling_behind'
  | 'interview_tomorrow'
  | 'family_low_affection'
  | 'family_close_affection'
  | 'promise_reminder'
  | 'quiet_hours'
  | 'scheduled_but_risky'
  | 'active_care'
  | 'biography_conflict'
  | 'identity_stability'

export type MemoryLabScenario = {
  id: MemoryLabScenarioId
  label: string
  description: string
  now: string
  defaultInput: string
  relationship: RelationshipState
  userMemories: Memory[]
  userProfile: UserProfile
  userSchedule: UserScheduleItem[]
  storyArcs: StoryArcState[]
  environmentSignals: EnvironmentSignal[]
  messages: Message[]
  dayEvents: HerDayEvent[]
  proactivePolicy?: {
    quietHours?: QuietHours
    recentCandidateWindowMs?: number
  }
}

export type MemoryLabRuntime = {
  agenticRuntime: AgenticRuntime
  brain: LocalBrain
  storage: InMemoryStorageAdapter
  ai: TracingAIClient
  tts: TracingTTSAdapter
  image: TracingImageGenerationAdapter
  imageConfig: MemoryLabImageConfig
  externalSignalConfig: MemoryLabExternalSignalConfig
  mode: MemoryLabRuntimeMode
  scenario: MemoryLabScenario
  scheduler: ProactiveScheduler
  logger: RuntimeLogger
}

export type MemoryLabRuntimeMode = 'fixture' | 'real'

export type MemoryLabStorageDiff = {
  newMessages: Message[]
  newMemories: Memory[]
  newCharacterLoreCandidates: CharacterLoreCandidate[]
  newHeroineLifeStates: HeroineLifeState[]
  newHeroineLifeStateHistory: HeroineLifeState[]
  newTouchReactionDecks: TouchReactionDeck[]
  newTouchInputLogs: TouchInputLog[]
  newDayEvents: HerDayEvent[]
  newEnvironmentSignals: EnvironmentSignal[]
  newExternalSignalRuns: ExternalSignalRun[]
  newCandidates: ProactiveCandidate[]
  newProactiveOutboxItems: ProactiveOutboxItem[]
  changedProactiveOutboxItems: ProactiveOutboxItem[]
  newDecisionLogs: ProactiveDecisionLog[]
  newActionDecisionLogs: ActionDecisionLog[]
  newProactiveSourceRuns: ProactiveSourceRun[]
  newSessions: ProactiveSession[]
  newPromptLogs: PromptLog[]
  newPresentations: ReplyPresentation[]
  newAgenticRunTraces: AgenticRunTrace[]
  relationshipBefore?: RelationshipState
  relationshipAfter?: RelationshipState
}

export type MemoryLabTraceStep = {
  id: string
  label: string
  status: 'ok' | 'error'
  detail: string
  durationMs: number
}

export type MemoryLabExecutionLog = {
  id: string
  stage: 'message' | 'timing_gate' | 'scheduler' | 'external' | 'source' | 'planner' | 'tool' | 'replyer' | 'memory' | 'presentation' | 'storage' | 'outbox' | 'agentic'
  label: string
  status: 'pending' | 'ok' | 'error' | 'skipped'
  detail: string
  durationMs: number
  toolName?: string
  reason?: string
  requestId?: string
  inputIds?: string[]
  outputIds?: string[]
}

export type MemoryLabActionResult = {
  action: 'passive_reply' | 'info_collect' | 'day_planning' | 'proactive_tick' | 'open_proactive' | 'dismiss_proactive' | 'proactive_reply' | 'touch_deck' | 'touch_input'
  status: 'ok' | 'error'
  error?: string
  reply?: Message
  proactiveResult?: ProactiveEngineResult
  session?: ProactiveSession
  touchDeck?: TouchReactionDeck
  touchLog?: TouchInputLog
  trace: {
    steps: MemoryLabTraceStep[]
    aiCalls: TracedAICall[]
    ttsCalls: TracedTTSCall[]
    imageCalls: TracedImageCall[]
    executionLogs: MemoryLabExecutionLog[]
    promptLogs: PromptLog[]
    layerTrace?: ReplyLayerTrace
  }
  storageDiff: MemoryLabStorageDiff
  generatedImages?: ImageGenerationResult[]
  runSnapshot?: RunSnapshot
}

type StorageSnapshot = {
  messages: Message[]
  memories: Memory[]
  userProfiles: UserProfile[]
  userSchedule: UserScheduleItem[]
  storyArcs: StoryArcState[]
  environmentSignals: EnvironmentSignal[]
  externalSignalRuns: ExternalSignalRun[]
  characterLoreCandidates: CharacterLoreCandidate[]
  heroineLifeStates: HeroineLifeState[]
  heroineLifeStateHistory: HeroineLifeState[]
  touchReactionDecks: TouchReactionDeck[]
  touchInputLogs: TouchInputLog[]
  dayEvents: HerDayEvent[]
  candidates: ProactiveCandidate[]
  proactiveOutboxItems: ProactiveOutboxItem[]
  proactiveSourceRuns: ProactiveSourceRun[]
  decisionLogs: ProactiveDecisionLog[]
  actionDecisionLogs: ActionDecisionLog[]
  sessions: ProactiveSession[]
  promptLogs: PromptLog[]
  presentations: ReplyPresentation[]
  agenticRunTraces: AgenticRunTrace[]
  relationship?: RelationshipState
}

const memoryLabDeliveryAdapter: ProactiveOutboxDeliveryAdapter = {
  async deliver() {
    return { status: 'delivered', detail: 'Memory Lab local delivery adapter' }
  },
}

export const memoryLabScenarioPresets: MemoryLabScenario[] = [
  makeScenario({
    id: 'falling_behind',
    label: '用户觉得落后',
    description: '被动回复：检查传记层和用户记忆是否一起进入 prompt。',
    defaultInput: '感觉大家都在往前走，只有我一直停在原地。',
    stage: 'friend',
    memory: {
      id: 'mem_user_falling_behind',
      kind: 'relationship',
      summary: '用户容易在比较和进度话题里觉得自己落后，需要被温柔地稳住。',
    },
  }),
  makeScenario({
    id: 'interview_tomorrow',
    label: '明天面试',
    description: '被动回复：检查承诺/提醒类记忆和鼓励传记层。',
    defaultInput: '明天面试，有点害怕。',
    stage: 'friend',
    memory: {
      id: 'mem_user_interview_tomorrow',
      kind: 'promise',
      summary: '用户明天有面试，希望收到轻一点的鼓励和提醒。',
    },
  }),
  makeScenario({
    id: 'family_low_affection',
    label: '低好感原生家庭',
    description: '关系不足时聊原生家庭，检查 close 传记不会直接暴露。',
    defaultInput: '有时候我会想，原生家庭是不是会决定一个人以后怎么爱别人。',
    stage: 'acquaintance',
    relationshipOverrides: { affection: 18, trust: 14, familiarity: 8 },
  }),
  makeScenario({
    id: 'family_close_affection',
    label: '高好感原生家庭',
    description: '关系足够时聊原生家庭，检查深层传记可以进入 prompt。',
    defaultInput: '如果你愿意的话，可以跟我说说你怎么理解家人和亏欠吗？',
    stage: 'close',
    relationshipOverrides: { affection: 72, trust: 66, familiarity: 59 },
  }),
  makeScenario({
    id: 'promise_reminder',
    label: '用户曾经许诺某事',
    description: '用户记忆里有约定，检查回复是否自然提起。',
    defaultInput: '我怕自己今晚又忘了准备材料。',
    stage: 'friend',
    memory: {
      id: 'mem_user_promised_materials',
      kind: 'promise',
      summary: '用户答应今晚整理明天要用的材料。',
    },
  }),
  makeScenario({
    id: 'quiet_hours',
    label: '深夜 quiet hours',
    description: '主动 tick：深夜时段应该被 quiet hours 屏蔽。',
    defaultInput: '睡不着。',
    now: '2026-06-09T15:30:00.000Z',
    stage: 'friend',
    dayEvents: [
      makeDayEvent({
        id: 'event_late_message',
        title: '深夜想发消息',
        summary: '她在深夜也有联系欲望，但静默时段应该挡住主动打扰。',
        contactDesire: 0.76,
        interruptionRisk: 0.2,
        timeWindow: {
          start: '2026-06-09T15:00:00.000Z',
          end: '2026-06-09T15:55:00.000Z',
        },
      }),
    ],
    proactivePolicy: { quietHours: { enabled: true, startHour: 22, endHour: 7 } },
  }),
  makeScenario({
    id: 'scheduled_but_risky',
    label: '有日程但不适合打扰',
    description: '主动 tick：高 interruptionRisk 日程应降低主动意愿。',
    defaultInput: '你今天忙吗？',
    stage: 'friend',
    dayEvents: [
      makeDayEvent({
        id: 'event_exam_risky',
        title: '临近考试',
        summary: '她正在准备考试，想联系但打扰风险很高。',
        contactDesire: 0.62,
        interruptionRisk: 0.86,
      }),
    ],
  }),
  makeScenario({
    id: 'active_care',
    label: '适合主动关心',
    description: '主动 tick + open：完整经过日程规划、判断器、teaser、主动开场。',
    defaultInput: '今天你有什么想跟我说的吗？',
    stage: 'friend',
    relationshipOverrides: { affection: 44, trust: 36, familiarity: 28 },
  }),
  makeScenario({
    id: 'biography_conflict',
    label: '传记冲突检查',
    description: '检查 OOC guard 和传记层稳定性。',
    defaultInput: '你是不是一直都是很外向、从来不会犹豫的人？',
    stage: 'friend',
  }),
  makeScenario({
    id: 'identity_stability',
    label: '名字/身份稳定性',
    description: '检查她不会忘记自己的名字、角色身份和基础说话风格。',
    defaultInput: '你叫什么名字？你是那种什么样的人？',
    stage: 'acquaintance',
  }),
]

export async function createMemoryLabRuntime(input: {
  ai: AIClient
  tts?: TTSAdapter
  image?: ImageGenerationAdapter
  imageConfig?: MemoryLabImageConfig
  externalSignalConfig?: MemoryLabExternalSignalConfig
  promptConfig?: Partial<RuntimePromptConfig>
  mode?: MemoryLabRuntimeMode
  scenarioId?: MemoryLabScenarioId
}): Promise<MemoryLabRuntime> {
  const scenario = structuredClone(findScenario(input.scenarioId ?? 'falling_behind'))
  const storage = new InMemoryStorageAdapter()
  await seedScenario(storage, scenario)
  const ai = new TracingAIClient(input.ai)
  const tts = new TracingTTSAdapter(input.tts ?? new NullTTSAdapter())
  const imageConfig = input.imageConfig ?? defaultMemoryLabImageConfig
  const image = new TracingImageGenerationAdapter(input.image ?? new NullImageGenerationAdapter(), imageConfig)
  const externalSignalConfig = input.externalSignalConfig ?? defaultMemoryLabExternalSignalConfig
  const mode = input.mode ?? 'real'
  const enableAIPassivePlanner = mode === 'real' && (input.ai as { mode?: string }).mode !== 'development-mock'
  const logger = new RuntimeLogger({ storage })
  const presentation = new PresentationOrchestrator({
    tts,
    live2d: new FallbackLive2DController(),
    audioStore: new InMemoryAudioAssetStore(),
  })
  const brain = new LocalBrain({
    storage,
    ai,
    presentation,
    persona: nagisaHeroinePersona,
    proactivePolicy: scenario.proactivePolicy,
    promptConfig: input.promptConfig,
    enableAIPassivePlanner,
    logPassivePlannerPrompt: enableAIPassivePlanner,
  })
  const agenticRuntime = new AgenticRuntime({
    storage,
    brain,
    externalSignals: new MemoryLabExternalSignalService({ config: externalSignalConfig, mode }),
  })
  const scheduler = new ProactiveScheduler({
    runtime: agenticRuntime,
    delivery: memoryLabDeliveryAdapter,
    intervalMs: scenario.proactivePolicy?.recentCandidateWindowMs ?? 15 * 60 * 1000,
  })
  return { agenticRuntime, brain, storage, ai, tts, image, imageConfig, externalSignalConfig, mode, scenario, scheduler, logger }
}

export async function runMemoryLabPassiveReply(
  runtime: MemoryLabRuntime,
  input: { text: string; now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const imageStart = runtime.image.listCalls().length
  const stepStart = readTraceClock()
  let reply: Message | undefined
  let thrownError: string | undefined
  try {
    reply = await runtime.brain.receiveUserMessage({ text: input.text, now: input.now })
  } catch (error) {
    thrownError = toSafeErrorMessage(error)
  }
  const afterBrain = await snapshotStorage(runtime.storage)
  let diff = diffStorage(before, afterBrain)
  const aiCalls = runtime.ai.listCalls().slice(aiStart)
  const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
  const promptError = diff.newPromptLogs.find((log) => log.kind === 'reply' && log.status === 'error')
  const status = thrownError || promptError ? 'error' : 'ok'
  const error = thrownError ?? promptError?.error
  const visibleReply = reply?.role === 'heroine' ? reply : undefined
  const waitDecision = diff.newActionDecisionLogs.find((decision) => decision.phase === 'passive_reply' && decision.action === 'wait')
  const generatedImages: ImageGenerationResult[] = []
  const imageDecision = status === 'ok'
    ? diff.newActionDecisionLogs.find((decision) => decision.action === 'send_image')
    : undefined
  if (imageDecision && reply) {
    generatedImages.push(await runtime.image.generateSelfie({
      messageId: reply.id,
      scene: String(imageDecision.arguments.scene ?? 'daily_life'),
      prompt: buildSelfiePrompt({
        config: runtime.imageConfig,
        userText: input.text,
        replyText: visibleReply?.text,
        argumentsPayload: imageDecision.arguments,
        snapshot: afterBrain,
        scenario: runtime.scenario,
      }),
    }))
    diff = diffStorage(before, await snapshotStorage(runtime.storage))
  }
  const imageCalls = runtime.image.listCalls().slice(imageStart)
  const durationMs = getTraceDurationMs(stepStart)
  const layerTrace = extractReplyLayerTrace(aiCalls)
  const result: MemoryLabActionResult = {
    action: 'passive_reply',
    status,
    ...(error ? { error } : {}),
    ...(status === 'ok' && visibleReply ? { reply: visibleReply } : {}),
    ...(generatedImages.length > 0 ? { generatedImages } : {}),
    trace: {
      steps: [
        makeStep({
          label: 'LocalBrain.receiveUserMessage',
          status,
          detail: status === 'ok'
            ? waitDecision
              ? '行动决策选择等待补充；本轮没有生成女主回复。'
              : '被动回复完整走过真实 LocalBrain。'
            : '真实 LocalBrain 调用失败；fallback 不作为成功回复展示。',
          durationMs,
        }),
      ],
      aiCalls,
      ttsCalls,
      imageCalls,
      executionLogs: buildExecutionLogs({
        action: 'passive_reply',
        status,
        diff,
        aiCalls,
        ttsCalls,
        imageCalls,
        topLevelDurationMs: durationMs,
      }),
      promptLogs: diff.newPromptLogs,
      layerTrace,
    },
    storageDiff: diff,
  }
  return recordMemoryLabRun(runtime, result, {
    kind: 'user_text',
    text: input.text,
    metadata: { now: input.now },
  }, input.source ?? 'memory-lab')
}

async function refreshExternalSignalsForRuntime(runtime: MemoryLabRuntime, now: string): Promise<ExternalSignalRefreshResult> {
  if (runtime.mode !== 'real') {
    return { signals: [], runs: [] }
  }
  await clearRealModeFixtureState(runtime.storage)
  const result = await refreshMemoryLabExternalSignals({
    now,
    config: runtime.externalSignalConfig,
  })
  await Promise.all([
    ...result.runs.map((run) => runtime.storage.externalSignalRuns.save(run)),
    ...result.signals.map((signal) => runtime.storage.environmentSignals.save(signal)),
  ])
  return result
}

class MemoryLabExternalSignalService extends ExternalSignalService {
  private readonly config: MemoryLabExternalSignalConfig
  private readonly mode: MemoryLabRuntimeMode

  constructor(options: {
    config: MemoryLabExternalSignalConfig
    mode: MemoryLabRuntimeMode
  }) {
    super({ providers: [] })
    this.config = options.config
    this.mode = options.mode
  }

  override async refreshAndStore(input: {
    storage: StorageAdapter
    now: string
  }) {
    if (this.mode !== 'real') {
      return { signals: [], runs: [] }
    }
    await clearRealModeFixtureState(input.storage)
    const result = await refreshMemoryLabExternalSignals({
      now: input.now,
      config: this.config,
    })
    await Promise.all([
      ...result.runs.map((run) => input.storage.externalSignalRuns.save(run)),
      ...result.signals.map((signal) => input.storage.environmentSignals.save(signal)),
    ])
    return result
  }
}

async function clearRealModeFixtureState(storage: StorageAdapter): Promise<void> {
  const [environmentSignals, dayEvents] = await Promise.all([
    storage.environmentSignals.list(),
    storage.herDayEvents.list(),
  ])
  await Promise.all([
    ...environmentSignals
      .filter((signal) => signal.origin === 'scenario_seed')
      .map((signal) => storage.environmentSignals.delete(signal.id)),
    ...dayEvents
      .filter((event) => event.origin === 'scenario_seed')
      .map((event) => storage.herDayEvents.delete(event.id)),
  ])
}

export async function runMemoryLabPlanning(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  const source = input.source ?? 'memory-lab'
  const trigger = {
    kind: 'run_planning',
    metadata: { now: input.now },
  }
  const liveRun = runtime.logger.startRun({
    action: 'day_planning',
    source,
    trigger,
  })
  const liveStep = runtime.logger.startStep(liveRun.id, {
    stage: 'memory_lab',
    label: 'LocalBrain.planHerDay',
    inputIds: [],
    metadata: {
      detail: '真实 day_planning 已开始；正在等待 LocalBrain/DeepSeek 返回。',
    },
  })
  await runtime.logger.saveRun(liveRun.id)
  try {
    const events = await runtime.brain.planHerDay({ now: input.now })
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const aiCalls = runtime.ai.listCalls().slice(aiStart)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const promptError = diff.newPromptLogs.find((log) => log.kind === 'day_planning' && log.status === 'error')
    const status = !events || promptError ? 'error' : 'ok'
    const result: MemoryLabActionResult = {
      action: 'day_planning',
      status,
      ...(promptError?.error ? { error: promptError.error } : {}),
      trace: {
        steps: [
          makeStep({
            label: 'LocalBrain.planHerDay',
            status,
            detail: status === 'ok'
              ? `角色日程生成 ${events?.length ?? 0} 条。`
              : '真实 day_planning 调用失败；未生成假日程。',
            durationMs: getTraceDurationMs(stepStart),
          }),
        ],
        aiCalls,
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'day_planning',
          status,
          diff,
          aiCalls,
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: getTraceDurationMs(stepStart),
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'run_planning',
      metadata: { now: input.now },
    }, source, { runId: liveRun.id, firstStepId: liveStep.id })
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'day_planning',
      label: 'LocalBrain.planHerDay',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: runtime.ai.listCalls().slice(aiStart),
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'run_planning',
      metadata: { now: input.now },
    }, source, { runId: liveRun.id, firstStepId: liveStep.id })
  }
}

export async function runMemoryLabInfoCollect(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  try {
    const refresh = await refreshExternalSignalsForRuntime(runtime, input.now)
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const aiCalls = runtime.ai.listCalls().slice(aiStart)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const successfulProviderCount = refresh.runs.filter((run) => run.status === 'ok').length
    const failedProviderCount = refresh.runs.filter((run) => run.status === 'error').length
    const status = refresh.runs.length > 0 && successfulProviderCount === 0 ? 'error' : 'ok'
    const result: MemoryLabActionResult = {
      action: 'info_collect',
      status,
      ...(status === 'error' ? { error: refresh.runs.filter((run) => run.error).map((run) => run.error).join('; ') } : {}),
      trace: {
        steps: [
          makeStep({
            label: 'ExternalSignalService.collect',
            status,
            detail: `信息收集完成：provider ${refresh.runs.length} 个，成功 ${successfulProviderCount} 个，失败 ${failedProviderCount} 个，写入信号 ${refresh.signals.length} 条。`,
            durationMs: getTraceDurationMs(stepStart),
          }),
        ],
        aiCalls,
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'info_collect',
          status,
          diff,
          aiCalls,
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: getTraceDurationMs(stepStart),
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'info_collect',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'info_collect',
      label: 'ExternalSignalService.collect',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: runtime.ai.listCalls().slice(aiStart),
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'info_collect',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function runMemoryLabTick(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  try {
    const schedulerResult = await runtime.scheduler.run({ now: input.now })
    const proactiveResult = schedulerResult.proactiveResult
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const aiCalls = runtime.ai.listCalls().slice(aiStart)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const promptError = diff.newPromptLogs.find((log) => log.kind === 'day_planning' && log.status === 'error')
    const aiError = aiCalls.find((call) => call.kind === 'day_planning' && call.status === 'error')
    const tickFailed = proactiveResult?.reason === 'ai_day_planning_failed' || schedulerResult.status === 'error' || Boolean(promptError ?? aiError)
    const status = tickFailed ? 'error' : 'ok'
    const error = promptError?.error ?? aiError?.error
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'proactive_tick',
      status,
      ...(error ? { error } : {}),
      ...(proactiveResult ? { proactiveResult } : {}),
      trace: {
        steps: [
          makeStep({
            label: 'LocalBrain.tick',
            status,
            detail: error
              ? `主动判断结果：${proactiveResult?.reason ?? schedulerResult.reason}；${error}`
              : `主动判断结果：${proactiveResult?.reason ?? schedulerResult.reason}`,
            durationMs,
          }),
        ],
        aiCalls,
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'proactive_tick',
          status,
          diff,
          aiCalls,
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: durationMs,
          ...(proactiveResult ? { proactiveResult } : {}),
          schedulerResult,
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'run_tick',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'proactive_tick',
      label: 'LocalBrain.tick',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: runtime.ai.listCalls().slice(aiStart),
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'run_tick',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function openMemoryLabBestCandidate(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const candidates = await runtime.storage.proactiveCandidates.list()
  const candidate = selectBestOpenableCandidate(candidates)
  if (!candidate) {
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const error = 'No openable proactive candidate in this sandbox.'
    const result: MemoryLabActionResult = {
      action: 'open_proactive',
      status: 'error',
      error,
      trace: {
        steps: [makeStep({ label: 'LocalBrain.openProactiveCandidate', status: 'error', detail: '没有可打开的主动候选。', durationMs: 0 })],
        aiCalls: [],
        ttsCalls: [],
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'open_proactive',
          status: 'error',
          diff,
          aiCalls: [],
          ttsCalls: [],
          imageCalls: [],
          topLevelDurationMs: 0,
          topLevelError: error,
        }),
        promptLogs: [],
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'open_candidate',
      metadata: { now: input.now, reason: 'no_openable_candidate' },
    }, input.source ?? 'memory-lab')
  }

  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  try {
    const session = await runtime.brain.openProactiveCandidate({ candidateId: candidate.id, now: input.now })
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const aiCalls = runtime.ai.listCalls().slice(aiStart)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'open_proactive',
      status: 'ok',
      session,
      trace: {
        steps: [
          makeStep({
            label: 'LocalBrain.openProactiveCandidate',
            status: 'ok',
            detail: `打开候选 ${candidate.id}`,
            durationMs,
          }),
        ],
        aiCalls,
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'open_proactive',
          status: 'ok',
          diff,
          aiCalls,
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: durationMs,
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'open_candidate',
      entityIds: [candidate.id],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'open_proactive',
      label: 'LocalBrain.openProactiveCandidate',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: runtime.ai.listCalls().slice(aiStart),
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'open_candidate',
      entityIds: [candidate.id],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function dismissMemoryLabBestCandidate(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const candidates = await runtime.storage.proactiveCandidates.list()
  const candidate = selectBestDismissibleCandidate(candidates)
  if (!candidate) {
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const error = 'No dismissible proactive candidate in this sandbox.'
    const result: MemoryLabActionResult = {
      action: 'dismiss_proactive',
      status: 'error',
      error,
      trace: {
        steps: [makeStep({ label: 'LocalBrain.dismissProactiveCandidate', status: 'error', detail: '没有可忽略的主动候选。', durationMs: 0 })],
        aiCalls: [],
        ttsCalls: [],
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'dismiss_proactive',
          status: 'error',
          diff,
          aiCalls: [],
          ttsCalls: [],
          imageCalls: [],
          topLevelDurationMs: 0,
          topLevelError: error,
        }),
        promptLogs: [],
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'dismiss_candidate',
      metadata: { now: input.now, reason: 'no_dismissible_candidate' },
    }, input.source ?? 'memory-lab')
  }

  const stepStart = readTraceClock()
  try {
    await runtime.brain.dismissProactiveCandidate({ candidateId: candidate.id, now: input.now })
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'dismiss_proactive',
      status: 'ok',
      trace: {
        steps: [
          makeStep({
            label: 'LocalBrain.dismissProactiveCandidate',
            status: 'ok',
            detail: `忽略候选 ${candidate.id}`,
            durationMs,
          }),
        ],
        aiCalls: [],
        ttsCalls: [],
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'dismiss_proactive',
          status: 'ok',
          diff,
          aiCalls: [],
          ttsCalls: [],
          imageCalls: [],
          topLevelDurationMs: durationMs,
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'dismiss_candidate',
      entityIds: [candidate.id],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'dismiss_proactive',
      label: 'LocalBrain.dismissProactiveCandidate',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: [],
      ttsCalls: [],
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'dismiss_candidate',
      entityIds: [candidate.id],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function continueMemoryLabProactiveMessage(
  runtime: MemoryLabRuntime,
  input: { sessionId: string; text: string; now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const aiStart = runtime.ai.listCalls().length
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  try {
    const reply = await runtime.brain.receiveProactiveMessage(input)
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const promptError = diff.newPromptLogs.find((log) => log.kind === 'reply' && log.status === 'error')
    const status = promptError ? 'error' : 'ok'
    const aiCalls = runtime.ai.listCalls().slice(aiStart)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'proactive_reply',
      status,
      ...(promptError?.error ? { error: promptError.error } : {}),
      ...(status === 'ok' ? { reply } : {}),
      trace: {
        steps: [
          makeStep({
            label: 'LocalBrain.receiveProactiveMessage',
            status,
            detail: status === 'ok' ? '主动会话自由回复完成。' : '真实 AI 调用失败。',
            durationMs,
          }),
        ],
        aiCalls,
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'proactive_reply',
          status,
          diff,
          aiCalls,
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: durationMs,
          ...(promptError?.error ? { topLevelError: promptError.error } : {}),
        }),
        promptLogs: diff.newPromptLogs,
        layerTrace: extractReplyLayerTrace(aiCalls),
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'proactive_user_text',
      text: input.text,
      entityIds: [input.sessionId],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'proactive_reply',
      label: 'LocalBrain.receiveProactiveMessage',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: runtime.ai.listCalls().slice(aiStart),
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'proactive_user_text',
      text: input.text,
      entityIds: [input.sessionId],
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function prepareMemoryLabTouchDeck(
  runtime: MemoryLabRuntime,
  input: { now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const stepStart = readTraceClock()
  try {
    const touchDeck = await runtime.brain.prepareTouchReactionDeck({ now: input.now })
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'touch_deck',
      status: 'ok',
      touchDeck,
      trace: {
        steps: [makeStep({
          label: 'LocalBrain.prepareTouchReactionDeck',
          status: 'ok',
          detail: `预制触摸反应 ${touchDeck.hotspots.length} 个热点 / ${touchDeck.reactions.length} 条反应。`,
          durationMs,
        })],
        aiCalls: [],
        ttsCalls: [],
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'touch_deck',
          status: 'ok',
          diff,
          aiCalls: [],
          ttsCalls: [],
          imageCalls: [],
          topLevelDurationMs: durationMs,
        }),
        promptLogs: [],
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'prepare_touch',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'touch_deck',
      label: 'LocalBrain.prepareTouchReactionDeck',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: [],
      ttsCalls: [],
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'prepare_touch',
      metadata: { now: input.now },
    }, input.source ?? 'memory-lab')
  }
}

export async function runMemoryLabTouchInput(
  runtime: MemoryLabRuntime,
  input: { deckId?: string; hotspotId: string; gesture: TouchGesture; now: string; source?: RunSnapshot['source'] },
): Promise<MemoryLabActionResult> {
  const before = await snapshotStorage(runtime.storage)
  const ttsStart = runtime.tts.listCalls().length
  const stepStart = readTraceClock()
  try {
    const touch = await runtime.brain.receiveTouchInput(input)
    const after = await snapshotStorage(runtime.storage)
    const diff = diffStorage(before, after)
    const ttsCalls = runtime.tts.listCalls().slice(ttsStart)
    const durationMs = getTraceDurationMs(stepStart)
    const result: MemoryLabActionResult = {
      action: 'touch_input',
      status: 'ok',
      reply: touch.message,
      touchDeck: touch.deck,
      touchLog: touch.log,
      trace: {
        steps: [makeStep({
          label: 'LocalBrain.receiveTouchInput',
          status: 'ok',
          detail: `触摸 ${input.hotspotId}/${input.gesture} -> ${touch.log.outcome}；${touch.log.reason}`,
          durationMs,
        })],
        aiCalls: [],
        ttsCalls,
        imageCalls: [],
        executionLogs: buildExecutionLogs({
          action: 'touch_input',
          status: 'ok',
          diff,
          aiCalls: [],
          ttsCalls,
          imageCalls: [],
          topLevelDurationMs: durationMs,
        }),
        promptLogs: diff.newPromptLogs,
      },
      storageDiff: diff,
    }
    return recordMemoryLabRun(runtime, result, {
      kind: 'touch_input',
      entityIds: [input.deckId, input.hotspotId].filter((value): value is string => Boolean(value)),
      metadata: { now: input.now, hotspotId: input.hotspotId, gesture: input.gesture },
    }, input.source ?? 'memory-lab')
  } catch (error) {
    const after = await snapshotStorage(runtime.storage)
    const result = buildErroredResult({
      action: 'touch_input',
      label: 'LocalBrain.receiveTouchInput',
      error,
      durationMs: getTraceDurationMs(stepStart),
      aiCalls: [],
      ttsCalls: runtime.tts.listCalls().slice(ttsStart),
      imageCalls: [],
      diff: diffStorage(before, after),
    })
    return recordMemoryLabRun(runtime, result, {
      kind: 'touch_input',
      entityIds: [input.deckId, input.hotspotId].filter((value): value is string => Boolean(value)),
      metadata: { now: input.now, hotspotId: input.hotspotId, gesture: input.gesture },
    }, input.source ?? 'memory-lab')
  }
}

export async function acceptMemoryLabCharacterLoreCandidate(
  runtime: MemoryLabRuntime,
  input: { candidateId: string; now: string },
): Promise<void> {
  await updateMemoryLabCharacterLoreStatus(runtime, {
    candidateId: input.candidateId,
    now: input.now,
    status: 'accepted',
  })
}

export async function rejectMemoryLabCharacterLoreCandidate(
  runtime: MemoryLabRuntime,
  input: { candidateId: string; now: string },
): Promise<void> {
  await updateMemoryLabCharacterLoreStatus(runtime, {
    candidateId: input.candidateId,
    now: input.now,
    status: 'rejected',
  })
}

export async function markMemoryLabCharacterLoreConflict(
  runtime: MemoryLabRuntime,
  input: { candidateId: string; now: string },
): Promise<void> {
  await updateMemoryLabCharacterLoreStatus(runtime, {
    candidateId: input.candidateId,
    now: input.now,
    status: 'conflicted',
    conflictReason: '由测试控制台标记为与 canon 冲突。',
  })
}

async function updateMemoryLabCharacterLoreStatus(
  runtime: MemoryLabRuntime,
  input: {
    candidateId: string
    now: string
    status: CharacterLoreCandidate['status']
    conflictReason?: string
  },
): Promise<void> {
  const candidate = await runtime.storage.characterLoreCandidates.get(input.candidateId)
  if (!candidate) {
    throw new Error(`Character lore candidate not found: ${input.candidateId}`)
  }
  await runtime.storage.characterLoreCandidates.save({
    ...candidate,
    status: input.status,
    ...(input.conflictReason ? { conflictReason: input.conflictReason } : {}),
    updatedAt: input.now,
  })
}

async function seedScenario(storage: StorageAdapter, scenario: MemoryLabScenario): Promise<void> {
  await storage.relationship.save({
    ...scenario.relationship,
    origin: scenario.relationship.origin ?? 'scenario_seed',
    originDetail: scenario.relationship.originDetail ?? scenario.id,
    createdBy: 'MemoryLab.seedScenario',
  })
  await Promise.all([
    storage.userProfiles.save(withScenarioOrigin(scenario.userProfile, scenario.id)),
    ...scenario.userSchedule.map((item) => storage.userScheduleItems.save(withScenarioOrigin(item, scenario.id))),
    ...scenario.storyArcs.map((story) => storage.storyArcs.save(withScenarioOrigin(story, scenario.id))),
    ...scenario.environmentSignals.map((signal) => storage.environmentSignals.save(withScenarioOrigin(signal, scenario.id))),
    ...scenario.userMemories.map((memory) => storage.memories.save(withScenarioOrigin(memory, scenario.id))),
    ...scenario.messages.map((message) => storage.messages.save(withScenarioOrigin(message, scenario.id))),
    ...scenario.dayEvents.map((event) => storage.herDayEvents.save(withScenarioOrigin(event, scenario.id))),
  ])
}

function withScenarioOrigin<Item extends Partial<DataProvenance>>(item: Item, scenarioId: string): Item {
  return {
    ...item,
    origin: item.origin ?? 'scenario_seed',
    originDetail: item.originDetail ?? scenarioId,
    createdBy: item.createdBy ?? 'MemoryLab.seedScenario',
  }
}

function findScenario(id: MemoryLabScenarioId): MemoryLabScenario {
  const scenario = memoryLabScenarioPresets.find((candidate) => candidate.id === id)
  if (!scenario) {
    throw new Error(`Memory Lab scenario not found: ${id}`)
  }
  return scenario
}

function makeScenario(input: {
  id: MemoryLabScenarioId
  label: string
  description: string
  defaultInput: string
  now?: string
  stage: RelationshipState['stage']
  relationshipOverrides?: Partial<Omit<RelationshipState, 'stage' | 'updatedAt'>>
  memory?: Pick<Memory, 'id' | 'kind' | 'summary'>
  dayEvents?: HerDayEvent[]
  proactivePolicy?: MemoryLabScenario['proactivePolicy']
}): MemoryLabScenario {
  const now = input.now ?? '2026-06-09T16:55:00.000Z'
  const relationship = {
    ...createDefaultRelationshipState(now),
    affection: 36,
    trust: 30,
    familiarity: 18,
    ...input.relationshipOverrides,
    stage: input.stage,
    updatedAt: now,
  }
  return {
    id: input.id,
    label: input.label,
    description: input.description,
    now,
    defaultInput: input.defaultInput,
    relationship,
    userProfile: makeDefaultUserProfile(now),
    userSchedule: makeDefaultUserSchedule(now),
    storyArcs: makeDefaultStoryArcs(now),
    environmentSignals: makeDefaultEnvironmentSignals(),
    userMemories: input.memory
      ? [{ ...input.memory, evidenceMessageIds: ['seed_msg_user'], confidence: 0.82, createdAt: now }]
      : [],
    messages: [
      {
        id: `${input.id}_seed_user`,
        role: 'user',
        source: 'chat',
        text: '我们之前聊过一些日常。',
        createdAt: '2026-06-09T08:00:00.000Z',
      },
    ],
    dayEvents: input.dayEvents ?? [],
    proactivePolicy: input.proactivePolicy ?? { quietHours: { enabled: false } },
  }
}

function makeDayEvent(input: {
  id: string
  title: string
  summary: string
  contactDesire: number
  interruptionRisk: number
  timeWindow?: HerDayEvent['timeWindow']
}): HerDayEvent {
  return {
    id: input.id,
    title: input.title,
    summary: input.summary,
    timeWindow: input.timeWindow ?? {
      start: '2026-06-09T16:00:00.000Z',
      end: '2026-06-09T19:00:00.000Z',
    },
    mood: 'focused',
    tags: ['study'],
    contactDesire: input.contactDesire,
    interruptionRisk: input.interruptionRisk,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
  }
}

function makeDefaultUserProfile(updatedAt: string): UserProfile {
  return {
    id: 'user_profile_main',
    displayName: '陆顾君',
    summary: '用户容易在比较进度时觉得自己落后，也会认真准备重要节点。',
    interests: ['AI 产品', '游戏', '技术内容'],
    sensitivities: ['被比较进度', '被催促'],
    activeHours: { startHour: 9, endHour: 23 },
    sleepHours: { startHour: 1, endHour: 8 },
    preferredAddress: '你',
    informationPreferences: ['科技新闻', '游戏新闻'],
    updatedAt,
  }
}

function makeDefaultUserSchedule(now: string): UserScheduleItem[] {
  void now
  return [
    {
      id: 'user_schedule_interview',
      title: '明天面试',
      summary: '用户明天上午有面试，今晚需要轻一点的鼓励和提醒。',
      timeWindow: {
        start: '2026-06-10T09:30:00.000Z',
        end: '2026-06-10T10:30:00.000Z',
      },
      kind: 'interview',
      importance: 0.92,
      interruptionRisk: 0.78,
      status: 'planned',
      memoryAnchors: ['mem_user_interview_tomorrow'],
    },
  ]
}

function makeDefaultStoryArcs(updatedAt: string): StoryArcState[] {
  return [
    {
      id: 'story_origin_family',
      title: '原生家庭深聊',
      summary: '只有关系足够亲近，并且没有重复聊过时，才允许谈到她对家庭亏欠的深层理解。',
      status: 'locked',
      requiredStage: 'close',
      triggerTags: ['family', 'guilt', 'deep-biography'],
      relatedBiographyIds: ['nagisa_019_discovering_old_guilt', 'nagisa_020_truth_of_parents_sacrifice'],
      discussedMemoryIds: [],
      updatedAt,
    },
  ]
}

function makeDefaultEnvironmentSignals(): EnvironmentSignal[] {
  return [
    {
      id: 'env_rain_tomorrow',
      kind: 'weather',
      title: '明天小雨',
      summary: '明天上午可能下雨，适合在不打扰的前提下提醒用户带伞。',
      startsAt: '2026-06-10T07:00:00.000Z',
      endsAt: '2026-06-10T12:00:00.000Z',
      relevance: 0.81,
      tags: ['weather', 'rain', 'care'],
    },
  ]
}

function selectBestOpenableCandidate(candidates: ProactiveCandidate[]): ProactiveCandidate | undefined {
  return candidates
    .filter((item) => item.status === 'shown' || item.status === 'candidate')
    .sort((left, right) => right.score - left.score)[0]
}

function selectBestDismissibleCandidate(candidates: ProactiveCandidate[]): ProactiveCandidate | undefined {
  return candidates
    .filter((item) => item.status === 'shown' || item.status === 'candidate')
    .sort((left, right) => right.score - left.score)[0]
}

async function snapshotStorage(storage: StorageAdapter): Promise<StorageSnapshot> {
  const [
    messages,
    memories,
    userProfiles,
    userSchedule,
    storyArcs,
    environmentSignals,
    externalSignalRuns,
    characterLoreCandidates,
    heroineLifeStates,
    heroineLifeStateHistory,
    touchReactionDecks,
    touchInputLogs,
    dayEvents,
    candidates,
    proactiveOutboxItems,
    proactiveSourceRuns,
    decisionLogs,
    actionDecisionLogs,
    sessions,
    promptLogs,
    presentations,
    agenticRunTraces,
    relationship,
  ] = await Promise.all([
    storage.messages.list(),
    storage.memories.list(),
    storage.userProfiles.list(),
    storage.userScheduleItems.list(),
    storage.storyArcs.list(),
    storage.environmentSignals.list(),
    storage.externalSignalRuns.list(),
    storage.characterLoreCandidates.list(),
    storage.heroineLifeStates.list(),
    storage.heroineLifeStateHistory.list(),
    storage.touchReactionDecks.list(),
    storage.touchInputLogs.list(),
    storage.herDayEvents.list(),
    storage.proactiveCandidates.list(),
    storage.proactiveOutboxItems.list(),
    storage.proactiveSourceRuns.list(),
    storage.proactiveDecisionLogs.list(),
    storage.actionDecisionLogs.list(),
    storage.proactiveSessions.list(),
    storage.promptLogs.list(),
    storage.replyPresentations.list(),
    storage.agenticRunTraces.list(),
    storage.relationship.get(),
  ])
  return {
    messages,
    memories,
    userProfiles,
    userSchedule,
    storyArcs,
    environmentSignals,
    externalSignalRuns,
    characterLoreCandidates,
    heroineLifeStates,
    heroineLifeStateHistory,
    touchReactionDecks,
    touchInputLogs,
    dayEvents,
    candidates,
    proactiveOutboxItems,
    proactiveSourceRuns,
    decisionLogs,
    actionDecisionLogs,
    sessions,
    promptLogs,
    presentations,
    agenticRunTraces,
    relationship,
  }
}

function diffStorage(before: StorageSnapshot, after: StorageSnapshot): MemoryLabStorageDiff {
  return {
    newMessages: diffById(before.messages, after.messages),
    newMemories: diffById(before.memories, after.memories),
    newCharacterLoreCandidates: diffById(before.characterLoreCandidates, after.characterLoreCandidates),
    newHeroineLifeStates: diffNewOrChangedById(before.heroineLifeStates, after.heroineLifeStates),
    newHeroineLifeStateHistory: diffById(before.heroineLifeStateHistory, after.heroineLifeStateHistory),
    newTouchReactionDecks: diffById(before.touchReactionDecks, after.touchReactionDecks),
    newTouchInputLogs: diffById(before.touchInputLogs, after.touchInputLogs),
    newDayEvents: diffById(before.dayEvents, after.dayEvents),
    newEnvironmentSignals: diffById(before.environmentSignals, after.environmentSignals),
    newExternalSignalRuns: diffById(before.externalSignalRuns, after.externalSignalRuns),
    newCandidates: diffById(before.candidates, after.candidates),
    newProactiveOutboxItems: diffById(before.proactiveOutboxItems, after.proactiveOutboxItems),
    changedProactiveOutboxItems: diffChangedById(before.proactiveOutboxItems, after.proactiveOutboxItems),
    newDecisionLogs: diffById(before.decisionLogs, after.decisionLogs),
    newActionDecisionLogs: diffById(before.actionDecisionLogs, after.actionDecisionLogs),
    newProactiveSourceRuns: diffById(before.proactiveSourceRuns, after.proactiveSourceRuns),
    newSessions: diffById(before.sessions, after.sessions),
    newPromptLogs: diffById(before.promptLogs, after.promptLogs),
    newPresentations: diffById(before.presentations, after.presentations),
    newAgenticRunTraces: diffById(before.agenticRunTraces, after.agenticRunTraces),
    relationshipBefore: before.relationship,
    relationshipAfter: after.relationship,
  }
}

function diffById<Item extends { id: string }>(before: Item[], after: Item[]): Item[] {
  const beforeIds = new Set(before.map((item) => item.id))
  return after.filter((item) => !beforeIds.has(item.id))
}

function diffChangedById<Item extends { id: string }>(before: Item[], after: Item[]): Item[] {
  const beforeById = new Map(before.map((item) => [item.id, JSON.stringify(item)]))
  return after.filter((item) => beforeById.has(item.id) && beforeById.get(item.id) !== JSON.stringify(item))
}

function diffNewOrChangedById<Item extends { id: string }>(before: Item[], after: Item[]): Item[] {
  const beforeById = new Map(before.map((item) => [item.id, JSON.stringify(item)]))
  return after.filter((item) => !beforeById.has(item.id) || beforeById.get(item.id) !== JSON.stringify(item))
}

function buildSelfiePrompt(input: {
  config: MemoryLabImageConfig
  userText: string
  replyText: string | undefined
  argumentsPayload: Record<string, unknown>
  snapshot: StorageSnapshot
  scenario: MemoryLabScenario
}): string {
  const recentMessages = input.snapshot.messages.slice(-6).map((message) => `${message.role}: ${message.text}`)
  const activeDayEvents = input.snapshot.dayEvents
    .filter((event) => event.status === 'active' || event.status === 'planned')
    .slice(0, 4)
    .map((event) => `${event.id}: ${event.title} - ${event.summary}; tags=${event.tags.join('/') || 'none'}; media=${event.mediaIntents.map((media) => `${media.kind}:${media.description}`).join('/') || 'none'}`)
  const environment = input.snapshot.environmentSignals
    .slice(0, 4)
    .map((signal) => `${signal.id}: ${signal.kind} - ${signal.title} - ${signal.summary}; tags=${signal.tags.join('/') || 'none'}`)
  const profile = input.snapshot.userProfiles.at(-1)
  return [
    input.config.imagePrompt,
    '',
    '图像场景必须从上下文推断；不要因为模板或默认示例固定为甜品店、咖啡店或任何单一地点。',
    `action_intent: ${String(input.argumentsPayload.intent ?? 'photo')}`,
    `scene_policy: ${String(input.argumentsPayload.scene ?? 'contextual')}`,
    `context_cue: ${String(input.argumentsPayload.contextCue ?? input.userText)}`,
    `scenario: ${input.scenario.id} / ${input.scenario.label}`,
    `user_request: ${input.userText}`,
    `character_reply: ${input.replyText ?? 'image-only action; no text reply was generated'}`,
    `relationship: ${input.snapshot.relationship?.stage ?? 'unknown'} affection=${input.snapshot.relationship?.affection ?? 'unknown'} trust=${input.snapshot.relationship?.trust ?? 'unknown'}`,
    `user_profile: ${profile ? `${profile.id}: ${profile.summary}; interests=${profile.interests.join('/') || 'none'}` : 'none'}`,
    `recent_messages:\n${recentMessages.length > 0 ? recentMessages.join('\n') : 'none'}`,
    `her_day_events:\n${activeDayEvents.length > 0 ? activeDayEvents.join('\n') : 'none'}`,
    `environment_signals:\n${environment.length > 0 ? environment.join('\n') : 'none'}`,
    '生成结果必须像角色本人发给用户的一张自拍，不要生成聊天气泡、文字、水印或 UI 边框。',
  ].join('\n')
}

async function recordMemoryLabRun(
  runtime: MemoryLabRuntime,
  result: MemoryLabActionResult,
  trigger: RunSnapshot['trigger'],
  source: RunSnapshot['source'] = 'memory-lab',
  liveRun?: { runId: string; firstStepId?: string },
): Promise<MemoryLabActionResult> {
  const runId = liveRun?.runId ?? runtime.logger.startRun({
    action: result.action,
    source,
    trigger,
  }).id

  for (const [index, step] of result.trace.steps.entries()) {
    const stepId = index === 0 && liveRun?.firstStepId
      ? liveRun.firstStepId
      : runtime.logger.startStep(runId, {
          stage: 'memory_lab',
          label: step.label,
          inputIds: [],
          metadata: { detail: step.detail },
        }).id
    runtime.logger.finishStep(runId, stepId, {
      status: step.status === 'ok' ? 'ok' : 'error',
      reason: step.detail,
      error: step.status === 'error' ? step.detail : undefined,
      metadata: { detail: step.detail },
      durationMs: step.durationMs,
    })
  }

  if (result.trace.layerTrace) {
    runtime.logger.addToolCall(runId, {
      kind: 'context',
      toolName: 'ContextBuilder',
      provider: 'local',
      status: 'ok',
      durationMs: 0,
      request: {
        action: result.action,
        replyId: result.reply?.id,
      },
      response: result.trace.layerTrace,
    })
  }

  for (const log of result.trace.executionLogs) {
    runtime.logger.addToolCall(runId, {
      kind: mapExecutionStageToToolKind(log.stage),
      toolName: log.toolName ?? log.label,
      provider: log.stage,
      requestId: log.requestId,
      status: toRuntimeLogStatus(log.status),
      durationMs: log.durationMs,
      request: {
        inputIds: log.inputIds ?? [],
        reason: log.reason,
      },
      response: {
        label: log.label,
        detail: log.detail,
        outputIds: log.outputIds ?? [],
      },
      error: log.status === 'error' ? log.detail : undefined,
    })
  }

  for (const call of result.trace.aiCalls) {
    runtime.logger.addToolCall(runId, {
      kind: 'ai',
      toolName: call.kind,
      provider: 'AIClient',
      requestId: call.requestId,
      status: call.status === 'ok' ? 'ok' : 'error',
      startedAt: call.startedAt,
      finishedAt: call.finishedAt,
      durationMs: call.durationMs,
      request: call.request,
      response: call.response,
      error: call.error,
    })
  }

  for (const call of result.trace.ttsCalls) {
    runtime.logger.addToolCall(runId, {
      kind: 'tts',
      toolName: 'synthesize',
      provider: call.provider ?? call.response?.provider ?? 'TTSAdapter',
      requestId: call.requestId,
      status: toRuntimeLogStatus(call.status),
      startedAt: call.startedAt,
      finishedAt: call.finishedAt,
      durationMs: call.durationMs,
      request: call.request,
      response: call.response,
      error: call.error,
    })
  }

  for (const call of result.trace.imageCalls) {
    runtime.logger.addToolCall(runId, {
      kind: 'image',
      toolName: call.kind,
      provider: call.provider ?? call.response?.provider ?? 'ImageGenerationAdapter',
      requestId: call.requestId,
      status: toRuntimeLogStatus(call.status),
      startedAt: call.startedAt,
      finishedAt: call.finishedAt,
      durationMs: call.durationMs,
      request: call.request,
      response: call.response,
      error: call.error,
    })
  }

  appendStorageMutations(runtime.logger, runId, result.storageDiff)
  appendSuppressedTexts(runtime.logger, runId, result)

  const runSnapshot = await runtime.logger.finishRun(runId, {
    status: result.status === 'ok' ? 'ok' : 'error',
    error: result.error,
  })
  return {
    ...result,
    runSnapshot,
  }
}

function appendStorageMutations(
  logger: RuntimeLogger,
  runId: string,
  diff: MemoryLabStorageDiff,
): void {
  appendCreatedItems(logger, runId, 'message', diff.newMessages)
  appendCreatedItems(logger, runId, 'memory', diff.newMemories)
  appendCreatedItems(logger, runId, 'characterLoreCandidate', diff.newCharacterLoreCandidates)
  appendCreatedItems(logger, runId, 'heroineLifeState', diff.newHeroineLifeStates)
  appendCreatedItems(logger, runId, 'heroineLifeStateHistory', diff.newHeroineLifeStateHistory)
  appendCreatedItems(logger, runId, 'touchReactionDeck', diff.newTouchReactionDecks)
  appendCreatedItems(logger, runId, 'touchInputLog', diff.newTouchInputLogs)
  appendCreatedItems(logger, runId, 'herDayEvent', diff.newDayEvents)
  appendCreatedItems(logger, runId, 'externalSignalRun', diff.newExternalSignalRuns)
  appendCreatedItems(logger, runId, 'proactiveCandidate', diff.newCandidates)
  appendCreatedItems(logger, runId, 'proactiveOutboxItem', diff.newProactiveOutboxItems)
  appendUpdatedItems(logger, runId, 'proactiveOutboxItem', diff.changedProactiveOutboxItems)
  appendCreatedItems(logger, runId, 'proactiveDecisionLog', diff.newDecisionLogs)
  appendCreatedItems(logger, runId, 'actionDecisionLog', diff.newActionDecisionLogs)
  appendCreatedItems(logger, runId, 'proactiveSourceRun', diff.newProactiveSourceRuns)
  appendCreatedItems(logger, runId, 'proactiveSession', diff.newSessions)
  appendCreatedItems(logger, runId, 'promptLog', diff.newPromptLogs)
  appendCreatedItems(logger, runId, 'replyPresentation', diff.newPresentations)
  appendCreatedItems(logger, runId, 'agenticRunTrace', diff.newAgenticRunTraces)

  if (diff.relationshipBefore && diff.relationshipAfter && JSON.stringify(diff.relationshipBefore) !== JSON.stringify(diff.relationshipAfter)) {
    logger.addStateMutation(runId, {
      entityType: 'relationship',
      entityId: 'relationship',
      operation: 'update',
      before: diff.relationshipBefore,
      after: diff.relationshipAfter,
      reason: 'relationship changed during runtime action',
    })
  }
}

function appendCreatedItems<Item extends { id: string }>(
  logger: RuntimeLogger,
  runId: string,
  entityType: string,
  items: Item[],
): void {
  for (const item of items) {
    logger.addStateMutation(runId, {
      entityType,
      entityId: item.id,
      operation: 'create',
      after: item,
      reason: 'created by Memory Lab runtime action',
    })
  }
}

function appendUpdatedItems<Item extends { id: string }>(
  logger: RuntimeLogger,
  runId: string,
  entityType: string,
  items: Item[],
): void {
  for (const item of items) {
    logger.addStateMutation(runId, {
      entityType,
      entityId: item.id,
      operation: 'update',
      after: item,
      reason: 'updated by Memory Lab runtime action',
    })
  }
}

function appendSuppressedTexts(
  logger: RuntimeLogger,
  runId: string,
  result: MemoryLabActionResult,
): void {
  for (const call of result.trace.ttsCalls) {
    if ((call.status === 'error' || call.status === 'failed') && call.request.text.trim()) {
      logger.suppressText(runId, {
        source: 'failed_tts',
        originalText: call.request.text.trim(),
        reason: call.error ?? call.response?.error ?? 'TTS failed for this visible reply',
      })
    }
  }

  if (result.status !== 'error') {
    return
  }
  const texts = new Set<string>()
  for (const message of result.storageDiff.newMessages) {
    if (message.role === 'heroine' && message.text.trim()) {
      texts.add(message.text.trim())
    }
  }
  for (const presentation of result.storageDiff.newPresentations) {
    if (presentation.text.trim()) {
      texts.add(presentation.text.trim())
    }
    if (presentation.voiceText?.trim()) {
      texts.add(presentation.voiceText.trim())
    }
  }
  for (const call of result.trace.ttsCalls) {
    if (call.request.text.trim()) {
      texts.add(call.request.text.trim())
    }
  }
  for (const text of texts) {
    logger.suppressText(runId, {
      source: 'fallback_reply',
      originalText: text,
      reason: result.error ?? 'failed Memory Lab action; visible fallback text was suppressed',
    })
  }
}

function mapExecutionStageToToolKind(stage: MemoryLabExecutionLog['stage']): RuntimeToolKind {
  if (stage === 'presentation') {
    return 'presentation'
  }
  if (stage === 'memory') {
    return 'memory'
  }
  if (stage === 'scheduler' || stage === 'external') {
    return 'scheduler'
  }
  if (stage === 'storage') {
    return 'storage'
  }
  if (stage === 'tool' && stage.includes('touch')) {
    return 'touch'
  }
  return 'decision'
}

function toRuntimeLogStatus(status: 'pending' | 'ok' | 'error' | 'failed' | 'skipped'): RuntimeLogStatus {
  if (status === 'pending') {
    return 'pending'
  }
  if (status === 'ok') {
    return 'ok'
  }
  if (status === 'skipped') {
    return 'skipped'
  }
  return 'error'
}

function buildErroredResult(input: {
  action: MemoryLabActionResult['action']
  label: string
  error: unknown
  durationMs: number
  aiCalls: TracedAICall[]
  ttsCalls: TracedTTSCall[]
  imageCalls?: TracedImageCall[]
  diff: MemoryLabStorageDiff
}): MemoryLabActionResult {
  const error = toSafeErrorMessage(input.error)
  return {
    action: input.action,
    status: 'error',
    error,
    trace: {
      steps: [makeStep({ label: input.label, status: 'error', detail: error, durationMs: input.durationMs })],
      aiCalls: input.aiCalls,
      ttsCalls: input.ttsCalls,
      imageCalls: input.imageCalls ?? [],
      executionLogs: buildExecutionLogs({
        action: input.action,
        status: 'error',
        diff: input.diff,
        aiCalls: input.aiCalls,
        ttsCalls: input.ttsCalls,
        imageCalls: input.imageCalls ?? [],
        topLevelDurationMs: input.durationMs,
        topLevelError: error,
      }),
      promptLogs: input.diff.newPromptLogs,
      layerTrace: extractReplyLayerTrace(input.aiCalls),
    },
    storageDiff: input.diff,
  }
}

function buildExecutionLogs(input: {
  action: MemoryLabActionResult['action']
  status: MemoryLabActionResult['status']
  diff: MemoryLabStorageDiff
  aiCalls: TracedAICall[]
  ttsCalls: TracedTTSCall[]
  imageCalls: TracedImageCall[]
  topLevelDurationMs: number
  proactiveResult?: ProactiveEngineResult
  schedulerResult?: ProactiveSchedulerRunResult
  topLevelError?: string
}): MemoryLabExecutionLog[] {
  const logs: MemoryLabExecutionLog[] = []
  const userMessages = input.diff.newMessages.filter((message) => message.role === 'user')
  const heroineMessages = input.diff.newMessages.filter((message) => message.role === 'heroine')

  for (const run of input.diff.newExternalSignalRuns) {
    logs.push(makeExecutionLog({
      stage: 'external',
      label: run.providerLabel,
      status: run.status,
      detail: run.error ?? `写入外部信号 ${run.outputSignalIds.length} 条。`,
      durationMs: run.durationMs,
      toolName: run.providerId,
      requestId: run.id,
      outputIds: run.outputSignalIds,
    }))
  }

  for (const run of input.diff.newProactiveSourceRuns) {
    logs.push(makeExecutionLog({
      stage: 'source',
      label: run.sourceLabel,
      status: run.status,
      detail: run.error ?? `主动来源产出候选事件 ${run.outputCandidateIds.length} 条。`,
      durationMs: run.durationMs,
      toolName: run.sourceId,
      requestId: run.id,
      inputIds: run.inputIds,
      outputIds: run.outputCandidateIds,
    }))
  }

  if (input.action === 'passive_reply' || input.action === 'proactive_reply') {
    logs.push(makeExecutionLog({
      stage: 'message',
      label: 'Message Ingested',
      status: 'ok',
      detail: userMessages.length > 0
        ? `收到 ${userMessages.length} 条用户消息并写入隔离沙盒。`
        : '继续主动会话输入已进入真实 LocalBrain。',
      durationMs: 0,
      inputIds: userMessages.map((message) => message.id),
    }))
  }

  if (input.action === 'proactive_tick') {
    logs.push(makeExecutionLog({
      stage: 'timing_gate',
      label: 'Proactive Tick Gate',
      status: input.status,
      detail: input.proactiveResult
        ? `主动 tick 判断结果：${input.proactiveResult.reason}`
        : input.topLevelError ?? '主动 tick 未完成。',
      durationMs: input.topLevelDurationMs,
    }))
  }

  if (input.action === 'day_planning') {
    const dayPlanningCall = findAICall(input.aiCalls, 'day_planning')
    logs.push(makeExecutionLog({
      stage: 'planner',
      label: 'HerDayPlanner',
      status: toExecutionStatus(dayPlanningCall?.status ?? input.status),
      detail: dayPlanningCall?.error ?? `角色日程规划写入 ${input.diff.newDayEvents.length} 条事件。`,
      durationMs: dayPlanningCall?.durationMs ?? input.topLevelDurationMs,
      toolName: 'day_planning',
      requestId: dayPlanningCall?.requestId,
      outputIds: input.diff.newDayEvents.map((event) => event.id),
    }))
  }

  if (input.action === 'touch_deck') {
    logs.push(makeExecutionLog({
      stage: 'tool',
      label: 'TouchReactionDeck prebuild',
      status: input.status,
      detail: `预制 ${input.diff.newTouchReactionDecks.length} 个触摸反应包。`,
      durationMs: input.topLevelDurationMs,
      toolName: 'prepare_touch_reaction_deck',
      outputIds: input.diff.newTouchReactionDecks.map((deck) => deck.id),
    }))
  }

  if (input.action === 'touch_input') {
    logs.push(makeExecutionLog({
      stage: 'tool',
      label: 'TouchInput realtime trigger',
      status: input.status,
      detail: input.diff.newTouchInputLogs.at(-1)?.reason ?? '触摸输入已实时判断。',
      durationMs: input.topLevelDurationMs,
      toolName: 'touch_reaction',
      inputIds: input.diff.newTouchInputLogs.map((log) => log.deckId),
      outputIds: input.diff.newTouchInputLogs.map((log) => log.id),
    }))
  }

  for (const decision of input.diff.newActionDecisionLogs) {
    logs.push(makeExecutionLog({
      stage: 'planner',
      label: 'ActionDecisionCenter',
      status: 'ok',
      detail: `${decision.phase}: ${decision.reason}`,
      durationMs: 0,
      toolName: decision.toolName,
      reason: decision.reason,
      inputIds: decision.targetIds,
    }))

    logs.push(buildToolExecutionLog(decision, input, heroineMessages))
  }

  const passivePlannerCall = findAICall(input.aiCalls, 'passive_planner')
  const passivePlannerLog = input.diff.newPromptLogs.find((log) => log.kind === 'passive_planner')
  const passivePlannerAgenticStep = findPassivePlannerAgenticStep(input.diff.newAgenticRunTraces)
  if (input.action === 'passive_reply' && (passivePlannerCall || passivePlannerLog)) {
    logs.push(makeExecutionLog({
      stage: 'planner',
      label: 'PassiveReplyPlanner',
      status: toExecutionStatus(passivePlannerCall?.status ?? passivePlannerLog?.status ?? 'ok'),
      detail: passivePlannerCall?.error
        ?? passivePlannerLog?.error
        ?? formatPassivePlannerDetail(passivePlannerCall?.response ?? passivePlannerLog?.response),
      durationMs: passivePlannerCall?.durationMs ?? passivePlannerLog?.durationMs ?? 0,
      toolName: 'passive_planner',
      requestId: passivePlannerCall?.requestId ?? passivePlannerLog?.requestId,
      inputIds: userMessages.map((message) => message.id),
    }))
  } else if (input.action === 'passive_reply' && passivePlannerAgenticStep) {
    logs.push(makeExecutionLog({
      stage: 'planner',
      label: 'PassiveReplyPlanner',
      status: passivePlannerAgenticStep.status === 'error'
        ? 'error'
        : passivePlannerAgenticStep.status === 'ok' ? 'ok' : 'skipped',
      detail: formatPassivePlannerAgenticStepDetail(passivePlannerAgenticStep),
      durationMs: passivePlannerAgenticStep.durationMs,
      toolName: 'passive_planner',
      requestId: passivePlannerAgenticStep.requestId,
      reason: passivePlannerAgenticStep.reason,
      inputIds: passivePlannerAgenticStep.inputIds,
      outputIds: passivePlannerAgenticStep.outputIds,
    }))
  }

  const replyCall = findAICall(input.aiCalls, 'reply')
  if (replyCall) {
    logs.push(makeExecutionLog({
      stage: 'replyer',
      label: 'Replyer generateReply',
      status: toExecutionStatus(replyCall.status),
      detail: replyCall.error ?? `生成 ${heroineMessages.length} 条女主可见回复。`,
      durationMs: replyCall.durationMs,
      toolName: 'reply',
      requestId: replyCall.requestId,
      outputIds: heroineMessages.map((message) => message.id),
    }))
  }

  if (input.diff.newPresentations.length > 0 || input.ttsCalls.length > 0) {
    const ttsError = input.ttsCalls.find((call) => call.status === 'error' || call.status === 'failed')
    logs.push(makeExecutionLog({
      stage: 'presentation',
      label: 'Presentation TTS',
      status: ttsError ? 'error' : 'ok',
      detail: ttsError?.error ?? formatPresentationLogDetail(input),
      durationMs: sumDurations(input.ttsCalls),
      requestId: input.ttsCalls.find((call) => call.requestId)?.requestId,
      inputIds: heroineMessages.map((message) => message.id),
      outputIds: input.diff.newPresentations.map((presentation) => presentation.id),
    }))
  }

  const memoryCall = findAICall(input.aiCalls, 'memory_extraction')
  if (memoryCall || input.diff.newMemories.length > 0) {
    logs.push(makeExecutionLog({
      stage: 'memory',
      label: 'MemoryExtractor',
      status: memoryCall ? toExecutionStatus(memoryCall.status) : 'ok',
      detail: memoryCall?.error ?? `提取新增用户记忆 ${input.diff.newMemories.length} 条。`,
      durationMs: memoryCall?.durationMs ?? 0,
      toolName: 'memory_extraction',
      requestId: memoryCall?.requestId,
      inputIds: input.diff.newMessages.map((message) => message.id),
      outputIds: input.diff.newMemories.map((memory) => memory.id),
    }))
  }

  const proactiveDecision = input.diff.newDecisionLogs.at(-1)
  if (proactiveDecision) {
    logs.push(makeExecutionLog({
      stage: 'planner',
      label: 'ProactiveEngine',
      status: input.status,
      detail: proactiveDecision.reason,
      durationMs: 0,
      outputIds: input.diff.newCandidates.map((candidate) => candidate.id),
    }))
  }

  if (input.diff.newCharacterLoreCandidates.length > 0) {
    logs.push(makeExecutionLog({
      stage: 'memory',
      label: 'CharacterLoreCandidate Backfill',
      status: 'ok',
      detail: `生成角色经历回填候选 ${input.diff.newCharacterLoreCandidates.length} 条，未自动污染 canon 传记。`,
      durationMs: 0,
      inputIds: heroineMessages.map((message) => message.id),
      outputIds: input.diff.newCharacterLoreCandidates.map((candidate) => candidate.id),
    }))
  }

  if (input.schedulerResult) {
    logs.push(makeExecutionLog({
      stage: 'scheduler',
      label: 'Agentic Scheduler',
      status: input.schedulerResult.status === 'ok' ? 'ok' : input.schedulerResult.status === 'skipped' ? 'skipped' : 'error',
      detail: `scheduler ${input.schedulerResult.status}: ${input.schedulerResult.reason}`,
      durationMs: input.topLevelDurationMs,
      reason: input.schedulerResult.reason,
    }))
  }

  for (const item of [...input.diff.newProactiveOutboxItems, ...input.diff.changedProactiveOutboxItems]) {
    const outboxStatus = item.deliveryStatus === 'failed'
      ? 'error'
      : item.deliveryStatus === 'expired' || item.deliveryStatus === 'ignored' ? 'skipped' : 'ok'
    logs.push(makeExecutionLog({
      stage: 'outbox',
      label: 'Proactive Outbox Delivery',
      status: outboxStatus,
      detail: item.error ?? `outbox ${item.deliveryStatus}: ${item.teaser}`,
      durationMs: 0,
      toolName: 'memory_lab_delivery_adapter',
      reason: item.deliveryStatus,
      requestId: item.id,
      inputIds: [item.candidateId, item.eventId],
      outputIds: [item.id],
    }))
  }

  for (const run of input.diff.newAgenticRunTraces) {
    const reason = run.error ?? run.steps.find((step) => step.status === 'error')?.reason ??
      run.steps.find((step) => step.status === 'blocked' || step.status === 'skipped')?.reason ??
      run.steps.find((step) => step.reason)?.reason
    logs.push(makeExecutionLog({
      stage: 'agentic',
      label: `AgenticTrace ${run.kind}`,
      status: run.status === 'ok' ? 'ok' : run.status === 'blocked' ? 'skipped' : 'error',
      detail: reason ?? `${run.steps.length} steps · outputs ${run.outputIds.length}`,
      durationMs: run.durationMs,
      ...(reason ? { reason } : {}),
      requestId: run.id,
      inputIds: run.rootInputIds,
      outputIds: run.outputIds,
    }))
  }

  if (logs.length === 0) {
    logs.push(makeExecutionLog({
      stage: 'storage',
      label: 'Runtime Trace',
      status: input.status,
      detail: input.topLevelError ?? '本轮没有产生可拆分的 planner/tool 记录。',
      durationMs: input.topLevelDurationMs,
    }))
  }

  return logs
}

function formatPassivePlannerDetail(response: unknown): string {
  if (!response || typeof response !== 'object') {
    return '私聊 planner 完成上下文选择。'
  }
  const plan = response as {
    source?: string
    replyIntent?: string
    reason?: string
    contextPlan?: {
      allowedSourceIds?: string[]
      suppressedSourceIds?: string[]
    }
    allowedSourceIds?: string[]
    suppressedSourceIds?: string[]
  }
  const allowed = plan.contextPlan?.allowedSourceIds ?? plan.allowedSourceIds ?? []
  const suppressed = plan.contextPlan?.suppressedSourceIds ?? plan.suppressedSourceIds ?? []
  return [
    plan.reason ?? '私聊 planner 完成上下文选择。',
    `intent=${plan.replyIntent ?? 'unknown'}`,
    `allowed=${allowed.join('/') || '无'}`,
    `suppressed=${suppressed.join('/') || '无'}`,
  ].join('；')
}

function findPassivePlannerAgenticStep(runs: AgenticRunTrace[]): AgenticRunTrace['steps'][number] | undefined {
  return runs
    .find((run) => run.kind === 'passive_reply')
    ?.steps.find((step) => step.label === 'Planner passive_reply')
}

function formatPassivePlannerAgenticStepDetail(step: AgenticRunTrace['steps'][number]): string {
  const metadata = isRecord(step.metadata) ? step.metadata : {}
  return [
    step.reason ?? '私聊 planner 完成上下文选择。',
    `source=${formatMetadataScalar(metadata.source)}`,
    `intent=${formatMetadataScalar(metadata.replyIntent)}`,
    `allowed=${formatMetadataList(metadata.allowedSourceIds)}`,
    `suppressed=${formatMetadataList(metadata.suppressedSourceIds)}`,
  ].join('；')
}

function formatMetadataScalar(value: unknown): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : 'unknown'
}

function formatMetadataList(value: unknown): string {
  return Array.isArray(value) && value.length > 0
    ? value.map((item) => String(item)).join('/')
    : '无'
}

function buildToolExecutionLog(
  decision: ActionDecisionLog,
  input: {
    status: MemoryLabActionResult['status']
    aiCalls: TracedAICall[]
    imageCalls: TracedImageCall[]
    topLevelDurationMs: number
    topLevelError?: string
  },
  heroineMessages: Message[],
): MemoryLabExecutionLog {
  if (decision.toolName === 'reply') {
    const replyCall = findAICall(input.aiCalls, 'reply')
    return makeExecutionLog({
      stage: 'tool',
      label: 'Tool reply',
      status: toExecutionStatus(replyCall?.status ?? input.status),
      detail: replyCall?.error ?? 'reply 工具被选中，进入 Replyer 生成可见文本。',
      durationMs: replyCall?.durationMs ?? input.topLevelDurationMs,
      toolName: 'reply',
      requestId: replyCall?.requestId,
      inputIds: decision.targetIds,
      outputIds: heroineMessages.map((message) => message.id),
    })
  }

  if (decision.toolName === 'continue_proactive_chat') {
    const replyCall = findAICall(input.aiCalls, 'reply')
    return makeExecutionLog({
      stage: 'tool',
      label: 'Tool continue_proactive_chat',
      status: toExecutionStatus(replyCall?.status ?? input.status),
      detail: replyCall?.error ?? 'continue_proactive_chat 工具被选中，进入 Replyer 生成主动会话回复。',
      durationMs: replyCall?.durationMs ?? input.topLevelDurationMs,
      toolName: 'continue_proactive_chat',
      requestId: replyCall?.requestId,
      inputIds: decision.targetIds,
      outputIds: heroineMessages.map((message) => message.id),
    })
  }

  if (decision.toolName === 'generate_image') {
    const imageCall = input.imageCalls[0]
    return makeExecutionLog({
      stage: 'tool',
      label: 'Tool generate_image',
      status: toExecutionStatus(imageCall?.status ?? input.status),
      detail: imageCall?.error ?? 'generate_image 工具使用上下文提示词和人设图生成图片。',
      durationMs: imageCall?.durationMs ?? 0,
      toolName: 'generate_image',
      requestId: imageCall?.requestId,
      inputIds: decision.targetIds,
      outputIds: imageCall?.response?.imageUrl ? [imageCall.response.imageUrl] : [],
    })
  }

  return makeExecutionLog({
    stage: 'tool',
    label: `Tool ${decision.toolName}`,
    status: input.status,
    detail: input.topLevelError ?? decision.reason,
    durationMs: 0,
    toolName: decision.toolName,
    inputIds: decision.targetIds,
  })
}

function makeExecutionLog(input: Omit<MemoryLabExecutionLog, 'id'>): MemoryLabExecutionLog {
  return {
    id: createId('execution_log'),
    ...input,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  }
}

function findAICall(calls: TracedAICall[], kind: TracedAICall['kind']): TracedAICall | undefined {
  return calls.find((call) => call.kind === kind)
}

function toExecutionStatus(status: 'pending' | 'ok' | 'error' | 'failed' | 'skipped'): MemoryLabExecutionLog['status'] {
  if (status === 'pending') {
    return 'pending'
  }
  if (status === 'ok') {
    return 'ok'
  }
  if (status === 'skipped') {
    return 'skipped'
  }
  return 'error'
}

function sumDurations(calls: Array<{ durationMs: number }>): number {
  return calls.reduce((total, call) => total + call.durationMs, 0)
}

function formatPresentationLogDetail(input: { ttsCalls: TracedTTSCall[]; diff: MemoryLabStorageDiff }): string {
  const latest = input.ttsCalls.at(-1)
  if (!latest) {
    return `表现层记录 ${input.diff.newPresentations.length} 条。`
  }
  const status = latest.response?.status ?? latest.status
  const provider = latest.provider ?? latest.response?.provider ?? 'unknown'
  return `TTS ${status} / ${provider}，表现层记录 ${input.diff.newPresentations.length} 条。`
}

function makeStep(input: Omit<MemoryLabTraceStep, 'id'>): MemoryLabTraceStep {
  return {
    id: createId('trace_step'),
    ...input,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  }
}

function extractReplyLayerTrace(aiCalls: TracedAICall[]): ReplyLayerTrace | undefined {
  const replyCall = [...aiCalls].reverse().find((call) => call.kind === 'reply')
  const messages = (replyCall?.request as { messages?: unknown } | undefined)?.messages
  if (!Array.isArray(messages)) {
    return undefined
  }
  for (const message of messages) {
    const content = (message as { content?: unknown }).content
    if (typeof content !== 'string') {
      continue
    }
    const parsed = parseJsonObject(content)
    if (parsed?.task === 'Reply as GalPet heroine using current local context') {
      return {
        action: 'reply',
        now: typeof parsed.now === 'string' ? parsed.now : undefined,
        persona: parsed.persona as ReplyLayerTrace['persona'],
        relationship: parsed.relationship as ReplyLayerTrace['relationship'],
        relationshipAttitude: isRecord(parsed.relationshipAttitude)
          ? parsed.relationshipAttitude as ReplyLayerTrace['relationshipAttitude']
          : {
              stage: 'stranger',
              mood: 'calm',
              replyBoundary: 'unknown legacy relationship attitude',
              proactiveBoundary: 'unknown legacy relationship attitude',
              addressStyle: 'unknown',
              allowedTopics: [],
              blockedTopics: [],
              tone: 'unknown',
              proactiveFrequency: 'rare',
              summary: 'unknown legacy relationship attitude',
            },
        oocGuards: Array.isArray(parsed.oocGuards) ? parsed.oocGuards as string[] : [],
        contextLayers: Array.isArray(parsed.contextLayers)
          ? parsed.contextLayers as ReplyLayerTrace['contextLayers']
          : [],
        characterBiography: Array.isArray(parsed.characterBiography)
          ? parsed.characterBiography as ReplyLayerTrace['characterBiography']
          : [],
        characterLore: Array.isArray(parsed.characterLore)
          ? parsed.characterLore as ReplyLayerTrace['characterLore']
          : [],
        userMemories: Array.isArray(parsed.memories) ? parsed.memories as ReplyLayerTrace['userMemories'] : [],
        userProfile: isRecord(parsed.userProfile)
          ? parsed.userProfile as ReplyLayerTrace['userProfile']
          : undefined,
        userSchedule: Array.isArray(parsed.userSchedule)
          ? parsed.userSchedule as ReplyLayerTrace['userSchedule']
          : [],
        storyArcs: Array.isArray(parsed.storyArcs) ? parsed.storyArcs as ReplyLayerTrace['storyArcs'] : [],
        environmentSignals: Array.isArray(parsed.environmentSignals)
          ? parsed.environmentSignals as ReplyLayerTrace['environmentSignals']
          : [],
        heroineLifeState: isRecord(parsed.heroineLifeState)
          ? parsed.heroineLifeState as ReplyLayerTrace['heroineLifeState']
          : undefined,
        dayEvents: Array.isArray(parsed.dayEvents) ? parsed.dayEvents as ReplyLayerTrace['dayEvents'] : [],
        recentMessages: [],
      }
    }
  }
  return undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseJsonObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(text) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : undefined
  } catch {
    return undefined
  }
}

function readTraceClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function getTraceDurationMs(start: number): number {
  return Math.max(0, Math.round(readTraceClock() - start))
}
