import type { AIClient } from '../ai/AIClient'
import type { AIReplyOutput } from '../ai/schemas'
import { toSafeErrorMessage } from '../domain/errorText'
import { createId } from '../domain/ids'
import {
  type ActionDecisionLog,
  createDefaultHeroinePersona,
  createDefaultRelationshipState,
  type CharacterLoreCandidate,
  type EnvironmentSignal,
  type FeedPost,
  type HerDayEvent,
  type HeroineLifeState,
  type HeroinePersona,
  type Memory,
  type Message,
  type PromptLog,
  type ProactiveCandidate,
  type ProactiveDecisionLog,
  type ProactiveOutboxItem,
  type ProactiveSession,
  type RelationshipState,
  type ReplyPresentation,
  type StoryArcState,
  type TouchGesture,
  type TouchHotspot,
  type TouchInputLog,
  type TouchReactionDeck,
  type TouchReactionOutcome,
  type TouchReactionPlan,
  type UserProfile,
  type UserScheduleItem,
} from '../domain/types'
import type { PresentationOrchestrator } from '../presentation/PresentationOrchestrator'
import type { StorageAdapter } from '../storage/StorageAdapter'
import { ActionDecisionCenter } from './ActionDecisionCenter'
import { AgenticTraceBuilder } from './AgenticTrace'
import { ContextBuilder } from './ContextBuilder'
import { FeedEngine } from './FeedEngine'
import { HerDayPlanner } from './HerDayPlanner'
import { HeroineLifeStateResolver } from './HeroineLifeStateResolver'
import { MemoryExtractor } from './MemoryExtractor'
import { PassiveReplyPlanner, type PassiveReplyPlan } from './PassiveReplyPlanner'
import { defaultRuntimePromptConfig, normalizeRuntimePromptConfig, type RuntimePromptConfig } from './PromptConfig'
import { ProactiveEngine, type ProactiveEngineResult, type QuietHours } from './ProactiveEngine'
import { ProactiveOutbox } from './ProactiveOutbox'
import { collectProactiveSourceEvents } from './ProactiveSources'
import { ProactiveSessionBuilder } from './ProactiveSessionBuilder'
import { RelationshipPolicy } from './RelationshipPolicy'
import { StateExtractionService } from './StateExtractionService'
import { StoryArcEngine } from './StoryArcEngine'

type LocalBrainOptions = {
  storage: StorageAdapter
  ai: AIClient
  presentation?: PresentationOrchestrator
  proactivePolicy?: ProactivePolicy
  persona?: HeroinePersona
  promptConfig?: Partial<RuntimePromptConfig>
  enableAIPassivePlanner?: boolean
  logPassivePlannerPrompt?: boolean
}

type ProactivePolicy = {
  quietHours?: QuietHours
  recentCandidateWindowMs?: number
}

type ReceiveUserMessageInput = {
  text: string
  now: string
}

type TouchInput = {
  deckId?: string
  hotspotId: string
  gesture: TouchGesture
  now: string
}

type TouchInputResult = {
  deck: TouchReactionDeck
  log: TouchInputLog
  reaction?: TouchReactionPlan
  message?: Message
  presentation?: ReplyPresentation
}

type TickInput = {
  now: string
}

export type ProactiveCandidatePoolPreparation = {
  status: 'ok' | 'skipped' | 'error'
  reason?: 'daily_pool_already_prepared' | 'ai_day_planning_failed'
  events: HerDayEvent[]
  dayEvents: HerDayEvent[]
  sourceEvents: HerDayEvent[]
  sourceRunIds: string[]
}

type OpenProactiveCandidateInput = {
  candidateId: string
  now: string
}

type OpenProactiveOutboxItemInput = {
  outboxItemId: string
  now: string
}

type DismissProactiveCandidateInput = {
  candidateId: string
  now: string
}

type DismissHerDayEventInput = {
  eventId: string
  now: string
}

type ForgetMemoryInput = {
  memoryId: string
}

type ChooseProactiveChoiceInput = {
  sessionId: string
  choiceId: string
  now: string
}

type ReceiveProactiveMessageInput = {
  sessionId: string
  text: string
  now: string
}

type EndProactiveSessionInput = {
  sessionId: string
  now: string
}

type PublishFeedFromEventInput = {
  eventId: string
  now: string
}

type LikeFeedPostInput = {
  feedPostId: string
  now: string
}

export class LocalBrain {
  private readonly storage: StorageAdapter
  private readonly ai: AIClient
  private readonly presentation: PresentationOrchestrator | undefined
  private readonly contextBuilder = new ContextBuilder()
  private readonly dayPlanner: HerDayPlanner
  private readonly feedEngine: FeedEngine
  private readonly proactiveSessionBuilder: ProactiveSessionBuilder
  private readonly memoryExtractor = new MemoryExtractor()
  private readonly stateExtraction = new StateExtractionService()
  private readonly proactiveEngine = new ProactiveEngine()
  private readonly proactiveOutbox = new ProactiveOutbox()
  private readonly actionDecisionCenter = new ActionDecisionCenter()
  private readonly passiveReplyPlanner: PassiveReplyPlanner
  private readonly relationshipPolicy = new RelationshipPolicy()
  private readonly storyArcEngine = new StoryArcEngine()
  private readonly heroineLifeStateResolver = new HeroineLifeStateResolver()
  private readonly persona: HeroinePersona
  private readonly promptConfig: RuntimePromptConfig
  private readonly enableAIPassivePlanner: boolean
  private readonly logPassivePlannerPrompt: boolean
  private readonly proactivePolicy: {
    quietHours: QuietHours
    recentCandidateWindowMs: number
  }

  constructor(options: LocalBrainOptions) {
    this.storage = options.storage
    this.ai = options.ai
    this.presentation = options.presentation
    this.persona = options.persona ?? createDefaultHeroinePersona()
    this.promptConfig = normalizeRuntimePromptConfig(options.promptConfig ?? defaultRuntimePromptConfig)
    this.enableAIPassivePlanner = Boolean(options.enableAIPassivePlanner)
    this.logPassivePlannerPrompt = Boolean(options.logPassivePlannerPrompt)
    this.passiveReplyPlanner = new PassiveReplyPlanner(this.ai, this.promptConfig)
    this.dayPlanner = new HerDayPlanner(this.ai, this.contextBuilder)
    this.feedEngine = new FeedEngine(this.ai)
    this.proactiveSessionBuilder = new ProactiveSessionBuilder(this.ai)
    this.proactivePolicy = {
      quietHours: options.proactivePolicy?.quietHours ?? { enabled: false },
      recentCandidateWindowMs: options.proactivePolicy?.recentCandidateWindowMs ?? defaultRecentCandidateWindowMs,
    }
  }

  async receiveUserMessage(input: ReceiveUserMessageInput): Promise<Message> {
    const text = normalizeUserInputText(input.text)
    const agenticTrace = new AgenticTraceBuilder('passive_reply', [], input.now)
    const userMessage: Message = {
      id: createId('msg'),
      role: 'user',
      source: 'chat',
      text,
      createdAt: input.now,
      origin: 'runtime_chat',
      originDetail: 'User passive chat input',
      createdBy: 'LocalBrain.receiveUserMessage',
    }
    await this.storage.messages.save(userMessage)
    agenticTrace.addStep({
      label: 'InputGate receiveUserMessage',
      stage: 'input_gate',
      status: 'ok',
      inputIds: [],
      outputIds: [userMessage.id],
      reason: 'normalized and stored user passive chat input',
    })

    const relationship = await this.ensureRelationship(input.now)
    const [history, storedMemories, dayEvents, userProfiles, userSchedule, storyArcs, environmentSignals, characterLoreCandidates] = await Promise.all([
      this.storage.messages.list(),
      this.storage.memories.list(),
      this.storage.herDayEvents.list(),
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
      this.storage.storyArcs.list(),
      this.storage.environmentSignals.list(),
      this.storage.characterLoreCandidates.list(),
    ])
    const passiveReplyDecision = this.actionDecisionCenter.decidePassiveReply({
      now: input.now,
      text,
      relationship,
      recentMessages: history,
      userMessageId: userMessage.id,
    })
    await this.saveActionDecision(passiveReplyDecision)
    agenticTrace.addStep({
      label: 'DecisionCenter passive_reply',
      stage: 'decision_center',
      status: passiveReplyDecision.action === 'wait' ? 'blocked' : 'ok',
      inputIds: [userMessage.id],
      outputIds: [passiveReplyDecision.id],
      reason: passiveReplyDecision.reason,
      metadata: { action: passiveReplyDecision.action, toolName: passiveReplyDecision.toolName },
    })
    if (passiveReplyDecision.action === 'wait' || passiveReplyDecision.action === 'send_image') {
      agenticTrace.setOutputs([userMessage.id, passiveReplyDecision.id])
      await this.saveAgenticTrace(agenticTrace.finish(input.now))
      return userMessage
    }

    let reply: AIReplyOutput
    const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
      now: input.now,
      dayEvents,
      relationship,
    })
    const userProfile = selectCurrentUserProfile(userProfiles)
    const plannerInput = {
      now: input.now,
      text,
      history,
      relationship,
      memories: storedMemories,
      dayEvents,
      userProfile,
      userSchedule,
      storyArcs,
      environmentSignals,
      heroineLifeState,
    }
    let passivePlan: PassiveReplyPlan
    const shouldRecordPlannerPrompt = this.logPassivePlannerPrompt && this.enableAIPassivePlanner
    const plannerPromptStart = shouldRecordPlannerPrompt ? startPromptLogTimer() : 0
    const plannerMessages = this.passiveReplyPlanner.buildMessages(plannerInput)
    try {
      passivePlan = this.enableAIPassivePlanner
        ? await this.passiveReplyPlanner.planWithAI(plannerInput)
        : this.passiveReplyPlanner.planLocally(plannerInput)
      if (shouldRecordPlannerPrompt) {
        await this.savePromptOk({
          kind: 'passive_planner',
          request: {
            source: 'chat',
            userMessageId: userMessage.id,
            systemPrompt: this.promptConfig.passivePlannerSystemPrompt,
            messages: plannerMessages,
            mode: this.enableAIPassivePlanner ? 'ai' : 'local_fallback',
          },
          response: passivePlan,
          now: input.now,
          durationMs: getPromptLogDurationMs(plannerPromptStart),
        })
      }
      agenticTrace.addStep({
        label: 'Planner passive_reply',
        stage: 'decision_center',
        status: 'ok',
        inputIds: [userMessage.id],
        outputIds: [],
        reason: passivePlan.reason,
        metadata: {
          source: passivePlan.source,
          action: passivePlan.action,
          replyIntent: passivePlan.replyIntent,
          allowedSourceIds: passivePlan.contextPlan.allowedSourceIds,
          suppressedSourceIds: passivePlan.contextPlan.suppressedSourceIds,
          replyGuidance: passivePlan.replyGuidance,
        },
      })
    } catch (error) {
      if (shouldRecordPlannerPrompt) {
        await this.savePromptError({
          kind: 'passive_planner',
          request: {
            source: 'chat',
            userMessageId: userMessage.id,
            systemPrompt: this.promptConfig.passivePlannerSystemPrompt,
            messages: plannerMessages,
            mode: this.enableAIPassivePlanner ? 'ai' : 'local_fallback',
          },
          error,
          now: input.now,
          durationMs: getPromptLogDurationMs(plannerPromptStart),
        })
      }
      passivePlan = this.passiveReplyPlanner.planLocally(plannerInput, toSafeErrorMessage(error))
      agenticTrace.addStep({
        label: 'Planner passive_reply',
        stage: 'decision_center',
        status: 'ok',
        inputIds: [userMessage.id],
        outputIds: [],
        reason: passivePlan.reason,
        error: toSafeErrorMessage(error),
        metadata: {
          source: passivePlan.source,
          action: passivePlan.action,
          replyIntent: passivePlan.replyIntent,
          allowedSourceIds: passivePlan.contextPlan.allowedSourceIds,
          suppressedSourceIds: passivePlan.contextPlan.suppressedSourceIds,
          replyGuidance: passivePlan.replyGuidance,
        },
      })
    }
    const replyPromptStart = startPromptLogTimer()
    const replyPromptRequest = {
      source: 'chat',
      userMessageId: userMessage.id,
      messageCount: history.length,
      memoryCount: storedMemories.length,
      dayEventCount: dayEvents.length,
      passivePlan,
    }
    try {
      reply = await this.ai.generateReply({
        systemPrompt: this.promptConfig.replySystemPrompt,
        messages: this.contextBuilder.buildReplyMessages(history, relationship, {
          now: input.now,
          memories: storedMemories,
          dayEvents,
          persona: this.persona,
          userProfile,
          userSchedule,
          storyArcs,
          environmentSignals,
          heroineLifeState,
          characterLoreCandidates,
          plannerPlan: passivePlan,
          replyStylePrompt: this.promptConfig.replyStylePrompt,
        }),
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'reply',
        request: replyPromptRequest,
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(replyPromptStart),
      })
      agenticTrace.addStep({
        label: 'Replyer generateReply',
        stage: 'reply',
        status: 'error',
        inputIds: [userMessage.id],
        outputIds: [],
        reason: 'AI reply generation failed',
        error: toSafeErrorMessage(error),
      })
      const fallback = await this.saveHeroineMessageWithPresentation({
        source: 'chat',
        text: fallbackReplyText,
        now: input.now,
        presentation: {
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      })
      agenticTrace.setOutputs([fallback.id])
      await this.saveAgenticTrace(agenticTrace.finish(input.now))
      return fallback
    }

    await this.savePromptOk({
      kind: 'reply',
      request: replyPromptRequest,
      response: reply,
      now: input.now,
      durationMs: getPromptLogDurationMs(replyPromptStart),
    })
    agenticTrace.addStep({
      label: 'Replyer generateReply',
      stage: 'reply',
      status: 'ok',
      inputIds: [userMessage.id],
      outputIds: [],
      reason: 'AI reply generated structured response',
    })

    const nextRelationship = this.relationshipPolicy.applySuggestedDelta(
      relationship,
      reply.relationshipDeltaSuggestion,
    )
    await this.storage.relationship.save({ ...nextRelationship, updatedAt: input.now })

    const displaySegments = getReplyDisplaySegments(reply)
    const voiceText = getReplyVoiceText(reply, reply.text)
    const heroineMessage: Message = {
      id: createId('msg'),
      role: 'heroine',
      source: 'chat',
      text: reply.text,
      displaySegments,
      createdAt: input.now,
      origin: 'runtime_chat',
      originDetail: 'AI passive reply',
      createdBy: 'LocalBrain.receiveUserMessage',
    }

    if (this.presentation) {
      const presentation = await this.presentation.prepare({
        messageId: heroineMessage.id,
        text: reply.text,
        voiceText,
        emotion: reply.emotion,
        voiceStyle: reply.voiceStyle,
        motionHint: reply.motionHint,
      })
      await this.storage.replyPresentations.save(presentation)
      heroineMessage.presentationId = presentation.id
    }

    await this.storage.messages.save(heroineMessage)
    await this.saveHeroineLifeInteraction({
      now: input.now,
      dayEvents,
      relationship: nextRelationship,
      messageIds: [userMessage.id, heroineMessage.id],
      transitionReason: 'user_interaction',
    })
    const memories = await this.extractAndSaveMemories({
      reply,
      evidenceMessages: [userMessage, heroineMessage],
      now: input.now,
    })
    agenticTrace.addStep({
      label: 'StateExtraction passive_reply',
      stage: 'state_extraction',
      status: 'ok',
      inputIds: [userMessage.id, heroineMessage.id],
      outputIds: memories.map((memory) => memory.id),
      reason: `state extraction saved ${memories.length} memories`,
    })
    if (memories.length > 0) {
      heroineMessage.relatedMemoryIds = memories.map((memory) => memory.id)
      await this.storage.messages.save(heroineMessage)
    }
    await this.extractAndSaveCharacterLoreCandidates({
      reply,
      heroineMessage,
      now: input.now,
    })
    agenticTrace.setOutputs([heroineMessage.id, ...memories.map((memory) => memory.id)])
    await this.saveAgenticTrace(agenticTrace.finish(input.now))

    return heroineMessage
  }

  async prepareTouchReactionDeck(input: { now: string }): Promise<TouchReactionDeck> {
    const relationship = await this.ensureRelationship(input.now)
    const dayEvents = await this.storage.herDayEvents.list()
    const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
      now: input.now,
      dayEvents,
      relationship,
    })
    const deck = buildTouchReactionDeck({
      now: input.now,
      relationship,
      heroineLifeState,
    })
    await this.storage.touchReactionDecks.save(deck)
    return deck
  }

  async receiveTouchInput(input: TouchInput): Promise<TouchInputResult> {
    const relationship = await this.ensureRelationship(input.now)
    const deck = await this.loadOrPrepareTouchDeck(input)
    const heroineLifeState = await this.storage.heroineLifeStates.get(deck.basedOnLifeStateId)
      ?? await this.resolveAndSaveHeroineLifeState({
        now: input.now,
        dayEvents: await this.storage.herDayEvents.list(),
        relationship,
      })
    const recentTouchLogs = await this.storage.touchInputLogs.list()
    const decision = decideTouchReaction({
      deck,
      relationship,
      heroineLifeState,
      recentTouchLogs,
      now: input.now,
      hotspotId: input.hotspotId,
      gesture: input.gesture,
    })
    let message: Message | undefined
    let presentation: ReplyPresentation | undefined
    if (decision.responseText) {
      message = await this.saveHeroineMessageWithPresentation({
        source: 'touch',
        text: decision.responseText,
        displaySegments: getTouchDisplaySegments(decision.responseText, decision.reaction),
        voiceText: getTouchVoiceText(decision.responseText, decision.reaction),
        now: input.now,
        relatedMemoryIds: decision.reaction?.contextIds,
        presentation: {
          emotion: decision.reaction?.expression ?? (decision.outcome === 'boundary' ? 'shy' : 'neutral'),
          voiceStyle: decision.reaction?.voiceStyle ?? 'soft',
          motionHint: decision.reaction?.motionHint ?? 'soft_talk',
        },
      })
      if (message.presentationId) {
        presentation = await this.storage.replyPresentations.get(message.presentationId)
      }
    }

    const log: TouchInputLog = {
      id: createId('touch_log'),
      deckId: deck.id,
      hotspotId: input.hotspotId,
      gesture: input.gesture,
      outcome: decision.outcome,
      reason: decision.reason,
      relationshipStage: relationship.stage,
      lifeStateId: heroineLifeState.id,
      ...(decision.reaction ? { reactionPlanId: decision.reaction.id } : {}),
      ...(message ? { messageId: message.id } : {}),
      ...(presentation ? { presentationId: presentation.id } : {}),
      hapticPattern: decision.hapticPattern,
      createdAt: input.now,
      origin: 'runtime_chat',
      originDetail: 'Realtime touch input resolved against prebuilt reaction deck',
      createdBy: 'LocalBrain.receiveTouchInput',
    }
    await this.storage.touchInputLogs.save(log)
    await this.saveActionDecision(this.actionDecisionCenter.decideTouchInput({
      now: input.now,
      deckId: deck.id,
      hotspotId: input.hotspotId,
      gesture: input.gesture,
      outcome: decision.outcome,
      reason: decision.reason,
      targetIds: [
        deck.id,
        heroineLifeState.id,
        ...(decision.reaction ? [decision.reaction.id] : []),
        ...(message ? [message.id] : []),
      ],
    }))
    await this.applyTouchRelationshipSignals({
      now: input.now,
      log,
      reaction: decision.reaction,
      outcome: decision.outcome,
      relationship,
    })
    return {
      deck,
      log,
      ...(decision.reaction ? { reaction: decision.reaction } : {}),
      ...(message ? { message } : {}),
      ...(presentation ? { presentation } : {}),
    }
  }

  async tick(input: TickInput): Promise<ProactiveEngineResult> {
    const agenticTrace = new AgenticTraceBuilder('proactive_tick', [], input.now)
    await this.maintainTemporalState(input.now)
    agenticTrace.addStep({
      label: 'Temporal Maintenance',
      stage: 'state_writeback',
      status: 'ok',
      inputIds: [],
      outputIds: [],
      reason: 'expired events/candidates/sessions were maintained before proactive tick',
    })

    const relationship = await this.ensureRelationship(input.now)
    const [memories, recentMessages, userProfiles, userSchedule, storyArcs, environmentSignals, characterLoreCandidates] = await Promise.all([
      this.storage.memories.list(),
      this.storage.messages.list(),
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
      this.storage.storyArcs.list(),
      this.storage.environmentSignals.list(),
      this.storage.characterLoreCandidates.list(),
    ])
    const storyDecisions = this.storyArcEngine.evaluate({
      now: input.now,
      relationship,
      storyArcs,
      memories,
      recentMessages,
    })
    const effectiveStoryArcs = this.storyArcEngine.applyDecisions(storyArcs, storyDecisions, input.now)
    await Promise.all(effectiveStoryArcs.map((story) => this.storage.storyArcs.save(story)))
    agenticTrace.addStep({
      label: 'StoryArcEngine evaluate',
      stage: 'decision_center',
      status: 'ok',
      inputIds: storyArcs.map((story) => story.id),
      outputIds: storyDecisions.map((decision) => decision.storyArcId),
      reason: 'story arcs evaluated before proactive source collection',
      metadata: { decisions: storyDecisions },
    })
    const storedEventsBeforePlanSave = await this.storage.herDayEvents.list()
    const dayEventPool = await this.planOrReuseDayEvents({
      now: input.now,
      relationship,
      memories,
      recentMessages,
      userProfile: selectCurrentUserProfile(userProfiles),
      userSchedule,
      storyArcs: effectiveStoryArcs,
      environmentSignals,
      characterLoreCandidates,
      storedEventsBeforePlanSave,
    })
    if (!dayEventPool) {
      await this.saveProactiveDecision({
        result: {
          candidates: [],
          reason: 'ai_day_planning_failed',
        },
        now: input.now,
      })
      await this.saveActionDecision(this.actionDecisionCenter.decideProactiveTick({
        now: input.now,
        result: {
          candidates: [],
          reason: 'ai_day_planning_failed',
        },
      }))
      const failedResult: ProactiveEngineResult = {
        candidates: [],
        reason: 'ai_day_planning_failed',
      }
      agenticTrace.addStep({
        label: 'HerDayPlanner',
        stage: 'tool_execution',
        status: 'error',
        inputIds: [],
        outputIds: [],
        reason: 'AI day planning failed',
      })
      agenticTrace.setOutputs([])
      await this.saveAgenticTrace(agenticTrace.finish(input.now))
      return failedResult
    }
    agenticTrace.addStep({
      label: 'HerDayPlanner',
      stage: 'tool_execution',
      status: 'ok',
      inputIds: [],
      outputIds: dayEventPool.map((event) => event.id),
      reason: 'planned or reused her day events',
    })

    const existingPreparation = await this.findSameDayPreparedPool(input.now)
    const prebuiltSourceEvents = selectPrebuiltSourceEvents(storedEventsBeforePlanSave, input.now)
    const shouldReusePreparedSourcePool = Boolean(existingPreparation)
    const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
      now: input.now,
      dayEvents: dayEventPool,
      relationship,
    })
    const sourceEvents = shouldReusePreparedSourcePool
      ? prebuiltSourceEvents
      : await this.collectAndSaveProactiveSourceEvents({
          now: input.now,
          relationship,
          memories,
          recentMessages,
          userProfile: selectCurrentUserProfile(userProfiles),
          userSchedule,
          storyArcs: effectiveStoryArcs,
          environmentSignals,
          heroineLifeState,
        })
    agenticTrace.addStep({
      label: 'Proactive Source Collector',
      stage: 'tool_execution',
      status: shouldReusePreparedSourcePool ? 'skipped' : 'ok',
      inputIds: prebuiltSourceEvents.flatMap((event) => event.memoryAnchors),
      outputIds: sourceEvents.map((event) => event.id),
      reason: shouldReusePreparedSourcePool
        ? 'reused_prebuilt_pool'
        : `collected ${sourceEvents.length} proactive source events`,
    })
    const proactiveEventPool = mergeDayEventPool(dayEventPool, sourceEvents, input.now)

    const existingCandidates = await this.storage.proactiveCandidates.list()
    const recentCandidateCount = countRecentCandidates(
      existingCandidates,
      input.now,
      this.proactivePolicy.recentCandidateWindowMs,
    )
    const recentIgnoredCount = countRecentIgnoredCandidates(
      existingCandidates,
      input.now,
      this.proactivePolicy.recentCandidateWindowMs,
    )
    const recentlyDismissedEventIds = collectRecentlyDismissedEventIds(
      existingCandidates,
      input.now,
      this.proactivePolicy.recentCandidateWindowMs,
    )
    const recentlyCompletedEventIds = collectRecentlyCompletedEventIds(
      existingCandidates,
      input.now,
      this.proactivePolicy.recentCandidateWindowMs,
    )
    const result = this.proactiveEngine.evaluate({
      now: input.now,
      events: proactiveEventPool,
      relationship,
      recentCandidateCount,
      recentIgnoredCount,
      recentlyDismissedEventIds,
      recentlyCompletedEventIds,
      quietHours: this.proactivePolicy.quietHours,
      userProfile: selectCurrentUserProfile(userProfiles),
      userSchedule,
      heroineLifeState,
    })
    agenticTrace.addStep({
      label: 'ProactiveEngine evaluate',
      stage: 'decision_center',
      status: result.reason === 'candidate_ready' ? 'ok' : 'blocked',
      inputIds: proactiveEventPool.map((event) => event.id),
      outputIds: result.candidates.map((candidate) => candidate.id),
      reason: result.reason,
      metadata: { diagnostics: result.diagnostics },
    })

    const candidates = [...result.candidates]
    if (result.bestCandidate) {
      const reusableVisibleCandidate = findReusableVisibleCandidate(existingCandidates, result.bestCandidate)
      if (reusableVisibleCandidate) {
        const reusedCandidate: ProactiveCandidate = {
          ...result.bestCandidate,
          id: reusableVisibleCandidate.id,
          teaser: reusableVisibleCandidate.teaser,
          status: reusableVisibleCandidate.status,
          createdAt: reusableVisibleCandidate.createdAt,
          completedAt: reusableVisibleCandidate.completedAt,
          dismissedAt: reusableVisibleCandidate.dismissedAt,
          expiredAt: reusableVisibleCandidate.expiredAt,
        }
        candidates[0] = reusedCandidate
      } else {
        const teaserPromptStart = startPromptLogTimer()
        try {
          const teaser = await this.ai.generateProactiveTeaser({
            systemPrompt: proactiveTeaserSystemPrompt,
            messages: [
              {
                role: 'user',
                content: JSON.stringify({
                  candidate: result.bestCandidate,
                  event: proactiveEventPool.find((event) => event.id === result.bestCandidate?.eventId),
                  relationship,
                }),
              },
            ],
          })
          await this.savePromptOk({
            kind: 'proactive_teaser',
            request: { candidateId: result.bestCandidate.id },
            response: teaser,
            now: input.now,
            durationMs: getPromptLogDurationMs(teaserPromptStart),
          })

          const shownCandidate = {
            ...result.bestCandidate,
            teaser: teaser.teaser,
            status: 'shown' as const,
          }
          candidates[0] = shownCandidate
        } catch (error) {
          await this.savePromptError({
            kind: 'proactive_teaser',
            request: { candidateId: result.bestCandidate.id },
            error,
            now: input.now,
            durationMs: getPromptLogDurationMs(teaserPromptStart),
          })
        }
      }
    }

    await Promise.all(candidates.map((candidate) => this.storage.proactiveCandidates.save(candidate)))
    const outboxItem = finalShownCandidate(candidates)
      ? await this.saveOutboxForCandidate(finalShownCandidate(candidates)!, input.now)
      : undefined

    const finalResult = {
      ...result,
      candidates,
      bestCandidate: candidates[0],
    }
    await this.saveProactiveDecision({ result: finalResult, now: input.now })
    const alreadyShownTeaser = finalResult.bestCandidate
      ? await this.hasShownProactiveTeaserAction(finalResult.bestCandidate)
      : false
    await this.saveActionDecision(this.actionDecisionCenter.decideProactiveTick({
      now: input.now,
      result: finalResult,
      alreadyShownTeaser,
    }))
    if (outboxItem) {
      agenticTrace.addStep({
        label: 'ProactiveOutbox write',
        stage: 'outbox',
        status: 'ok',
        inputIds: [outboxItem.candidateId],
        outputIds: [outboxItem.id],
        reason: 'stored proactive outbox item for backend delivery',
      })
    }
    agenticTrace.setOutputs([
      ...finalResult.candidates.map((candidate) => candidate.id),
      ...(outboxItem ? [outboxItem.id] : []),
    ])
    await this.saveAgenticTrace(agenticTrace.finish(input.now))

    return finalResult
  }

  async prepareProactiveCandidatePool(input: TickInput): Promise<ProactiveCandidatePoolPreparation> {
    const agenticTrace = new AgenticTraceBuilder('proactive_prepare', [], input.now)
    const existingPreparation = await this.findSameDayPreparedPool(input.now)
    if (existingPreparation) {
      agenticTrace.addStep({
        label: 'Daily proactive planning gate',
        stage: 'input_gate',
        status: 'skipped',
        inputIds: [existingPreparation.id],
        outputIds: existingPreparation.outputIds,
        reason: 'daily_pool_already_prepared',
      })
      agenticTrace.setOutputs(existingPreparation.outputIds)
      await this.saveAgenticTrace(agenticTrace.finish(input.now))
      const existingEvents = await this.storage.herDayEvents.list()
      const events = existingEvents
        .filter(isLiveDayEvent)
        .filter((event) => overlapsPlanningDay(event, input.now))
      const sourceEvents = events.filter(isProactiveSourceEvent)
      return {
        status: 'skipped',
        reason: 'daily_pool_already_prepared',
        events,
        dayEvents: events.filter((event) => !isProactiveSourceEvent(event)),
        sourceEvents,
        sourceRunIds: uniqueStrings(sourceEvents.map((event) => event.sourceRunId).filter(Boolean) as string[]),
      }
    }

    await this.maintainTemporalState(input.now)
    agenticTrace.addStep({
      label: 'Temporal Maintenance',
      stage: 'state_writeback',
      status: 'ok',
      inputIds: [],
      outputIds: [],
      reason: 'expired events/candidates/sessions were maintained before proactive pool preparation',
    })

    const relationship = await this.ensureRelationship(input.now)
    const [memories, recentMessages, userProfiles, userSchedule, storyArcs, environmentSignals, characterLoreCandidates] = await Promise.all([
      this.storage.memories.list(),
      this.storage.messages.list(),
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
      this.storage.storyArcs.list(),
      this.storage.environmentSignals.list(),
      this.storage.characterLoreCandidates.list(),
    ])
    const storyDecisions = this.storyArcEngine.evaluate({
      now: input.now,
      relationship,
      storyArcs,
      memories,
      recentMessages,
    })
    const effectiveStoryArcs = this.storyArcEngine.applyDecisions(storyArcs, storyDecisions, input.now)
    await Promise.all(effectiveStoryArcs.map((story) => this.storage.storyArcs.save(story)))
    agenticTrace.addStep({
      label: 'StoryArcEngine evaluate',
      stage: 'decision_center',
      status: 'ok',
      inputIds: storyArcs.map((story) => story.id),
      outputIds: storyDecisions.map((decision) => decision.storyArcId),
      reason: 'story arcs evaluated before proactive pool preparation',
      metadata: { decisions: storyDecisions },
    })

    const storedEventsBeforePlanSave = await this.storage.herDayEvents.list()
    const dayEvents = await this.planOrReuseDayEvents({
      now: input.now,
      relationship,
      memories,
      recentMessages,
      userProfile: selectCurrentUserProfile(userProfiles),
      userSchedule,
      storyArcs: effectiveStoryArcs,
      environmentSignals,
      characterLoreCandidates,
      storedEventsBeforePlanSave,
    })
    if (!dayEvents) {
      const failedResult: ProactiveEngineResult = {
        candidates: [],
        reason: 'ai_day_planning_failed',
      }
      await this.saveProactiveDecision({
        result: failedResult,
        now: input.now,
      })
      await this.saveActionDecision(this.actionDecisionCenter.decideProactiveTick({
        now: input.now,
        result: failedResult,
      }))
      agenticTrace.addStep({
        label: 'HerDayPlanner',
        stage: 'tool_execution',
        status: 'error',
        inputIds: [],
        outputIds: [],
        reason: 'AI day planning failed',
      })
      agenticTrace.setOutputs([])
      await this.saveAgenticTrace(agenticTrace.finish(input.now))
      return {
        status: 'error',
        reason: 'ai_day_planning_failed',
        events: [],
        dayEvents: [],
        sourceEvents: [],
        sourceRunIds: [],
      }
    }
    agenticTrace.addStep({
      label: 'HerDayPlanner',
      stage: 'tool_execution',
      status: 'ok',
      inputIds: [],
      outputIds: dayEvents.map((event) => event.id),
      reason: 'planned or reused her day events for proactive pool',
    })

    const sourceRunsBefore = await this.storage.proactiveSourceRuns.list()
    const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
      now: input.now,
      dayEvents,
      relationship,
    })
    const sourceEvents = await this.collectAndSaveProactiveSourceEvents({
      now: input.now,
      relationship,
      memories,
      recentMessages,
      userProfile: selectCurrentUserProfile(userProfiles),
      userSchedule,
      storyArcs: effectiveStoryArcs,
      environmentSignals,
      heroineLifeState,
    })
    const sourceRunsAfter = await this.storage.proactiveSourceRuns.list()
    const newSourceRuns = sourceRunsAfter.filter((run) => !sourceRunsBefore.some((before) => before.id === run.id))
    agenticTrace.addStep({
      label: 'Proactive Source Collector',
      stage: 'tool_execution',
      status: 'ok',
      inputIds: newSourceRuns.flatMap((run) => run.inputIds),
      outputIds: sourceEvents.map((event) => event.id),
      reason: `prebuilt ${sourceEvents.length} proactive source events`,
      metadata: { sourceRunIds: newSourceRuns.map((run) => run.id) },
    })

    const events = mergeDayEventPool(dayEvents, sourceEvents, input.now)
    agenticTrace.setOutputs(events.map((event) => event.id))
    await this.saveAgenticTrace(agenticTrace.finish(input.now))
    return {
      status: 'ok',
      events,
      dayEvents,
      sourceEvents,
      sourceRunIds: newSourceRuns.map((run) => run.id),
    }
  }

  async planHerDay(input: TickInput): Promise<HerDayEvent[] | undefined> {
    await this.maintainTemporalState(input.now)

    const relationship = await this.ensureRelationship(input.now)
    const [memories, recentMessages, userProfiles, userSchedule, storyArcs, environmentSignals, characterLoreCandidates] = await Promise.all([
      this.storage.memories.list(),
      this.storage.messages.list(),
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
      this.storage.storyArcs.list(),
      this.storage.environmentSignals.list(),
      this.storage.characterLoreCandidates.list(),
    ])
    const storedEventsBeforePlanSave = await this.storage.herDayEvents.list()
    return this.planOrReuseDayEvents({
      now: input.now,
      relationship,
      memories,
      recentMessages,
      userProfile: selectCurrentUserProfile(userProfiles),
      userSchedule,
      storyArcs,
      environmentSignals,
      characterLoreCandidates,
      storedEventsBeforePlanSave,
    })
  }

  async openProactiveCandidate(input: OpenProactiveCandidateInput): Promise<ProactiveSession> {
    const agenticTrace = new AgenticTraceBuilder('proactive_open', [input.candidateId], input.now)
    const candidate = await this.storage.proactiveCandidates.get(input.candidateId)
    if (!candidate) {
      throw new Error(`Proactive candidate not found: ${input.candidateId}`)
    }
    assertProactiveCandidateCanOpen(candidate)

    const event = await this.storage.herDayEvents.get(candidate.eventId)
    if (!event) {
      await this.expireProactiveCandidateForMissingEvent({
        candidate,
        now: input.now,
      })
      throw new Error(`Proactive candidate event is not openable: ${candidate.id}`)
    }
    if (isTerminalDayEvent(event)) {
      const existingActiveSession = await this.findActiveProactiveSession(candidate.id)
      if (existingActiveSession) {
        await this.terminateProactiveSessionForTerminalEvent({
          session: existingActiveSession,
          event,
          now: input.now,
        })
      } else {
        await this.storage.proactiveCandidates.save(
          terminalizeCandidateForTerminalEvent(candidate, event, input.now),
        )
      }
      throw new Error(`Proactive candidate event is not openable: ${candidate.id}`)
    }

    const existingActiveSession = await this.findActiveProactiveSession(candidate.id)
    if (existingActiveSession) {
      if (candidate.status !== 'opened') {
        await this.storage.proactiveCandidates.save({ ...candidate, status: 'opened' })
      }
      return existingActiveSession
    }
    if (candidate.status === 'opened') {
      throw new Error(`Proactive candidate is not openable: ${candidate.id}`)
    }

    const relationship = await this.ensureRelationship(input.now)
    let generated: Awaited<ReturnType<AIClient['generateProactiveSession']>>
    const sessionPromptStart = startPromptLogTimer()
    try {
      const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
        now: input.now,
        dayEvents: [event],
        relationship,
      })
      generated = await this.proactiveSessionBuilder.build({
        candidate,
        event,
        relationship,
        persona: this.persona,
        heroineLifeState,
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'proactive_session',
        request: { candidateId: candidate.id, eventId: event.id },
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(sessionPromptStart),
      })
      throw error
    }

    await this.savePromptOk({
      kind: 'proactive_session',
      request: { candidateId: candidate.id, eventId: event.id },
      response: generated,
      now: input.now,
      durationMs: getPromptLogDurationMs(sessionPromptStart),
    })

    const openingMessages: Message[] = []
    for (const line of generated.openingMessages) {
      const message = await this.saveHeroineMessageWithPresentation({
        source: 'proactive',
        text: line.text,
        now: input.now,
        relatedEventId: event.id,
        relatedMemoryIds: event.memoryAnchors,
        presentation: {
          emotion: line.emotion,
          voiceStyle: line.voiceStyle,
          motionHint: line.motionHint,
        },
      })
      openingMessages.push(message)
    }
    await this.saveHeroineLifeInteraction({
      now: input.now,
      dayEvents: [event],
      relationship,
      messageIds: openingMessages.map((message) => message.id),
      transitionReason: 'proactive_interaction',
    })

    const session: ProactiveSession = {
      id: createId('session'),
      candidateId: candidate.id,
      eventId: event.id,
      status: 'active',
      openingMessages,
      choices: generated.choices,
      media: mergeEventMediaIntents(generated.media, event),
      expressionHints: generated.expressionHints,
      voiceStyleHints: generated.voiceStyleHints,
      createdAt: input.now,
    }

    await this.storage.proactiveSessions.save(session)
    await this.storage.proactiveCandidates.save({ ...candidate, status: 'opened' })
    await this.markOutboxOpenedForCandidate(candidate.id, input.now)
    await this.saveActionDecision(this.actionDecisionCenter.decideProactiveOpen({
      now: input.now,
      candidate: { ...candidate, status: 'opened' },
      eventId: event.id,
    }))
    agenticTrace.addStep({
      label: 'Proactive Session Builder',
      stage: 'session',
      status: 'ok',
      inputIds: [candidate.id, event.id],
      outputIds: [session.id, ...openingMessages.map((message) => message.id)],
      reason: 'opened proactive candidate into active session',
    })
    agenticTrace.setOutputs([session.id, ...openingMessages.map((message) => message.id)])
    await this.saveAgenticTrace(agenticTrace.finish(input.now))

    return session
  }

  async openProactiveOutboxItem(input: OpenProactiveOutboxItemInput): Promise<ProactiveSession> {
    const outboxItem = await this.storage.proactiveOutboxItems.get(input.outboxItemId)
    if (!outboxItem) {
      throw new Error(`Proactive outbox item not found: ${input.outboxItemId}`)
    }
    if (outboxItem.deliveryStatus === 'expired' || outboxItem.deliveryStatus === 'failed') {
      throw new Error(`Proactive outbox item is not openable: ${input.outboxItemId}`)
    }
    await this.storage.proactiveOutboxItems.save(this.proactiveOutbox.markShown(outboxItem, input.now))
    return this.openProactiveCandidate({
      candidateId: outboxItem.candidateId,
      now: input.now,
    })
  }

  async dismissProactiveCandidate(input: DismissProactiveCandidateInput): Promise<ProactiveCandidate> {
    const candidate = await this.storage.proactiveCandidates.get(input.candidateId)
    if (!candidate) {
      throw new Error(`Proactive candidate not found: ${input.candidateId}`)
    }
    if (!canDismissProactiveCandidate(candidate)) {
      return candidate
    }

    const event = await this.storage.herDayEvents.get(candidate.eventId)
    if (!event) {
      return this.expireProactiveCandidateForMissingEvent({
        candidate,
        now: input.now,
      })
    }
    if (isTerminalDayEvent(event)) {
      const terminalCandidate = terminalizeCandidateForTerminalEvent(candidate, event, input.now)
      await this.storage.proactiveCandidates.save(terminalCandidate)
      return terminalCandidate
    }

    const dismissedCandidate: ProactiveCandidate = {
      ...candidate,
      status: 'dismissed',
      dismissedAt: input.now,
    }
    await Promise.all([
      this.storage.proactiveCandidates.save(dismissedCandidate),
      this.markOutboxIgnoredForCandidate(candidate.id, input.now),
      this.saveHeroineLifeIgnored({
        now: input.now,
        event,
        candidate: dismissedCandidate,
      }),
    ])
    return dismissedCandidate
  }

  async dismissHerDayEvent(input: DismissHerDayEventInput): Promise<HerDayEvent> {
    const event = await this.storage.herDayEvents.get(input.eventId)
    if (!event) {
      throw new Error(`HerDayEvent not found: ${input.eventId}`)
    }
    if (isTerminalDayEvent(event)) {
      await this.terminalizeProactiveStateForTerminalEvent({
        event,
        now: input.now,
      })
      return event
    }

    const dismissedEvent: HerDayEvent = {
      ...event,
      status: 'dismissed',
    }
    await this.storage.herDayEvents.save(dismissedEvent)
    await this.terminalizeProactiveStateForTerminalEvent({
      event: dismissedEvent,
      now: input.now,
    })

    return dismissedEvent
  }

  private async terminalizeProactiveStateForTerminalEvent(input: {
    event: HerDayEvent
    now: string
  }): Promise<void> {
    const [candidates, sessions] = await Promise.all([
      this.storage.proactiveCandidates.list(),
      this.storage.proactiveSessions.list(),
    ])
    const activeSessions = sessions
      .filter((session) => session.eventId === input.event.id)
      .filter(isProactiveSessionActive)
    const activeSessionCandidateIds = new Set(activeSessions.map((session) => session.candidateId))

    await Promise.all(
      [
        ...candidates
          .filter((candidate) => candidate.eventId === input.event.id)
          .filter((candidate) => !activeSessionCandidateIds.has(candidate.id))
          .filter((candidate) => !isTerminalNonCompletionCandidate(candidate))
          .map((candidate) =>
            this.storage.proactiveCandidates.save(
              terminalizeCandidateForTerminalEvent(candidate, input.event, input.now),
            ),
          ),
        ...activeSessions
          .map((session) => this.terminateProactiveSessionForTerminalEvent({
            session,
            event: input.event,
            now: input.now,
          })),
      ],
    )
  }

  async forgetMemory(input: ForgetMemoryInput): Promise<void> {
    const [messages, dayEvents, sessions] = await Promise.all([
      this.storage.messages.list(),
      this.storage.herDayEvents.list(),
      this.storage.proactiveSessions.list(),
    ])

    await Promise.all([
      this.storage.memories.delete(input.memoryId),
      ...messages
        .filter((message) => message.relatedMemoryIds?.includes(input.memoryId))
        .map((message) =>
          this.storage.messages.save({
            ...message,
            relatedMemoryIds: message.relatedMemoryIds?.filter((id) => id !== input.memoryId),
          }),
        ),
      ...dayEvents
        .filter((event) => event.memoryAnchors.includes(input.memoryId))
        .map((event) =>
          this.storage.herDayEvents.save({
            ...event,
            memoryAnchors: event.memoryAnchors.filter((id) => id !== input.memoryId),
          }),
        ),
      ...sessions
        .filter((session) =>
          session.openingMessages.some((message) => message.relatedMemoryIds?.includes(input.memoryId)),
        )
        .map((session) =>
          this.storage.proactiveSessions.save({
            ...session,
            openingMessages: session.openingMessages.map((message) => ({
              ...message,
              relatedMemoryIds: message.relatedMemoryIds?.filter((id) => id !== input.memoryId),
            })),
          }),
        ),
    ])
  }

  private async terminateProactiveSessionForTerminalEvent(input: {
    session: ProactiveSession
    event: HerDayEvent
    now: string
  }): Promise<ProactiveSession> {
    const endedSession: ProactiveSession = {
      ...input.session,
      status: 'ended',
      endedAt: input.session.endedAt ?? input.now,
    }
    await this.storage.proactiveSessions.save(endedSession)

    const candidate = await this.storage.proactiveCandidates.get(input.session.candidateId)
    if (candidate && !isTerminalNonCompletionCandidate(candidate)) {
      await this.storage.proactiveCandidates.save(
        terminalizeCandidateForTerminalEvent(candidate, input.event, input.now),
      )
    }

    return endedSession
  }

  private async terminateProactiveSessionForMissingEvent(input: {
    session: ProactiveSession
    now: string
  }): Promise<ProactiveSession> {
    const endedSession: ProactiveSession = {
      ...input.session,
      status: 'ended',
      endedAt: input.session.endedAt ?? input.now,
    }
    await this.storage.proactiveSessions.save(endedSession)

    const candidate = await this.storage.proactiveCandidates.get(input.session.candidateId)
    if (candidate && !isTerminalNonCompletionCandidate(candidate)) {
      await this.storage.proactiveCandidates.save({
        ...candidate,
        status: 'expired',
        expiredAt: candidate.expiredAt ?? input.now,
      })
    }

    return endedSession
  }

  private async expireProactiveCandidateForMissingEvent(input: {
    candidate: ProactiveCandidate
    now: string
  }): Promise<ProactiveCandidate> {
    const activeSession = await this.findActiveProactiveSession(input.candidate.id)
    if (activeSession) {
      await this.storage.proactiveSessions.save({
        ...activeSession,
        status: 'ended',
        endedAt: activeSession.endedAt ?? input.now,
      })
    }

    if (isTerminalNonCompletionCandidate(input.candidate)) {
      return input.candidate
    }

    const expiredCandidate: ProactiveCandidate = {
      ...input.candidate,
      status: 'expired',
      expiredAt: input.candidate.expiredAt ?? input.now,
    }
    await this.storage.proactiveCandidates.save(expiredCandidate)
    return expiredCandidate
  }

  async endProactiveSession(input: EndProactiveSessionInput): Promise<ProactiveSession> {
    const session = await this.storage.proactiveSessions.get(input.sessionId)
    if (!session) {
      throw new Error(`Proactive session not found: ${input.sessionId}`)
    }
    if (!isProactiveSessionActive(session)) {
      await this.completeProactiveCandidateForSession(session, session.endedAt ?? input.now)
      return session
    }

    const endedSession: ProactiveSession = {
      ...session,
      status: 'ended',
      endedAt: input.now,
    }
    await this.storage.proactiveSessions.save(endedSession)
    await this.completeProactiveCandidateForSession(endedSession, input.now)
    return endedSession
  }

  async chooseProactiveChoice(input: ChooseProactiveChoiceInput): Promise<Message> {
    const session = await this.storage.proactiveSessions.get(input.sessionId)
    if (!session) {
      throw new Error(`Proactive session not found: ${input.sessionId}`)
    }
    assertProactiveSessionActive(session)

    const choice = session.choices.find((candidateChoice) => candidateChoice.id === input.choiceId)
    if (!choice) {
      throw new Error(`Proactive choice not found: ${input.choiceId}`)
    }
    if (session.usedChoiceIds?.includes(choice.id)) {
      throw new Error(`Proactive choice already used: ${choice.id}`)
    }

    const event = await this.storage.herDayEvents.get(session.eventId)
    if (!event) {
      await this.terminateProactiveSessionForMissingEvent({
        session,
        now: input.now,
      })
      throw new Error(`Proactive session event is not active: ${session.id}`)
    }
    await this.assertProactiveSessionEventActive({ session, event, now: input.now })

    await this.storage.proactiveSessions.save({
      ...session,
      usedChoiceIds: [...new Set([...(session.usedChoiceIds ?? []), choice.id])],
    })

    const userMessage: Message = {
      id: createId('msg'),
      role: 'user',
      source: 'proactive',
      text: choice.label,
      createdAt: input.now,
      relatedEventId: event.id,
      relatedMemoryIds: event.memoryAnchors,
      origin: 'runtime_chat',
      originDetail: 'User selected proactive choice',
      createdBy: 'LocalBrain.chooseProactiveChoice',
    }
    return this.continueProactiveReply({
      event,
      now: input.now,
      request: { source: 'proactive_choice', sessionId: session.id, choiceId: choice.id },
      systemContext: {
        source: 'proactive_choice',
        sessionId: session.id,
        eventId: event.id,
        choiceId: choice.id,
        choiceIntent: choice.intent,
        eventSummary: event.summary,
      },
      userMessage,
    })
  }

  async receiveProactiveMessage(input: ReceiveProactiveMessageInput): Promise<Message> {
    const text = normalizeUserInputText(input.text)
    const session = await this.storage.proactiveSessions.get(input.sessionId)
    if (!session) {
      throw new Error(`Proactive session not found: ${input.sessionId}`)
    }
    assertProactiveSessionActive(session)

    const event = await this.storage.herDayEvents.get(session.eventId)
    if (!event) {
      await this.terminateProactiveSessionForMissingEvent({
        session,
        now: input.now,
      })
      throw new Error(`Proactive session event is not active: ${session.id}`)
    }
    await this.assertProactiveSessionEventActive({ session, event, now: input.now })

    const userMessage: Message = {
      id: createId('msg'),
      role: 'user',
      source: 'proactive',
      text,
      createdAt: input.now,
      relatedEventId: event.id,
      relatedMemoryIds: event.memoryAnchors,
      origin: 'runtime_chat',
      originDetail: 'User proactive chat input',
      createdBy: 'LocalBrain.receiveProactiveMessage',
    }

    return this.continueProactiveReply({
      event,
      now: input.now,
      request: { source: 'proactive_free_input', sessionId: session.id },
      systemContext: {
        source: 'proactive_free_input',
        sessionId: session.id,
        eventId: event.id,
        eventSummary: event.summary,
      },
      userMessage,
    })
  }

  async publishFeedFromEvent(input: PublishFeedFromEventInput): Promise<FeedPost> {
    const event = await this.storage.herDayEvents.get(input.eventId)
    if (!event) {
      throw new Error(`HerDayEvent not found: ${input.eventId}`)
    }
    assertFeedEventPublishable(event, input.now)

    if (event.publishedFeedPostId) {
      const existingPost = await this.storage.feedPosts.get(event.publishedFeedPostId)
      if (existingPost) {
        return existingPost
      }
    }

    let generated: Awaited<ReturnType<AIClient['generateFeedPost']>>
    const feedPostPromptStart = startPromptLogTimer()
    try {
      generated = await this.feedEngine.generatePost({ event, persona: this.persona })
    } catch (error) {
      await this.savePromptError({
        kind: 'feed_post',
        request: { eventId: event.id },
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(feedPostPromptStart),
      })
      throw error
    }

    await this.savePromptOk({
      kind: 'feed_post',
      request: { eventId: event.id },
      response: generated,
      now: input.now,
      durationMs: getPromptLogDurationMs(feedPostPromptStart),
    })

    const post: FeedPost = {
      id: createId('feed'),
      eventId: event.id,
      text: generated.text,
      media: mergeEventMediaIntents(generated.media, event),
      liked: false,
      createdAt: input.now,
    }
    await this.storage.feedPosts.save(post)
    await this.storage.herDayEvents.save({
      ...event,
      publishedFeedPostId: post.id,
      feedPublishedAt: input.now,
    })

    return post
  }

  async likeFeedPost(input: LikeFeedPostInput): Promise<Message> {
    const post = await this.storage.feedPosts.get(input.feedPostId)
    if (!post) {
      throw new Error(`FeedPost not found: ${input.feedPostId}`)
    }

    if (post.backflowMessageId) {
      const existingBackflow = await this.storage.messages.get(post.backflowMessageId)
      if (existingBackflow) {
        return existingBackflow
      }
    }

    const event = await this.storage.herDayEvents.get(post.eventId)
    if (!event) {
      throw new Error(`HerDayEvent not found: ${post.eventId}`)
    }
    assertFeedBackflowEventInteractive(event)

    const likedPost: FeedPost = { ...post, liked: true, likedAt: post.likedAt ?? input.now }
    await this.storage.feedPosts.save(likedPost)
    const relationship = await this.ensureRelationship(input.now)
    let backflow: Awaited<ReturnType<AIClient['generateFeedBackflow']>>
    const feedBackflowPromptStart = startPromptLogTimer()
    try {
      backflow = await this.feedEngine.generateBackflow({
        post: likedPost,
        event,
        relationship,
        userAction: 'liked_feed_post',
        persona: this.persona,
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'feed_backflow',
        request: { feedPostId: post.id, eventId: event.id },
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(feedBackflowPromptStart),
      })
      throw error
    }

    await this.savePromptOk({
      kind: 'feed_backflow',
      request: { feedPostId: post.id, eventId: event.id },
      response: backflow,
      now: input.now,
      durationMs: getPromptLogDurationMs(feedBackflowPromptStart),
    })

    const nextRelationship = this.relationshipPolicy.applySuggestedDelta(
      relationship,
      backflow.relationshipDeltaSuggestion,
    )
    await this.storage.relationship.save({ ...nextRelationship, updatedAt: input.now })

    const message = await this.saveHeroineMessageWithPresentation({
      source: 'feed_backflow',
      text: backflow.text,
      now: input.now,
      relatedEventId: event.id,
      relatedMemoryIds: event.memoryAnchors,
      presentation: {
        emotion: backflow.emotion,
        voiceStyle: backflow.voiceStyle,
        motionHint: backflow.motionHint,
      },
    })

    const memories = await this.extractAndSaveMemories({
      reply: backflow,
      evidenceMessages: [message],
      now: input.now,
    })
    if (memories.length > 0) {
      message.relatedMemoryIds = [...(message.relatedMemoryIds ?? []), ...memories.map((memory) => memory.id)]
      await this.storage.messages.save(message)
    }

    await this.storage.feedPosts.save({ ...likedPost, backflowMessageId: message.id })
    return message
  }

  private async continueProactiveReply(input: {
    event: HerDayEvent
    now: string
    request: unknown
    systemContext: unknown
    userMessage: Message
  }): Promise<Message> {
    await this.storage.messages.save(input.userMessage)
    const sessionId = getProactiveSessionIdFromRequest(input.request)
    if (sessionId) {
      await this.saveActionDecision(this.actionDecisionCenter.decideProactiveContinue({
        now: input.now,
        sessionId,
        eventId: input.event.id,
        text: input.userMessage.text,
      }))
    }

    const relationship = await this.ensureRelationship(input.now)
    const [history, storedMemories, dayEvents, userProfiles, userSchedule, storyArcs, environmentSignals, characterLoreCandidates] = await Promise.all([
      this.storage.messages.list(),
      this.storage.memories.list(),
      this.storage.herDayEvents.list(),
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
      this.storage.storyArcs.list(),
      this.storage.environmentSignals.list(),
      this.storage.characterLoreCandidates.list(),
    ])
    let reply: AIReplyOutput
    const replyPromptStart = startPromptLogTimer()
    try {
      const heroineLifeState = await this.resolveAndSaveHeroineLifeState({
        now: input.now,
        dayEvents,
        relationship,
      })
      const replyMessages = this.contextBuilder.buildReplyMessages(history, relationship, {
        now: input.now,
        memories: storedMemories,
        dayEvents,
        persona: this.persona,
        userProfile: selectCurrentUserProfile(userProfiles),
        userSchedule,
        storyArcs,
        environmentSignals,
        heroineLifeState,
        characterLoreCandidates,
        replyStylePrompt: this.promptConfig.replyStylePrompt,
      })
      reply = await this.ai.generateReply({
        systemPrompt: this.promptConfig.replySystemPrompt,
        messages: [
          replyMessages[0],
          replyMessages[1],
          { role: 'system', content: JSON.stringify(input.systemContext) },
          ...replyMessages.slice(2),
        ],
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'reply',
        request: input.request,
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(replyPromptStart),
      })
      return this.saveHeroineMessageWithPresentation({
        source: 'proactive',
        text: fallbackReplyText,
        now: input.now,
        relatedEventId: input.event.id,
        relatedMemoryIds: input.event.memoryAnchors,
        presentation: {
          emotion: 'concerned',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      })
    }

    await this.savePromptOk({
      kind: 'reply',
      request: input.request,
      response: reply,
      now: input.now,
      durationMs: getPromptLogDurationMs(replyPromptStart),
    })

    const nextRelationship = this.relationshipPolicy.applySuggestedDelta(
      relationship,
      reply.relationshipDeltaSuggestion,
    )
    await this.storage.relationship.save({ ...nextRelationship, updatedAt: input.now })

    const displaySegments = getReplyDisplaySegments(reply)
    const heroineMessage = await this.saveHeroineMessageWithPresentation({
      source: 'proactive',
      text: reply.text,
      displaySegments,
      voiceText: getReplyVoiceText(reply, reply.text),
      now: input.now,
      relatedEventId: input.event.id,
      relatedMemoryIds: input.event.memoryAnchors,
      presentation: {
        emotion: reply.emotion,
        voiceStyle: reply.voiceStyle,
        motionHint: reply.motionHint,
      },
    })

    const memories = await this.extractAndSaveMemories({
      reply,
      evidenceMessages: [input.userMessage, heroineMessage],
      now: input.now,
    })
    await this.saveHeroineLifeInteraction({
      now: input.now,
      dayEvents,
      relationship,
      messageIds: [input.userMessage.id, heroineMessage.id],
      transitionReason: 'proactive_interaction',
    })
    if (memories.length > 0) {
      heroineMessage.relatedMemoryIds = [
        ...(heroineMessage.relatedMemoryIds ?? []),
        ...memories.map((memory) => memory.id),
      ]
      await this.storage.messages.save(heroineMessage)
    }
    await this.extractAndSaveCharacterLoreCandidates({
      reply,
      heroineMessage,
      now: input.now,
    })

    return heroineMessage
  }

  private async maintainTemporalState(now: string): Promise<void> {
    const [events, candidates, sessions] = await Promise.all([
      this.storage.herDayEvents.list(),
      this.storage.proactiveCandidates.list(),
      this.storage.proactiveSessions.list(),
    ])
    const endedEvents = events.filter((event) => isEndedEvent(event, now))
    const endedEventIds = new Set(endedEvents.map((event) => event.id))
    const endedEventsById = new Map(
      endedEvents.map((event) => [event.id, { ...event, status: 'done' as const }]),
    )

    await Promise.all(
      endedEvents.map((event) => this.storage.herDayEvents.save(endedEventsById.get(event.id) ?? event)),
    )

    await Promise.all(
      [
        ...candidates
          .filter((candidate) => shouldExpireCandidate(candidate, endedEventIds))
          .map((candidate) =>
            this.storage.proactiveCandidates.save({
              ...candidate,
              status: 'expired',
              expiredAt: now,
            }),
          ),
        ...sessions
          .filter((session) => endedEventIds.has(session.eventId))
          .filter(isProactiveSessionActive)
          .map((session) => {
            const event = endedEventsById.get(session.eventId)
            if (!event) {
              return Promise.resolve(session)
            }
            return this.terminateProactiveSessionForTerminalEvent({
              session,
              event,
              now,
            })
          }),
      ],
    )
  }

  private async resolveAndSaveHeroineLifeState(input: {
    now: string
    dayEvents: HerDayEvent[]
    relationship: RelationshipState
  }): Promise<HeroineLifeState> {
    const previousState = await this.storage.heroineLifeStates.get('life_state_current')
    const state = this.heroineLifeStateResolver.resolve({
      now: input.now,
      dayEvents: input.dayEvents,
      relationship: input.relationship,
      previousState,
    })
    await this.saveHeroineLifeState(state)
    return state
  }

  private async saveHeroineLifeInteraction(input: {
    now: string
    dayEvents: HerDayEvent[]
    relationship: RelationshipState
    messageIds: string[]
    transitionReason: Extract<HeroineLifeState['transitionReason'], 'user_interaction' | 'proactive_interaction'>
  }): Promise<HeroineLifeState> {
    const state = await this.resolveAndSaveHeroineLifeState(input)
    const nextState: HeroineLifeState = {
      ...state,
      availability: state.availability === 'busy' ? 'busy' : 'available',
      transitionReason: input.transitionReason,
      lastInteractionAt: input.now,
      recentInteractionIds: uniqueStrings([
        ...(state.recentInteractionIds ?? []),
        ...input.messageIds,
      ]).slice(-8),
      emotionalValence: Math.max(state.emotionalValence ?? 0.5, 0.56),
      proactiveDesire: Math.max(state.proactiveDesire ?? 0.18, 0.34),
      suppressedUntil: undefined,
      updatedAt: input.now,
      updatedBy: 'LocalBrain.saveHeroineLifeInteraction',
    }
    await this.saveHeroineLifeState(nextState)
    return nextState
  }

  private async saveHeroineLifeIgnored(input: {
    now: string
    event: HerDayEvent
    candidate: ProactiveCandidate
  }): Promise<HeroineLifeState> {
    const relationship = await this.ensureRelationship(input.now)
    const state = await this.resolveAndSaveHeroineLifeState({
      now: input.now,
      dayEvents: [input.event],
      relationship,
    })
    const nextState: HeroineLifeState = {
      ...state,
      mood: 'calm',
      availability: 'quiet',
      transitionReason: 'proactive_ignored',
      lastInteractionAt: input.now,
      suppressedUntil: addMs(input.now, 30 * 60 * 1000),
      emotionalValence: 0.35,
      proactiveDesire: 0.12,
      recentInteractionIds: uniqueStrings([
        ...(state.recentInteractionIds ?? []),
        input.candidate.id,
        input.event.id,
      ]).slice(-8),
      updatedAt: input.now,
      updatedBy: 'LocalBrain.saveHeroineLifeIgnored',
    }
    await this.saveHeroineLifeState(nextState)
    return nextState
  }

  private async saveHeroineLifeState(state: HeroineLifeState): Promise<void> {
    await this.storage.heroineLifeStates.save(state)
    await this.storage.heroineLifeStateHistory.save({
      ...state,
      id: createId('life_history'),
      originDetail: state.originDetail ?? 'Heroine life state snapshot',
      createdBy: state.createdBy ?? 'LocalBrain',
      updatedBy: state.updatedBy ?? 'LocalBrain.saveHeroineLifeState',
    })
  }

  private async loadOrPrepareTouchDeck(input: TouchInput): Promise<TouchReactionDeck> {
    const deck = input.deckId ? await this.storage.touchReactionDecks.get(input.deckId) : undefined
    if (deck && Date.parse(deck.validFrom) <= Date.parse(input.now) && Date.parse(deck.validUntil) >= Date.parse(input.now)) {
      return deck
    }
    const decks = await this.storage.touchReactionDecks.list()
    const reusable = decks
      .filter((item) => Date.parse(item.validFrom) <= Date.parse(input.now) && Date.parse(item.validUntil) >= Date.parse(input.now))
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0]
    if (reusable) {
      return reusable
    }
    return this.prepareTouchReactionDeck({ now: input.now })
  }

  private async applyTouchRelationshipSignals(input: {
    now: string
    log: TouchInputLog
    reaction?: TouchReactionPlan
    outcome: TouchReactionOutcome
    relationship: RelationshipState
  }): Promise<void> {
    if (!input.reaction || input.outcome !== 'accept') {
      return
    }
    const signals = Object.entries(input.reaction.relationshipDeltaSuggestion)
      .flatMap(([kind, value]) => {
        if (kind === 'mood' || value === undefined || typeof value !== 'number' || value === 0) {
          return []
        }
        return [{
          id: createId('relationship_signal'),
          kind: kind as 'affection' | 'trust' | 'familiarity',
          summary: `触摸互动：${input.reaction?.responseText ?? input.log.hotspotId}`,
          delta: value,
          evidenceMessageIds: [input.log.id],
          confidence: 0.7,
          createdAt: input.now,
          origin: 'runtime_chat' as const,
          originDetail: 'Touch reaction accepted',
          createdBy: 'LocalBrain.applyTouchRelationshipSignals',
        }]
      })
    if (signals.length === 0) {
      return
    }
    await Promise.all(signals.map((signal) => this.storage.relationshipSignals.save(signal)))
    await this.storage.relationship.save({
      ...this.relationshipPolicy.applySignals(input.relationship, signals),
      updatedAt: input.now,
      updatedBy: 'LocalBrain.applyTouchRelationshipSignals',
    })
  }

  private async ensureRelationship(now: string) {
    const existing = await this.storage.relationship.get()
    if (existing) {
      return existing
    }

    const relationship = createDefaultRelationshipState(now)
    await this.storage.relationship.save(relationship)
    return relationship
  }

  private async saveHeroineMessageWithPresentation(input: {
    source: Message['source']
    text: string
    displaySegments?: string[]
    voiceText?: string
    now: string
    relatedEventId?: string
    relatedMemoryIds?: string[]
    presentation: Pick<AIReplyOutput, 'emotion' | 'voiceStyle' | 'motionHint'>
  }): Promise<Message> {
    const message: Message = {
      id: createId('msg'),
      role: 'heroine',
      source: input.source,
      text: input.text,
      displaySegments: input.displaySegments?.length ? input.displaySegments : undefined,
      createdAt: input.now,
      relatedEventId: input.relatedEventId,
      relatedMemoryIds: input.relatedMemoryIds,
      origin: 'runtime_chat',
      originDetail: input.source === 'proactive' ? 'AI proactive visible message' : 'AI visible message',
      createdBy: 'LocalBrain.saveHeroineMessageWithPresentation',
    }

    if (this.presentation) {
      const presentation = await this.presentation.prepare({
        messageId: message.id,
        text: input.text,
        voiceText: input.voiceText,
        emotion: input.presentation.emotion,
        voiceStyle: input.presentation.voiceStyle,
        motionHint: input.presentation.motionHint,
      })
      await this.storage.replyPresentations.save(presentation)
      message.presentationId = presentation.id
    }

    await this.storage.messages.save(message)
    return message
  }

  private async saveActionDecision(decision: ActionDecisionLog): Promise<void> {
    await this.storage.actionDecisionLogs.save(decision)
  }

  private async saveOutboxForCandidate(candidate: ProactiveCandidate, now: string): Promise<ProactiveOutboxItem | undefined> {
    const existing = (await this.storage.proactiveOutboxItems.list())
      .find((item) => item.candidateId === candidate.id && item.deliveryStatus !== 'expired')
    if (existing) {
      return existing
    }
    const outboxItem = this.proactiveOutbox.createFromCandidate(candidate, now)
    if (!outboxItem) {
      return undefined
    }
    await this.storage.proactiveOutboxItems.save(outboxItem)
    return outboxItem
  }

  private async markOutboxOpenedForCandidate(candidateId: string, now: string): Promise<void> {
    const items = await this.storage.proactiveOutboxItems.list()
    await Promise.all(items
      .filter((item) => item.candidateId === candidateId)
      .map((item) => this.storage.proactiveOutboxItems.save(this.proactiveOutbox.markOpened(item, now))))
  }

  private async markOutboxIgnoredForCandidate(candidateId: string, now: string): Promise<void> {
    const items = await this.storage.proactiveOutboxItems.list()
    await Promise.all(items
      .filter((item) => item.candidateId === candidateId)
      .map((item) => this.storage.proactiveOutboxItems.save(this.proactiveOutbox.markIgnored(item, now))))
  }

  private async saveAgenticTrace(trace: ReturnType<AgenticTraceBuilder['finish']>): Promise<void> {
    await this.storage.agenticRunTraces.save(trace)
  }

  private async hasShownProactiveTeaserAction(candidate: ProactiveCandidate): Promise<boolean> {
    const decisions = await this.storage.actionDecisionLogs.list()
    return decisions.some((decision) => (
      decision.phase === 'proactive_tick' &&
      decision.action === 'show_proactive_teaser' &&
      decision.toolName === 'show_proactive_teaser' &&
      decision.targetIds.includes(candidate.id) &&
      decision.targetIds.includes(candidate.eventId)
    ))
  }

  private async savePromptOk(input: {
    kind: PromptLog['kind']
    request: unknown
    response: unknown
    now: string
    durationMs?: number
  }): Promise<PromptLog> {
    const log: PromptLog = {
      id: createId('prompt'),
      kind: input.kind,
      request: input.request,
      response: input.response,
      ...(input.durationMs !== undefined ? { durationMs: normalizePromptLogDurationMs(input.durationMs) } : {}),
      status: 'ok',
      startedAt: input.now,
      finishedAt: input.now,
    }
    await this.storage.promptLogs.save(log)
    return log
  }

  private async savePromptError(input: {
    kind: PromptLog['kind']
    request: unknown
    error: unknown
    now: string
    durationMs?: number
  }): Promise<void> {
    const requestId = getPromptLogRequestId(input.error)
    await this.storage.promptLogs.save({
      id: createId('prompt'),
      kind: input.kind,
      request: input.request,
      error: toSafeErrorMessage(input.error),
      ...(requestId ? { requestId } : {}),
      ...(input.durationMs !== undefined ? { durationMs: normalizePromptLogDurationMs(input.durationMs) } : {}),
      status: 'error',
      startedAt: input.now,
      finishedAt: input.now,
    })
  }

  private async planOrReuseDayEvents(input: {
    now: string
    relationship: Awaited<ReturnType<LocalBrain['ensureRelationship']>>
    memories: Memory[]
    recentMessages: Message[]
    userProfile?: UserProfile
    userSchedule: UserScheduleItem[]
    storyArcs: StoryArcState[]
    environmentSignals: EnvironmentSignal[]
    characterLoreCandidates: CharacterLoreCandidate[]
    storedEventsBeforePlanSave: HerDayEvent[]
  }): Promise<HerDayEvent[] | undefined> {
    const liveStoredEvents = input.storedEventsBeforePlanSave
      .filter(isLiveDayEvent)
      .filter((event) => overlapsPlanningDay(event, input.now))
    if (liveStoredEvents.length > 0 && await this.hasSameDayPlanning(input.now)) {
      return liveStoredEvents
    }

    let dayPlan: Awaited<ReturnType<AIClient['planHerDay']>>
    const dayPlanningPromptStart = startPromptLogTimer()
    try {
      dayPlan = await this.dayPlanner.plan({
        relationship: input.relationship,
        now: input.now,
        memories: input.memories,
        recentMessages: input.recentMessages,
        persona: this.persona,
        userProfile: input.userProfile,
        userSchedule: input.userSchedule,
        storyArcs: input.storyArcs,
        environmentSignals: input.environmentSignals,
        characterLoreCandidates: input.characterLoreCandidates,
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'day_planning',
        request: {
          now: input.now,
          memoryCount: input.memories.length,
          recentMessageCount: input.recentMessages.length,
          userScheduleCount: input.userSchedule.length,
          environmentSignalCount: input.environmentSignals.length,
        },
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(dayPlanningPromptStart),
      })
      return undefined
    }

    const promptLog = await this.savePromptOk({
      kind: 'day_planning',
      request: {
        now: input.now,
        memoryCount: input.memories.length,
        recentMessageCount: input.recentMessages.length,
        userScheduleCount: input.userSchedule.length,
        environmentSignalCount: input.environmentSignals.length,
      },
      response: dayPlan,
      now: input.now,
      durationMs: getPromptLogDurationMs(dayPlanningPromptStart),
    })

    const terminalStoredEventsById = new Map(
      input.storedEventsBeforePlanSave
        .filter(isTerminalDayEvent)
        .map((event) => [event.id, event]),
    )
    const currentDayEvents = dayPlan.events
      .filter((event) => overlapsPlanningDay(event, input.now))
      .map((event) => terminalStoredEventsById.get(event.id) ?? {
        ...event,
        origin: 'ai_generated' as const,
        originDetail: 'HerDayPlanner AI output',
        sourceRunId: promptLog.id,
        createdBy: 'HerDayPlanner',
      })
    await Promise.all(currentDayEvents.map((event) => this.storage.herDayEvents.save(event)))
    return mergeDayEventPool(input.storedEventsBeforePlanSave, currentDayEvents, input.now)
  }

  private async collectAndSaveProactiveSourceEvents(input: {
    now: string
    relationship: RelationshipState
    memories: Memory[]
    recentMessages: Message[]
    userProfile?: UserProfile
    userSchedule: UserScheduleItem[]
    storyArcs: StoryArcState[]
    environmentSignals: EnvironmentSignal[]
    heroineLifeState?: HeroineLifeState
  }): Promise<HerDayEvent[]> {
    const sourceCollection = collectProactiveSourceEvents(input)
    const sourceRunBySourceId = new Map(sourceCollection.runs.map((run) => [run.sourceId, run]))
    const sourceEvents = sourceCollection.events.map((event) => {
      const sourceId = event.tags.find((tag) => tag.startsWith('source:'))?.slice('source:'.length)
      const run = sourceId ? sourceRunBySourceId.get(sourceId) : undefined
      return {
        ...event,
        ...(run ? { sourceRunId: run.id } : {}),
      }
    })
    await Promise.all([
      ...sourceCollection.runs.map((run) => this.storage.proactiveSourceRuns.save(run)),
      ...sourceEvents.map((event) => this.storage.herDayEvents.save(event)),
    ])
    return sourceEvents
  }

  private async findSameDayPreparedPool(now: string): Promise<ReturnType<AgenticTraceBuilder['finish']> | undefined> {
    const traces = await this.storage.agenticRunTraces.list()
    return traces
      .filter((trace) => trace.kind === 'proactive_prepare')
      .filter((trace) => trace.status === 'ok')
      .filter((trace) => isSameUtcDay(trace.startedAt, now))
      .sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt))[0]
  }

  private async hasSameDayPlanning(now: string): Promise<boolean> {
    const promptLogs = await this.storage.promptLogs.list()
    return promptLogs.some((log) => {
      return log.kind === 'day_planning' && log.status === 'ok' && isSameUtcDay(log.startedAt, now)
    })
  }

  private async extractAndSaveMemories(input: {
    reply: AIReplyOutput
    evidenceMessages: Message[]
    now: string
  }): Promise<Memory[]> {
    const userEvidenceMessages = input.evidenceMessages.filter((message) => message.role === 'user')
    const memoryEvidenceMessages = userEvidenceMessages.length > 0 ? userEvidenceMessages : input.evidenceMessages
    const evidenceMessageIds = memoryEvidenceMessages.map((message) => message.id)
    if (!this.ai.extractMemories) {
      const sourceMessage = memoryEvidenceMessages[0]
      const memories = sourceMessage ? this.memoryExtractor.fromReplyHints(input.reply, sourceMessage, input.now) : []
      const extraction = this.stateExtraction.fromReplyHints(memories, memoryEvidenceMessages)
      return this.saveStateExtractionResult({
        extraction,
        evidenceMessageIds,
        now: input.now,
      })
    }

    const memoryExtractionPromptStart = startPromptLogTimer()
    try {
      const extraction = await this.ai.extractMemories({
        systemPrompt: memoryExtractionSystemPrompt,
        messages: [
          {
            role: 'user',
            content: JSON.stringify({
              messages: memoryEvidenceMessages.map((message) => ({
                id: message.id,
                role: message.role,
                source: message.source,
                text: message.text,
                createdAt: message.createdAt,
              })),
            }),
          },
        ],
      })
      const memoryExtractionDurationMs = getPromptLogDurationMs(memoryExtractionPromptStart)
      await this.savePromptOk({
        kind: 'memory_extraction',
        request: { evidenceMessageIds },
        response: extraction,
        now: input.now,
        durationMs: memoryExtractionDurationMs,
      })
      const stateExtraction = this.stateExtraction.fromExtraction(extraction, memoryEvidenceMessages, input.now)
      return this.saveStateExtractionResult({
        extraction: stateExtraction,
        evidenceMessageIds,
        now: input.now,
        durationMs: memoryExtractionDurationMs,
      })
    } catch (error) {
      await this.savePromptError({
        kind: 'memory_extraction',
        request: { evidenceMessageIds },
        error,
        now: input.now,
        durationMs: getPromptLogDurationMs(memoryExtractionPromptStart),
      })
      return []
    }
  }

  private async saveStateExtractionResult(input: {
    extraction: ReturnType<StateExtractionService['fromExtraction']>
    evidenceMessageIds: string[]
    now: string
    durationMs?: number
  }): Promise<Memory[]> {
    const savedMemories = await this.mergeAndSaveMemories(input.extraction.memories, input.now)
    const [existingProfiles, existingSchedule] = await Promise.all([
      this.storage.userProfiles.list(),
      this.storage.userScheduleItems.list(),
    ])
    const currentProfile = selectCurrentUserProfile(existingProfiles)
    const nextProfile = this.stateExtraction.mergeUserProfile(currentProfile, input.extraction.userProfilePatch, input.now)
    const scheduleToSave = input.extraction.userScheduleItems.filter((item) =>
      !existingSchedule.some((existing) => isSameUserScheduleItem(existing, item)),
    )
    const relationshipSignals = input.extraction.relationshipSignals
    const storyTriggerSignals = input.extraction.storyTriggerSignals

    await Promise.all([
      ...(nextProfile ? [this.storage.userProfiles.save(nextProfile)] : []),
      ...scheduleToSave.map((item) => this.storage.userScheduleItems.save(item)),
      ...relationshipSignals.map((signal) => this.storage.relationshipSignals.save(signal)),
      ...storyTriggerSignals.map((signal) => this.storage.storyArcRuntimeStates.save({
        id: signal.storyArcId ? `story_runtime_${signal.storyArcId}` : signal.id,
        storyArcId: signal.storyArcId ?? signal.id,
        status: 'available',
        discussedEvidenceIds: [],
        lastDecisionReason: signal.summary,
        updatedAt: input.now,
        origin: signal.origin,
        originDetail: signal.originDetail,
        sourceRunId: signal.sourceRunId,
        createdBy: 'LocalBrain.saveStateExtractionResult',
      })),
      ...storyTriggerSignals.map((signal) => this.storage.storyArcDefinitions.save({
        id: signal.storyArcId ?? signal.id,
        title: signal.summary.slice(0, 48),
        summary: signal.summary,
        requiredStage: 'friend',
        triggerTags: signal.triggerTags,
        relatedBiographyIds: [],
        requiredMemoryIds: [],
        blockedTopics: [],
        openingSeed: signal.summary,
        repeatPolicy: 'once',
        origin: signal.origin,
        originDetail: signal.originDetail,
        sourceRunId: signal.sourceRunId,
        createdBy: 'LocalBrain.saveStateExtractionResult',
      })),
    ])

    if (relationshipSignals.length > 0) {
      const relationship = await this.ensureRelationship(input.now)
      await this.storage.relationship.save({
        ...this.relationshipPolicy.applySignals(relationship, relationshipSignals),
        updatedAt: input.now,
        updatedBy: 'LocalBrain.saveStateExtractionResult',
      })
    }

    await this.storage.stateExtractionRuns.save({
      id: createId('state_run'),
      status: 'ok',
      evidenceMessageIds: input.evidenceMessageIds,
      outputMemoryIds: savedMemories.map((memory) => memory.id),
      outputUserScheduleIds: scheduleToSave.map((item) => item.id),
      outputRelationshipSignalIds: relationshipSignals.map((signal) => signal.id),
      outputStoryTriggerSignalIds: storyTriggerSignals.map((signal) => signal.id),
      ...(nextProfile ? { updatedUserProfileId: nextProfile.id } : {}),
      createdAt: input.now,
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      origin: 'memory_extraction',
      originDetail: 'LocalBrain state extraction writeback',
      sourceRunId: input.evidenceMessageIds[0],
      createdBy: 'LocalBrain.saveStateExtractionResult',
    })

    return savedMemories
  }

  private async extractAndSaveCharacterLoreCandidates(input: {
    reply: AIReplyOutput
    heroineMessage: Message
    now: string
  }): Promise<CharacterLoreCandidate[]> {
    const hints = input.reply.characterLoreCandidateHints ?? []
    if (hints.length === 0) {
      return []
    }

    const existing = await this.storage.characterLoreCandidates.list()
    const saved: CharacterLoreCandidate[] = []
    for (const hint of hints) {
      const summary = hint.summary.trim()
      if (!summary || existing.some((candidate) => candidate.summary === summary)) {
        continue
      }
      const conflictReason = detectCharacterLoreConflict(summary)
      const candidate: CharacterLoreCandidate = {
        id: createId('lore'),
        summary,
        originalReplyText: input.heroineMessage.text,
        relatedBiographyIds: uniqueStrings(hint.relatedBiographyIds),
        contextIds: uniqueStrings([
          ...hint.contextIds,
          input.heroineMessage.id,
        ]),
        confidence: clamp01(hint.confidence),
        status: conflictReason ? 'conflicted' : 'candidate',
        ...(conflictReason ? { conflictReason } : {}),
        createdAt: input.now,
        updatedAt: input.now,
        origin: 'ai_generated',
        originDetail: 'AI reply characterLoreCandidateHints',
        sourceRunId: input.heroineMessage.id,
        createdBy: 'LocalBrain.extractAndSaveCharacterLoreCandidates',
      }
      await this.storage.characterLoreCandidates.save(candidate)
      existing.push(candidate)
      saved.push(candidate)
    }
    return saved
  }

  private async mergeAndSaveMemories(newMemories: Memory[], now: string): Promise<Memory[]> {
    if (newMemories.length === 0) {
      return []
    }

    const existingMemories = await this.storage.memories.list()
    const saved: Memory[] = []
    for (const memory of newMemories) {
      const existing = existingMemories.find((candidate) => isSameMemory(candidate, memory))
      if (!existing) {
        const memoryWithOrigin: Memory = {
          ...memory,
          origin: memory.origin ?? 'memory_extraction',
          originDetail: memory.originDetail ?? 'MemoryExtractor output',
          sourceRunId: memory.sourceRunId ?? memory.evidenceMessageIds[0],
          createdBy: memory.createdBy ?? 'LocalBrain.mergeAndSaveMemories',
        }
        await this.storage.memories.save(memoryWithOrigin)
        existingMemories.push(memoryWithOrigin)
        saved.push(memoryWithOrigin)
        continue
      }

      const merged: Memory = {
        ...existing,
        confidence: Math.max(existing.confidence, memory.confidence),
        evidenceMessageIds: uniqueStrings([...existing.evidenceMessageIds, ...memory.evidenceMessageIds]),
        lastUsedAt: now,
        updatedBy: 'LocalBrain.mergeAndSaveMemories',
      }
      await this.storage.memories.save(merged)
      const index = existingMemories.findIndex((candidate) => candidate.id === existing.id)
      existingMemories[index] = merged
      saved.push(merged)
    }

    return saved
  }

  private async saveProactiveDecision(input: { result: ProactiveEngineResult; now: string }): Promise<void> {
    const log: ProactiveDecisionLog = {
      id: createId('decision'),
      reason: input.result.reason,
      candidateIds: input.result.candidates.map((candidate) => candidate.id),
      diagnostics: input.result.diagnostics,
      createdAt: input.now,
    }
    if (input.result.bestCandidate) {
      log.bestCandidateId = input.result.bestCandidate.id
    }
    await this.storage.proactiveDecisionLogs.save(log)
  }

  private async findActiveProactiveSession(candidateId: string): Promise<ProactiveSession | undefined> {
    const sessions = await this.storage.proactiveSessions.list()
    return sessions.find((session) => session.candidateId === candidateId && isProactiveSessionActive(session))
  }

  private async completeProactiveCandidateForSession(session: ProactiveSession, completedAt: string): Promise<void> {
    const candidate = await this.storage.proactiveCandidates.get(session.candidateId)
    if (!candidate || isTerminalNonCompletionCandidate(candidate)) {
      return
    }

    const event = await this.storage.herDayEvents.get(session.eventId)
    if (!event) {
      await this.storage.proactiveCandidates.save({
        ...candidate,
        status: 'expired',
        expiredAt: candidate.expiredAt ?? completedAt,
      })
      return
    }

    if (isTerminalDayEvent(event)) {
      await this.storage.proactiveCandidates.save(terminalizeCandidateForTerminalEvent(candidate, event, completedAt))
      return
    }

    await this.storage.proactiveCandidates.save({
      ...candidate,
      status: 'completed',
      completedAt: candidate.completedAt ?? completedAt,
    })
  }

  private async assertProactiveSessionEventActive(input: {
    session: ProactiveSession
    event: HerDayEvent
    now: string
  }): Promise<void> {
    if (!isTerminalDayEvent(input.event)) {
      return
    }

    await this.terminateProactiveSessionForTerminalEvent(input)
    throw new Error(`Proactive session event is not active: ${input.session.id}`)
  }
}

function countRecentCandidates(candidates: ProactiveCandidate[], now: string, windowMs: number): number {
  return candidates.filter((candidate) => isRecentCandidate(candidate, now, windowMs)).length
}

function countRecentIgnoredCandidates(candidates: ProactiveCandidate[], now: string, windowMs: number): number {
  return candidates.filter((candidate) => {
    return (
      isIgnoredCandidate(candidate) &&
      isTimestampRecent(candidate.dismissedAt ?? candidate.expiredAt ?? candidate.createdAt, now, windowMs)
    )
  }).length
}

function collectRecentlyDismissedEventIds(candidates: ProactiveCandidate[], now: string, windowMs: number): string[] {
  const eventIds = candidates
    .filter((candidate) => candidate.status === 'dismissed' && candidate.dismissedAt)
    .filter((candidate) => isTimestampRecent(candidate.dismissedAt ?? candidate.createdAt, now, windowMs))
    .map((candidate) => candidate.eventId)
  return uniqueStrings(eventIds)
}

function collectRecentlyCompletedEventIds(candidates: ProactiveCandidate[], now: string, windowMs: number): string[] {
  const eventIds = candidates
    .filter((candidate) => candidate.status === 'completed')
    .filter((candidate) => isTimestampRecent(candidate.completedAt ?? candidate.createdAt, now, windowMs))
    .map((candidate) => candidate.eventId)
  return uniqueStrings(eventIds)
}

function findReusableVisibleCandidate(
  candidates: ProactiveCandidate[],
  candidate: ProactiveCandidate,
): ProactiveCandidate | undefined {
  return candidates.find((existing) => {
    return (
      existing.eventId === candidate.eventId &&
      (existing.status === 'shown' || existing.status === 'opened') &&
      Boolean(existing.teaser?.trim())
    )
  })
}

function mergeDayEventPool(existingEvents: HerDayEvent[], plannedEvents: HerDayEvent[], now: string): HerDayEvent[] {
  const merged = new Map(
    existingEvents
      .filter((event) => overlapsPlanningDay(event, now))
      .map((event) => [event.id, event]),
  )
  for (const event of plannedEvents) {
    merged.set(event.id, event)
  }
  return Array.from(merged.values()).filter(isLiveDayEvent)
}

function selectPrebuiltSourceEvents(events: HerDayEvent[], now: string): HerDayEvent[] {
  return events
    .filter(isLiveDayEvent)
    .filter((event) => overlapsPlanningDay(event, now))
    .filter(isProactiveSourceEvent)
}

function isProactiveSourceEvent(event: HerDayEvent): boolean {
  return event.tags.some((tag) => tag.startsWith('source:') && tag !== 'source:her_day')
}

function overlapsPlanningDay(event: HerDayEvent, now: string): boolean {
  const dayStart = Date.parse(`${now.slice(0, 10)}T00:00:00.000Z`)
  const dayEnd = dayStart + dayMs
  const start = Date.parse(event.timeWindow.start)
  const end = Date.parse(event.timeWindow.end)
  return Number.isFinite(dayStart) && Number.isFinite(start) && Number.isFinite(end) && start < dayEnd && end > dayStart
}

function isEndedEvent(event: HerDayEvent, now: string): boolean {
  return (event.status === 'active' || event.status === 'planned') && new Date(event.timeWindow.end).getTime() < new Date(now).getTime()
}

function isLiveDayEvent(event: HerDayEvent): boolean {
  return event.status === 'active' || event.status === 'planned'
}

function isTerminalDayEvent(event: HerDayEvent): boolean {
  return event.status === 'dismissed' || event.status === 'done'
}

function terminalizeCandidateForTerminalEvent(
  candidate: ProactiveCandidate,
  event: HerDayEvent,
  now: string,
): ProactiveCandidate {
  if (event.status === 'dismissed') {
    return {
      ...candidate,
      status: 'dismissed',
      dismissedAt: candidate.dismissedAt ?? now,
    }
  }

  return {
    ...candidate,
    status: 'expired',
    expiredAt: candidate.expiredAt ?? now,
  }
}

function shouldExpireCandidate(candidate: ProactiveCandidate, endedEventIds: Set<string>): boolean {
  return (
    (candidate.status === 'candidate' || candidate.status === 'shown' || candidate.status === 'opened') &&
    endedEventIds.has(candidate.eventId)
  )
}

function assertProactiveCandidateCanOpen(candidate: ProactiveCandidate): void {
  if (candidate.status === 'completed' || candidate.status === 'dismissed' || candidate.status === 'expired') {
    throw new Error(`Proactive candidate is not openable: ${candidate.id}`)
  }
}

function canDismissProactiveCandidate(candidate: ProactiveCandidate): boolean {
  return candidate.status === 'candidate' || candidate.status === 'shown'
}

function isTerminalNonCompletionCandidate(candidate: ProactiveCandidate): boolean {
  return candidate.status === 'completed' || candidate.status === 'dismissed' || candidate.status === 'expired'
}

function assertProactiveSessionActive(session: ProactiveSession): void {
  if (!isProactiveSessionActive(session)) {
    throw new Error(`Proactive session is ended: ${session.id}`)
  }
}

function normalizeUserInputText(text: string): string {
  const normalized = text.trim()
  if (!normalized) {
    throw new Error('Message text cannot be empty')
  }
  return normalized
}

function assertFeedEventPublishable(event: HerDayEvent, now: string): void {
  if (event.status === 'dismissed') {
    throw new Error(`HerDayEvent is not publishable: ${event.id}`)
  }
  if (new Date(now).getTime() < new Date(event.timeWindow.start).getTime()) {
    throw new Error(`HerDayEvent is not publishable yet: ${event.id}`)
  }
}

function assertFeedBackflowEventInteractive(event: HerDayEvent): void {
  if (event.status === 'dismissed') {
    throw new Error(`FeedPost backing event is not interactive: ${event.id}`)
  }
}

function mergeEventMediaIntents(
  generatedMedia: ProactiveSession['media'],
  event: HerDayEvent,
): ProactiveSession['media'] {
  const intentMedia = event.mediaIntents.map((intent) => ({
    kind: toPresentationMediaKind(intent.kind),
    description: intent.description,
  }))
  const merged = [...generatedMedia]
  for (const media of intentMedia) {
    if (!merged.some((item) => item.kind === media.kind && item.description === media.description)) {
      merged.push(media)
    }
  }
  return merged
}

function toPresentationMediaKind(kind: HerDayEvent['mediaIntents'][number]['kind']): ProactiveSession['media'][number]['kind'] {
  if (kind === 'photo') {
    return 'image'
  }
  return kind === 'note' ? 'text' : 'link'
}

function isProactiveSessionActive(session: ProactiveSession): boolean {
  return session.status !== 'ended'
}

function isRecentCandidate(candidate: ProactiveCandidate, now: string, windowMs: number): boolean {
  return isTimestampRecent(candidate.createdAt, now, windowMs)
}

function isIgnoredCandidate(candidate: ProactiveCandidate): boolean {
  return candidate.status === 'dismissed' || candidate.status === 'expired'
}

function isTimestampRecent(timestamp: string, now: string, windowMs: number): boolean {
  const ageMs = new Date(now).getTime() - new Date(timestamp).getTime()
  return ageMs >= 0 && ageMs <= windowMs
}

function isSameMemory(left: Memory, right: Memory): boolean {
  return left.kind === right.kind && normalizeMemorySummary(left.summary) === normalizeMemorySummary(right.summary)
}

function isSameUserScheduleItem(left: UserScheduleItem, right: UserScheduleItem): boolean {
  return normalizeMemorySummary(left.title) === normalizeMemorySummary(right.title) &&
    left.kind === right.kind &&
    left.timeWindow.start === right.timeWindow.start
}

function finalShownCandidate(candidates: ProactiveCandidate[]): ProactiveCandidate | undefined {
  return candidates.find((candidate) => candidate.status === 'shown' && Boolean(candidate.teaser))
}

function normalizeMemorySummary(summary: string): string {
  return summary.trim().replace(/\s+/g, ' ').toLowerCase()
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values))
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.5))
}

function detectCharacterLoreConflict(summary: string): string | undefined {
  const normalized = summary.replace(/\s+/g, '').toLowerCase()
  const obviousConflicts = ['从不生病', '身体一直很好', '不是古河家', '没有家人', '讨厌戏剧']
  return obviousConflicts.some((term) => normalized.includes(term))
    ? '与内置角色传记或人物卡存在明显冲突，需要人工审核。'
    : undefined
}

function startPromptLogTimer(): number {
  return readPromptLogClock()
}

function getPromptLogDurationMs(start: number): number {
  return normalizePromptLogDurationMs(readPromptLogClock() - start)
}

function normalizePromptLogDurationMs(durationMs: number): number {
  return Math.max(0, Math.round(durationMs))
}

function readPromptLogClock(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function getPromptLogRequestId(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined
  }
  const requestId = (error as { requestId?: unknown }).requestId
  if (typeof requestId !== 'string') {
    return undefined
  }
  const safeRequestId = toSafeErrorMessage(requestId).trim().slice(0, 160)
  return safeRequestId.length > 0 ? safeRequestId : undefined
}

function isSameUtcDay(left: string, right: string): boolean {
  return left.slice(0, 10) === right.slice(0, 10)
}

function addMs(value: string, ms: number): string {
  return new Date(Date.parse(value) + ms).toISOString()
}

function selectCurrentUserProfile(profiles: UserProfile[]): UserProfile | undefined {
  return [...profiles].sort((left, right) => Date.parse(left.updatedAt) - Date.parse(right.updatedAt)).at(-1)
}

function getProactiveSessionIdFromRequest(request: unknown): string | undefined {
  if (!request || typeof request !== 'object') {
    return undefined
  }
  const sessionId = (request as { sessionId?: unknown }).sessionId
  return typeof sessionId === 'string' && sessionId.trim() ? sessionId : undefined
}

function buildTouchReactionDeck(input: {
  now: string
  relationship: RelationshipState
  heroineLifeState: HeroineLifeState
}): TouchReactionDeck {
  const scene = inferTouchScene(input.heroineLifeState)
  const contextIds = [input.heroineLifeState.id, ...input.heroineLifeState.contextIds]
  const hotspots = buildTouchHotspots(input.heroineLifeState, input.relationship, contextIds)
  return {
    id: createId('touch_deck'),
    basedOnLifeStateId: input.heroineLifeState.id,
    basedOnRelationshipStage: input.relationship.stage,
    validFrom: input.now,
    validUntil: addMs(input.now, 30 * 60 * 1000),
    scene,
    hotspots,
    reactions: [
      makeTouchReaction({
        hotspotId: 'cup',
        gesture: 'tap',
        minRelationshipStage: 'stranger',
        outcome: 'accept',
        responseText: scene === 'dessert_shop' ? '嗯？你也注意到这个杯子了吗。这个颜色挺可爱的。' : '嗯？你碰到我手边的东西了。',
        expression: 'smile',
        motionHint: 'soft_talk',
        hapticPattern: 'light_tick',
        relationshipDeltaSuggestion: { familiarity: 0.4 },
        contextIds,
      }),
      makeTouchReaction({
        hotspotId: 'notebook',
        gesture: 'tap',
        minRelationshipStage: 'stranger',
        outcome: 'accept',
        responseText: '别偷看啦，我还没写完呢。',
        expression: 'playful',
        motionHint: 'playful_talk',
        hapticPattern: 'light_tick',
        relationshipDeltaSuggestion: { familiarity: 0.5 },
        contextIds,
      }),
      makeTouchReaction({
        hotspotId: 'hand',
        gesture: 'tap',
        minRelationshipStage: 'friend',
        outcome: 'accept',
        responseText: '她轻轻停了一下，小声说：别突然碰啦，我会有点不好意思。',
        displaySegments: ['她轻轻停了一下。', '小声说：别突然碰啦，我会有点不好意思。'],
        voiceText: '别突然碰啦，我会有点不好意思。',
        expression: 'shy',
        motionHint: 'shy_talk',
        hapticPattern: 'light_tick',
        relationshipDeltaSuggestion: { trust: 1 },
        contextIds,
      }),
      makeTouchReaction({
        hotspotId: 'face',
        gesture: 'tap',
        minRelationshipStage: 'friend',
        outcome: 'dodge',
        responseText: '她偏过脸躲了一下：等、等一下，太近了啦。',
        displaySegments: ['她偏过脸躲了一下。', '等、等一下，太近了啦。'],
        voiceText: '等、等一下，太近了啦。',
        expression: 'shy',
        motionHint: 'shy_talk',
        hapticPattern: 'double_light',
        relationshipDeltaSuggestion: { familiarity: 0.6 },
        contextIds,
      }),
    ],
    createdAt: input.now,
    origin: 'runtime_chat',
    originDetail: 'Prebuilt touch reaction deck from heroine life state',
    createdBy: 'LocalBrain.prepareTouchReactionDeck',
  }
}

function buildTouchHotspots(
  state: HeroineLifeState,
  relationship: RelationshipState,
  contextIds: string[],
): TouchHotspot[] {
  const busy = state.availability === 'busy'
  return [
    makeTouchHotspot({
      id: 'cup',
      label: state.location === 'dessert_shop' ? '点点她的杯子' : '点点手边物品',
      target: 'object',
      minRelationshipStage: 'stranger',
      relationship,
      enabled: !busy,
      contextIds,
    }),
    makeTouchHotspot({
      id: 'notebook',
      label: '轻点她的笔记本',
      target: 'object',
      minRelationshipStage: 'stranger',
      relationship,
      enabled: !busy,
      contextIds,
    }),
    makeTouchHotspot({
      id: 'hand',
      label: '轻点她的手边',
      target: 'body',
      minRelationshipStage: 'friend',
      relationship,
      enabled: !busy,
      contextIds,
    }),
    makeTouchHotspot({
      id: 'face',
      label: '轻点她的脸颊',
      target: 'body',
      minRelationshipStage: 'friend',
      relationship,
      enabled: !busy && state.bodyState !== 'fragile',
      contextIds,
    }),
  ]
}

function makeTouchHotspot(input: {
  id: string
  label: string
  target: TouchHotspot['target']
  minRelationshipStage: RelationshipState['stage']
  relationship: RelationshipState
  enabled: boolean
  contextIds: string[]
}): TouchHotspot {
  const stageAllowed = relationshipStageRank(input.relationship.stage) >= relationshipStageRank(input.minRelationshipStage)
  return {
    id: input.id,
    label: input.label,
    target: input.target,
    minRelationshipStage: input.minRelationshipStage,
    enabled: input.enabled && stageAllowed,
    ...(!stageAllowed ? { blockedReason: `requires ${input.minRelationshipStage} relationship stage` } : {}),
    ...(stageAllowed && !input.enabled ? { blockedReason: 'current heroine life state is not suitable for this touch' } : {}),
    contextIds: input.contextIds,
  }
}

function makeTouchReaction(input: Omit<TouchReactionPlan, 'id' | 'voiceStyle' | 'cooldownMs'> & {
  voiceStyle?: string
  cooldownMs?: number
}): TouchReactionPlan {
  return {
    id: createId('touch_reaction'),
    voiceStyle: input.voiceStyle ?? 'soft',
    cooldownMs: input.cooldownMs ?? 30_000,
    ...input,
  }
}

function decideTouchReaction(input: {
  deck: TouchReactionDeck
  relationship: RelationshipState
  heroineLifeState: HeroineLifeState
  recentTouchLogs: TouchInputLog[]
  now: string
  hotspotId: string
  gesture: TouchGesture
}): {
  outcome: TouchReactionOutcome
  reason: string
  responseText?: string
  hapticPattern: TouchInputLog['hapticPattern']
  reaction?: TouchReactionPlan
} {
  const hotspot = input.deck.hotspots.find((item) => item.id === input.hotspotId)
  if (!hotspot) {
    return {
      outcome: 'ignore',
      reason: 'touch hotspot was not available in the current prebuilt deck',
      hapticPattern: 'none',
    }
  }
  if (relationshipStageRank(input.relationship.stage) < relationshipStageRank(hotspot.minRelationshipStage)) {
    return {
      outcome: 'boundary',
      reason: `relationship stage ${input.relationship.stage} is below hotspot requirement ${hotspot.minRelationshipStage}`,
      responseText: '现在还不太可以这样。先、先别闹。',
      hapticPattern: 'none',
    }
  }
  if (!hotspot.enabled || (hotspot.target === 'body' && input.heroineLifeState.availability === 'busy')) {
    return {
      outcome: 'dodge',
      reason: hotspot.blockedReason ?? 'current heroine life state is not suitable for this touch',
      responseText: '她稍微躲了一下：等我忙完这一点，好吗？',
      hapticPattern: 'none',
    }
  }
  const reaction = input.deck.reactions.find((item) =>
    item.hotspotId === input.hotspotId &&
    item.gesture === input.gesture &&
    relationshipStageRank(input.relationship.stage) >= relationshipStageRank(item.minRelationshipStage))
  const cooldown = findActiveTouchCooldown({
    deck: input.deck,
    recentTouchLogs: input.recentTouchLogs,
    now: input.now,
    hotspotId: input.hotspotId,
    gesture: input.gesture,
    cooldownMs: reaction?.cooldownMs ?? (hotspot.target === 'body' ? 45_000 : 15_000),
  })
  if (cooldown) {
    return {
      outcome: 'boundary',
      reason: `cooldown active for ${input.hotspotId}/${input.gesture}; ${cooldown.remainingMs}ms remaining`,
      responseText: '她刚刚已经回应过这里了，先让这一下停一会儿。',
      hapticPattern: 'none',
    }
  }
  if (!reaction) {
    return {
      outcome: 'ignore',
      reason: 'no prebuilt reaction matched this gesture',
      hapticPattern: 'none',
    }
  }
  return {
    outcome: reaction.outcome,
    reason: 'prebuilt touch reaction matched current relationship and life state',
    responseText: reaction.responseText,
    hapticPattern: reaction.hapticPattern,
    reaction,
  }
}

function findActiveTouchCooldown(input: {
  deck: TouchReactionDeck
  recentTouchLogs: TouchInputLog[]
  now: string
  hotspotId: string
  gesture: TouchGesture
  cooldownMs: number
}): { remainingMs: number } | undefined {
  const nowMs = Date.parse(input.now)
  if (!Number.isFinite(nowMs)) {
    return undefined
  }
  const latestMatchingLog = input.recentTouchLogs
    .filter((log) =>
      log.deckId === input.deck.id &&
      log.hotspotId === input.hotspotId &&
      log.gesture === input.gesture &&
      log.outcome !== 'boundary')
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0]
  if (!latestMatchingLog) {
    return undefined
  }
  const elapsedMs = nowMs - Date.parse(latestMatchingLog.createdAt)
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= input.cooldownMs) {
    return undefined
  }
  return { remainingMs: Math.max(0, input.cooldownMs - elapsedMs) }
}

function inferTouchScene(state: HeroineLifeState): string {
  if (state.location) {
    return state.location
  }
  return /甜品|杯|咖啡/.test(state.currentActivity) ? 'dessert_shop' : 'daily_life'
}

function relationshipStageRank(stage: RelationshipState['stage']): number {
  return {
    stranger: 0,
    acquaintance: 1,
    friend: 2,
    close: 3,
  }[stage]
}

function getReplyDisplaySegments(reply: AIReplyOutput): string[] {
  const explicitSegments = (reply.displaySegments ?? [])
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
  if (explicitSegments.length > 0) {
    return explicitSegments.slice(0, 4)
  }

  return splitDisplayText(reply.text)
}

function getReplyVoiceText(reply: AIReplyOutput, fallbackText = reply.text): string {
  const voiceText = (reply.voiceText ?? '').trim()
  return voiceText.length > 0 ? voiceText : fallbackText.trim()
}

function getTouchDisplaySegments(responseText: string, reaction?: TouchReactionPlan): string[] {
  const explicitSegments = (reaction?.displaySegments ?? [])
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
  if (explicitSegments.length > 0) {
    return explicitSegments.slice(0, 4)
  }
  return splitDisplayText(responseText)
}

function getTouchVoiceText(responseText: string, reaction?: TouchReactionPlan): string {
  const explicitVoiceText = reaction?.voiceText?.trim()
  if (explicitVoiceText) {
    return explicitVoiceText
  }
  return extractSpokenText(responseText)
}

function extractSpokenText(text: string): string {
  const normalized = text.trim()
  const separatorIndex = Math.max(normalized.lastIndexOf('：'), normalized.lastIndexOf(':'))
  if (separatorIndex > 0 && separatorIndex < normalized.length - 1) {
    const prefix = normalized.slice(0, separatorIndex)
    const spoken = normalized.slice(separatorIndex + 1).trim()
    if (/她|小声|说|躲|停|笑|看|偏|轻轻/.test(prefix) && spoken) {
      return spoken
    }
  }
  return normalized
}

function splitDisplayText(text: string): string[] {
  const normalized = text.trim()
  if (!normalized) {
    return ['']
  }

  const paragraphSegments = normalized.split(/\n+/).map((segment) => segment.trim()).filter(Boolean)
  if (paragraphSegments.length > 1) {
    return paragraphSegments.slice(0, 4)
  }
  if (normalized.length <= 160) {
    return [normalized]
  }

  const sentenceSegments = normalized
    .split(/(?<=[。！？!?])/)
    .map((segment) => segment.trim())
    .filter(Boolean)
  if (sentenceSegments.length <= 1) {
    return [normalized]
  }

  const segments: string[] = []
  let current = ''
  for (const sentence of sentenceSegments) {
    const next = current ? `${current}${sentence}` : sentence
    if (next.length > 130 && current) {
      segments.push(current)
      current = sentence
      continue
    }
    current = next
  }
  if (current) {
    segments.push(current)
  }
  return segments.slice(0, 4)
}

const defaultRecentCandidateWindowMs = 2 * 60 * 60 * 1000
const dayMs = 24 * 60 * 60 * 1000
const fallbackReplyText = '我这边连接有点不稳，刚刚没能把话完整接住。你先别急，我还在。'

const memoryExtractionSystemPrompt = [
  'Extract durable user memories and structured user state for a long-term AI galgame companion.',
  'Only keep user facts, preferences, habits, relationship signals, schedules, and promises that are likely useful later.',
  'Do not store one-off transient moods unless they imply a repeated pattern.',
  'Every schedule or profile patch must be grounded in supplied user messages; do not infer dates or events that are not present.',
  'Return one JSON object only, with no markdown and no extra prose.',
  '{"memories":[{"kind":"preference|habit|fact|relationship|promise","summary":"中文长期记忆","confidence":0.0}],"userProfilePatch":{"summary":"用户画像摘要","interests":[],"sensitivities":[],"activeHours":{"startHour":21,"endHour":24},"sleepHours":{"startHour":1,"endHour":8},"preferredAddress":"称呼","informationPreferences":[],"confidence":0.0},"userScheduleItems":[{"title":"明天面试","summary":"用户明天有面试","timeWindow":{"start":"2026-06-12T09:00:00.000Z","end":"2026-06-12T10:00:00.000Z"},"kind":"interview","importance":0.9,"interruptionRisk":0.8,"memoryAnchors":[],"confidence":0.0}],"relationshipSignals":[{"kind":"affection|trust|familiarity|mood","summary":"关系信号","delta":0,"mood":"calm","confidence":0.0}],"storyTriggerSignals":[{"storyArcId":"story_origin_family","triggerTags":["原生家庭"],"summary":"用户触发了某剧情线索","confidence":0.0}]}',
  'confidence must be between 0 and 1.',
].join('\n')

const proactiveTeaserSystemPrompt = [
  'Generate one short proactive teaser from the candidate and event. Do not invent UI flow.',
  'Return one JSON object only, with no markdown and no extra prose.',
  '{"teaser":"一句短主动提示","emotion":"neutral|smile|shy|concerned|sad|playful","voiceStyle":"soft","motionHint":"soft_talk"}',
].join('\n')
