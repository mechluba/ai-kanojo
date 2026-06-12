import type {
  ActionDecisionLog,
  FeedPost,
  HerDayEvent,
  Memory,
  Message,
  ProactiveCandidate,
  ProactiveDecisionLog,
  ProactiveSession,
  PromptLog,
  RelationshipState,
  ReplyPresentation,
} from '../domain/types'
import type { Live2DPerformancePlan } from '../live2d/Live2DController'
import { hasProductPresentationLive2DEvidence } from './productPresentationFormat'
import { isRealProductTTSProvider } from './productTTSProviders'

export type ProductRuntimeEvidenceItem = {
  id: string
  label: string
  detail: string
  tone: 'ok' | 'error' | 'waiting'
}

export type ProductLive2DRendererEvidenceMode = 'fallback' | 'loading' | 'real' | 'failed'

export type ProductCoreLoopChecklistItem = {
  id:
    | 'ai_runtime'
    | 'reply_loop'
    | 'day_planning'
    | 'proactive_loop'
    | 'presentation_loop'
    | 'voice_loop'
    | 'feed_loop'
    | 'memory_relationship_loop'
    | 'promptlog_audit'
  label: string
  detail: string
  status: 'passed' | 'failed' | 'waiting'
}

const productPromptEvidenceKinds: Array<{ kind: PromptLog['kind']; label: string }> = [
  { kind: 'day_planning', label: 'day planning' },
  { kind: 'proactive_teaser', label: 'proactive teaser' },
  { kind: 'proactive_session', label: 'proactive session' },
  { kind: 'feed_post', label: 'feed post' },
  { kind: 'feed_backflow', label: 'feed backflow' },
  { kind: 'reply', label: 'reply' },
  { kind: 'memory_extraction', label: 'memory extraction' },
]

const productRuntimeAIKinds = new Set<PromptLog['kind']>([
  'day_planning',
  'proactive_teaser',
  'proactive_session',
  'feed_post',
  'feed_backflow',
  'reply',
])
const productConversationSources = new Set<Message['source']>(['chat', 'proactive', 'feed_backflow'])

export function buildProductRuntimeEvidence(input: {
  promptLogs: PromptLog[]
  messages: Message[]
  presentations: ReplyPresentation[]
  live2dRendererMode?: ProductLive2DRendererEvidenceMode
  live2dRendererDetail?: string
}): ProductRuntimeEvidenceItem[] {
  const latestMessageBoundPresentation = selectLatestMessageBoundHeroinePresentation(input)
  const currentMessageBoundCount = latestMessageBoundPresentation ? 1 : 0
  const currentUsableLive2DCount =
    latestMessageBoundPresentation && hasUsableLive2DPresentationEvidence(latestMessageBoundPresentation) ? 1 : 0
  const requiresRealLive2DRenderer = input.live2dRendererMode !== undefined
  const hasRealLive2DRenderer = input.live2dRendererMode === 'real'
  const hasUsableCurrentPresentationRuntimeEvidence =
    currentUsableLive2DCount > 0 && (!requiresRealLive2DRenderer || hasRealLive2DRenderer)

  return [
    ...productPromptEvidenceKinds.map(({ kind, label }) => buildPromptEvidenceItem(input.promptLogs, kind, label)),
    {
      id: 'presentation',
      label: 'presentation',
      detail: formatPresentationRuntimeDetail(
        currentMessageBoundCount,
        currentUsableLive2DCount,
        requiresRealLive2DRenderer,
        hasRealLive2DRenderer,
      ),
      tone: hasUsableCurrentPresentationRuntimeEvidence ? 'ok' : 'waiting',
    },
    formatLive2DRendererEvidence(input.live2dRendererMode ?? 'fallback', input.live2dRendererDetail),
    {
      id: 'voice',
      label: 'voice',
      detail: latestMessageBoundPresentation ? formatVoiceSummary(latestMessageBoundPresentation.voice) : 'missing message-bound voice evidence',
      tone: latestMessageBoundPresentation ? presentationVoiceTone(latestMessageBoundPresentation.voice) : 'waiting',
    },
  ]
}

function formatLive2DRendererEvidence(mode: ProductLive2DRendererEvidenceMode, detail?: string): ProductRuntimeEvidenceItem {
  if (mode === 'real') {
    return {
      id: 'live2d_renderer',
      label: 'live2d renderer',
      detail: 'real renderer visible pixels verified',
      tone: 'ok',
    }
  }
  if (mode === 'failed') {
    return {
      id: 'live2d_renderer',
      label: 'live2d renderer',
      detail: detail ? `renderer failed: ${detail}` : 'renderer failed',
      tone: 'error',
    }
  }
  if (mode === 'loading') {
    return {
      id: 'live2d_renderer',
      label: 'live2d renderer',
      detail: 'loading real renderer',
      tone: 'waiting',
    }
  }
  return {
    id: 'live2d_renderer',
    label: 'live2d renderer',
    detail: 'waiting for real renderer',
    tone: 'waiting',
  }
}

export function selectLatestMessageBoundHeroinePresentation(input: {
  messages: Message[]
  presentations: ReplyPresentation[]
}): ReplyPresentation | undefined {
  const latestHeroineMessage = selectLatestProductHeroineMessage(input.messages)
  if (!latestHeroineMessage?.presentationId) {
    return undefined
  }

  const presentation = input.presentations.find((item) => item.id === latestHeroineMessage.presentationId)
  return presentation?.messageId === latestHeroineMessage.id &&
    presentationTextMatchesMessage(presentation, latestHeroineMessage)
    ? presentation
    : undefined
}

export function buildProductCoreLoopChecklist(input: {
  aiMode: 'real' | 'unconfigured'
  ttsMode: 'real' | 'skipped'
  live2dRendererMode?: ProductLive2DRendererEvidenceMode
  live2dLastPresentationPlan?: Live2DPerformancePlan
  messages: Message[]
  events: HerDayEvent[]
  candidates: ProactiveCandidate[]
  sessions: ProactiveSession[]
  decisions: ProactiveDecisionLog[]
  actionDecisionLogs?: ActionDecisionLog[]
  presentations: ReplyPresentation[]
  promptLogs: PromptLog[]
  feedPosts: FeedPost[]
  memories: Memory[]
  relationship?: RelationshipState
}): ProductCoreLoopChecklistItem[] {
  const timedOkPromptLogs = input.promptLogs.filter((log) => log.status === 'ok' && hasPromptLogTimingEvidence(log))
  const actionDecisionLogs = input.actionDecisionLogs ?? []
  const requiresRealLive2DRenderer = input.live2dRendererMode !== undefined
  const hasRealLive2DRenderer = input.live2dRendererMode === 'real'
  const promptKinds = new Set(timedOkPromptLogs.map((log) => log.kind))
  const messagesById = new Map(input.messages.map((message) => [message.id, message]))
  const presentationsById = new Map(input.presentations.map((presentation) => [presentation.id, presentation]))
  const latestMessageBoundHeroinePresentation = selectLatestMessageBoundHeroinePresentation(input)
  const latestUsableLive2DPresentationCount =
    latestMessageBoundHeroinePresentation && hasUsableLive2DPresentationEvidence(latestMessageBoundHeroinePresentation) ? 1 : 0
  const hasCurrentLive2DPlanEvidence =
    latestMessageBoundHeroinePresentation
      ? live2DPlanMatchesPresentation(input.live2dLastPresentationPlan, latestMessageBoundHeroinePresentation)
      : false
  const userBackedHeroineChatReplyEntries = input.messages.flatMap((message) => {
    const presentation = message.presentationId ? presentationsById.get(message.presentationId) : undefined
    return (
      message.role === 'heroine' &&
      message.source === 'chat' &&
      presentation?.messageId === message.id &&
      hasTimedReplyPromptForHeroineMessage(timedOkPromptLogs, input.messages, message)
    ) ? [{ message }] : []
  })
  const hasUserBackedHeroineChatReply = userBackedHeroineChatReplyEntries.length > 0
  const hasPassiveReplyActionDecision = userBackedHeroineChatReplyEntries.some(({ message }) =>
    hasPassiveReplyActionDecisionForHeroineMessage(actionDecisionLogs, input.messages, message),
  )
  const eventsById = new Map(input.events.map((event) => [event.id, event]))
  const candidatesById = new Map(input.candidates.map((candidate) => [candidate.id, candidate]))
  const eventBackedCandidateIds = new Set(
    input.candidates
      .filter((candidate) =>
        (candidate.status === 'shown' || candidate.status === 'opened' || candidate.status === 'completed') &&
        eventsById.has(candidate.eventId),
      )
      .map((candidate) => candidate.id),
  )
  const openedEventBackedProactiveSessionEntries = input.sessions.flatMap((session) => {
    const candidate = candidatesById.get(session.candidateId)
    const isOpenedEventBackedSession =
      eventsById.has(session.eventId) &&
      candidate?.eventId === session.eventId &&
      (candidate.status === 'opened' || candidate.status === 'completed') &&
      hasSessionOpeningMessageForEvent(session)
    return isOpenedEventBackedSession && candidate ? [{ candidate, session }] : []
  })
  const hasOpenedEventBackedProactiveSession = openedEventBackedProactiveSessionEntries.length > 0
  const hasDecisionForOpenedEventBackedSession = openedEventBackedProactiveSessionEntries.some(({ candidate, session }) =>
    hasCandidateReadyDecisionForSession(input.decisions, candidate, session),
  )
  const hasShowProactiveTeaserActionDecision = openedEventBackedProactiveSessionEntries.some(({ candidate, session }) =>
    hasShowProactiveTeaserActionDecisionForSession(actionDecisionLogs, candidate, session),
  )
  const hasOpenProactiveActionDecision = openedEventBackedProactiveSessionEntries.some(({ candidate, session }) =>
    hasOpenProactiveChatActionDecisionForSession(actionDecisionLogs, candidate, session),
  )
  const hasContinueProactiveActionDecision = openedEventBackedProactiveSessionEntries.some(({ session }) =>
    hasContinueProactiveChatActionDecisionForSession(actionDecisionLogs, input.messages, session),
  )
  const hasProactiveOpeningAIEvidence = openedEventBackedProactiveSessionEntries.some(({ candidate, session }) =>
    hasTimedProactiveTeaserPromptForCandidate(timedOkPromptLogs, candidate) &&
    hasTimedProactiveSessionPromptForSession(timedOkPromptLogs, candidate, session),
  )
  const hasProactiveContinuationAIEvidence = openedEventBackedProactiveSessionEntries.some(({ session }) =>
    hasTimedProactiveContinuationPromptForSession(timedOkPromptLogs, input.messages, session),
  )
  const hasProactivePath =
    hasDecisionForOpenedEventBackedSession &&
    hasShowProactiveTeaserActionDecision &&
    hasOpenProactiveActionDecision &&
    hasContinueProactiveActionDecision &&
    hasOpenedEventBackedProactiveSession
  const hasProactiveAIEvidence = openedEventBackedProactiveSessionEntries.some(({ candidate, session }) =>
    hasTimedProactiveTeaserPromptForCandidate(timedOkPromptLogs, candidate) &&
    hasTimedProactiveSessionPromptForSession(timedOkPromptLogs, candidate, session) &&
    hasTimedProactiveContinuationPromptForSession(timedOkPromptLogs, input.messages, session),
  )
  const usableDayEvents = input.events.filter(isUsableDayEvent)
  const aiBackedUsableDayEventCount = usableDayEvents.filter((event) =>
    hasTimedDayPlanningPromptForEvent(timedOkPromptLogs, event),
  ).length
  const latestVoicePresentation = latestMessageBoundHeroinePresentation
  const hasLatestRealVoice = latestVoicePresentation ? isRealProductTTSProvider(latestVoicePresentation.voice.provider) : false
  const readyRealPresentationCount = hasLatestRealVoice && latestVoicePresentation?.voice.status === 'ready' ? 1 : 0
  const hasReadyNonRealVoice = latestVoicePresentation?.voice.status === 'ready' && !hasLatestRealVoice
  const failedRealVoice = hasLatestRealVoice && latestVoicePresentation?.voice.status === 'failed'
  const hasAudioAsset = hasLatestRealVoice && latestVoicePresentation?.voice.status === 'ready' && hasVoiceAudioAsset(latestVoicePresentation.voice)
  const hasLipSync = hasLatestRealVoice && latestVoicePresentation?.voice.status === 'ready' && (latestVoicePresentation.voice.visemes?.length ?? 0) > 0
  const hasInProgressPlaybackEvidence =
    hasLatestRealVoice &&
    latestVoicePresentation?.voice.status === 'ready' &&
    latestVoicePresentation.voice.playback?.status === 'playing'
  const hasEndedPlaybackStatus =
    hasLatestRealVoice &&
    latestVoicePresentation?.voice.status === 'ready' &&
    latestVoicePresentation.voice.playback?.status === 'ended'
  const hasCompletedPlaybackEvidence =
    hasEndedPlaybackStatus &&
    hasCompletedPlaybackTimingEvidence(latestVoicePresentation.voice.playback)
  const failedRealPlayback = hasLatestRealVoice && (
    latestVoicePresentation?.voice.playback?.status === 'failed' ||
    latestVoicePresentation?.voice.playback?.status === 'blocked'
  )
  const eventBackedFeedPostEntries = input.feedPosts.flatMap((post) => {
    const event = eventsById.get(post.eventId)
    return event?.publishedFeedPostId === post.id ? [{ event, post }] : []
  })
  const hasEventBackedFeedPost = eventBackedFeedPostEntries.some(({ event, post }) =>
    hasTimedFeedPostPromptForPost(timedOkPromptLogs, event, post),
  )
  const hasEventBackedFeedLike = eventBackedFeedPostEntries.some(({ post }) => post.liked && Boolean(post.likedAt))
  const hasEventBackedFeedBackflow = eventBackedFeedPostEntries.some(({ post }) => {
    const message = post.backflowMessageId ? messagesById.get(post.backflowMessageId) : undefined
    return (
      post.liked &&
      Boolean(post.likedAt) &&
      message?.role === 'heroine' &&
      message.source === 'feed_backflow' &&
      message.relatedEventId === post.eventId &&
      hasTimedFeedBackflowPromptForPost(timedOkPromptLogs, post, message)
    )
  })
  const hasConversationBackedMemory = input.memories.some((memory) =>
    hasTimedConversationBackedMemory(memory, messagesById, timedOkPromptLogs),
  )
  const hasPromptLogError = input.promptLogs.some((log) => log.status === 'error')
  const hasCompletePromptLogTiming = input.promptLogs.length > 0 && input.promptLogs.every(hasPromptLogTimingEvidence)
  const hasCompletePromptLogResponseEvidence =
    input.promptLogs.length > 0 &&
    input.promptLogs.every((log) => log.status !== 'ok' || hasPromptLogStructuredResponseEvidence(log))
  const hasTimedAIPromptEvidence = timedOkPromptLogs.some((log) =>
    productRuntimeAIKinds.has(log.kind) && hasProductPromptResponseEvidence(log)
  )

  return [
    {
      id: 'ai_runtime',
      label: 'AI runtime',
      detail: formatAIRuntimeDetail(input.aiMode, hasTimedAIPromptEvidence),
      status: input.aiMode === 'real' && hasTimedAIPromptEvidence ? 'passed' : 'waiting',
    },
    {
      id: 'reply_loop',
      label: 'reply loop',
      detail: formatReplyLoopDetail(hasUserBackedHeroineChatReply && promptKinds.has('reply'), hasPassiveReplyActionDecision),
      status: hasUserBackedHeroineChatReply && promptKinds.has('reply') && hasPassiveReplyActionDecision ? 'passed' : 'waiting',
    },
    {
      id: 'day_planning',
      label: 'day planning',
      detail: aiBackedUsableDayEventCount > 0
        ? `planned ${aiBackedUsableDayEventCount} usable AI-backed event(s)`
        : 'waiting for usable AI day event evidence',
      status: aiBackedUsableDayEventCount > 0 ? 'passed' : 'waiting',
    },
    {
      id: 'proactive_loop',
      label: 'proactive loop',
      detail: formatProactiveLoopDetail(
        hasProactivePath,
        hasProactiveAIEvidence,
        eventBackedCandidateIds.size > 0,
        hasOpenedEventBackedProactiveSession,
        hasDecisionForOpenedEventBackedSession,
        hasProactiveOpeningAIEvidence,
        hasShowProactiveTeaserActionDecision,
        hasOpenProactiveActionDecision,
        hasContinueProactiveActionDecision,
        hasProactiveContinuationAIEvidence,
      ),
      status: hasProactivePath && hasProactiveAIEvidence ? 'passed' : 'waiting',
    },
    {
      id: 'presentation_loop',
      label: 'presentation loop',
      detail: formatPresentationLoopDetail(
        latestMessageBoundHeroinePresentation ? 1 : 0,
        latestUsableLive2DPresentationCount,
        requiresRealLive2DRenderer,
        hasRealLive2DRenderer,
        hasCurrentLive2DPlanEvidence,
      ),
      status: latestUsableLive2DPresentationCount > 0 &&
        (!requiresRealLive2DRenderer || (hasRealLive2DRenderer && hasCurrentLive2DPlanEvidence))
        ? 'passed'
        : 'waiting',
    },
    {
      id: 'voice_loop',
      label: 'voice loop',
      detail: formatVoiceLoopDetail(input.ttsMode, readyRealPresentationCount, hasReadyNonRealVoice, hasAudioAsset, hasLipSync, hasCompletedPlaybackEvidence, hasEndedPlaybackStatus, hasInProgressPlaybackEvidence, failedRealVoice, failedRealPlayback),
      status: failedRealVoice || failedRealPlayback
        ? 'failed'
        : readyRealPresentationCount > 0 && input.ttsMode === 'real' && hasAudioAsset && hasLipSync && hasCompletedPlaybackEvidence
          ? 'passed'
          : 'waiting',
    },
    {
      id: 'feed_loop',
      label: 'feed loop',
      detail: formatFeedLoopDetail(
        promptKinds.has('feed_post'),
        promptKinds.has('feed_backflow'),
        hasEventBackedFeedPost,
        hasEventBackedFeedLike,
        hasEventBackedFeedBackflow,
      ),
      status: promptKinds.has('feed_post') && promptKinds.has('feed_backflow') && hasEventBackedFeedPost && hasEventBackedFeedLike && hasEventBackedFeedBackflow
        ? 'passed'
        : 'waiting',
    },
    {
      id: 'memory_relationship_loop',
      label: 'memory relationship',
      detail: formatMemoryRelationshipDetail(input.relationship, input.memories.length, promptKinds.has('memory_extraction'), hasConversationBackedMemory),
      status: input.relationship && input.memories.length > 0 && promptKinds.has('memory_extraction') && hasConversationBackedMemory ? 'passed' : 'waiting',
    },
    {
      id: 'promptlog_audit',
      label: 'PromptLog audit',
      detail: formatPromptLogAuditDetail(input.promptLogs.length, hasCompletePromptLogTiming, hasCompletePromptLogResponseEvidence),
      status: hasPromptLogError
        ? 'failed'
        : hasCompletePromptLogTiming && hasCompletePromptLogResponseEvidence
          ? 'passed'
          : 'waiting',
    },
  ]
}

function formatAIRuntimeDetail(aiMode: 'real' | 'unconfigured', hasTimedAIPromptEvidence: boolean): string {
  if (aiMode !== 'real') {
    return 'waiting for real AI config'
  }
  return hasTimedAIPromptEvidence
    ? 'real AI configured with timed product AI PromptLog and structured response evidence'
    : 'waiting for timed product AI PromptLog and structured response evidence'
}

function presentationTextMatchesMessage(presentation: ReplyPresentation, message: Message): boolean {
  const presentationText = presentation.text.trim()
  const messageText = message.text.trim()
  return presentationText.length > 0 && presentationText === messageText
}

function isProductHeroinePresentationMessage(message: Message | undefined): message is Message {
  return Boolean(message && message.role === 'heroine' && productConversationSources.has(message.source))
}

function selectLatestProductHeroineMessage(messages: Message[]): Message | undefined {
  return messages
    .filter(isProductHeroinePresentationMessage)
    .toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
}

function isProductConversationMessage(message: Message | undefined): message is Message {
  return Boolean(
    message &&
    (message.role === 'user' || message.role === 'heroine') &&
    productConversationSources.has(message.source),
  )
}

function hasUsableLive2DPresentationEvidence(presentation: ReplyPresentation): boolean {
  return hasProductPresentationLive2DEvidence(presentation)
}

function live2DPlanMatchesPresentation(
  plan: Live2DPerformancePlan | undefined,
  presentation: ReplyPresentation,
): boolean {
  return Boolean(
    plan &&
    plan.messageId === presentation.messageId &&
    plan.expression === presentation.live2d.expression &&
    plan.enterMotion === presentation.live2d.enterMotion &&
    plan.speakingMotion === presentation.live2d.speakingMotion &&
    plan.exitMotion === presentation.live2d.exitMotion,
  )
}

function hasVoiceAudioAsset(voice: ReplyPresentation['voice']): boolean {
  return Boolean(voice.audioBlobId || voice.audioUrl)
}

function hasProductPromptResponseEvidence(log: PromptLog): boolean {
  const response = log.response
  if (!isRecord(response)) {
    return false
  }

  switch (log.kind) {
    case 'reply':
    case 'feed_post':
    case 'feed_backflow':
      return typeof response.text === 'string' && response.text.trim().length > 0
    case 'day_planning':
      return Array.isArray(response.events) && response.events.some(isRecord)
    case 'proactive_teaser':
      return typeof response.teaser === 'string' && response.teaser.trim().length > 0
    case 'proactive_session':
      return (
        Array.isArray(response.openingMessages) &&
        response.openingMessages.some((message) =>
          isRecord(message) &&
          typeof message.text === 'string' &&
          message.text.trim().length > 0
        )
      )
    default:
      return false
  }
}

function hasTimedReplyPromptForHeroineMessage(
  promptLogs: PromptLog[],
  messages: Message[],
  heroineMessage: Message,
): boolean {
  const userMessage = findLatestEarlierUserChatMessage(messages, heroineMessage)
  const userMessageTime = userMessage ? toFiniteTime(userMessage.createdAt) : undefined
  const heroineMessageTime = toFiniteTime(heroineMessage.createdAt)
  if (!userMessage || userMessageTime === undefined || heroineMessageTime === undefined) {
    return false
  }
  return promptLogs.some((log) => {
    if (log.kind !== 'reply') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= userMessageTime &&
      promptTime <= heroineMessageTime &&
      promptLogRequestIncludes(log, { source: 'chat', userMessageId: userMessage.id }) &&
      promptLogResponseMatchesText(log, heroineMessage.text)
    )
  })
}

function promptLogResponseMatchesText(log: PromptLog, text: string): boolean {
  const response = log.response
  if (!isRecord(response) || typeof response.text !== 'string') {
    return false
  }

  const responseText = response.text.trim()
  const expectedText = text.trim()
  return responseText.length > 0 && responseText === expectedText
}

function hasTimedProactiveSessionPromptForSession(
  promptLogs: PromptLog[],
  candidate: ProactiveCandidate,
  session: ProactiveSession,
): boolean {
  const candidateTime = toFiniteTime(candidate.createdAt)
  const sessionTime = toFiniteTime(session.createdAt)
  if (candidateTime === undefined || sessionTime === undefined) {
    return false
  }
  return promptLogs.some((log) => {
    if (log.kind !== 'proactive_session') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= candidateTime &&
      promptTime <= sessionTime &&
      promptLogRequestIncludes(log, { candidateId: candidate.id, eventId: session.eventId }) &&
      promptLogResponseMatchesSessionOpening(log, session)
    )
  })
}

function hasTimedProactiveContinuationPromptForSession(
  promptLogs: PromptLog[],
  messages: Message[],
  session: ProactiveSession,
): boolean {
  const pair = findLatestProactiveContinuationPair(messages, session)
  const userMessageTime = pair ? toFiniteTime(pair.userMessage.createdAt) : undefined
  const heroineMessageTime = pair ? toFiniteTime(pair.heroineMessage.createdAt) : undefined
  if (!pair || userMessageTime === undefined || heroineMessageTime === undefined) {
    return false
  }

  return promptLogs.some((log) => {
    if (log.kind !== 'reply') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= userMessageTime &&
      promptTime <= heroineMessageTime &&
      promptLogRequestIncludes(log, { sessionId: session.id }) &&
      promptLogResponseMatchesText(log, pair.heroineMessage.text)
    )
  })
}

function hasCandidateReadyDecisionForSession(
  decisions: ProactiveDecisionLog[],
  candidate: ProactiveCandidate,
  session: ProactiveSession,
): boolean {
  const candidateTime = toFiniteTime(candidate.createdAt)
  const sessionTime = toFiniteTime(session.createdAt)
  if (candidateTime === undefined || sessionTime === undefined) {
    return false
  }

  return decisions.some((decision) => {
    const decisionTime = toFiniteTime(decision.createdAt)
    return (
      decision.reason === 'candidate_ready' &&
      decisionTime !== undefined &&
      decisionTime >= candidateTime &&
      decisionTime <= sessionTime &&
      (
        decision.bestCandidateId === candidate.id ||
        decision.candidateIds.includes(candidate.id)
      )
    )
  })
}

function hasPassiveReplyActionDecisionForHeroineMessage(
  actionDecisionLogs: ActionDecisionLog[],
  messages: Message[],
  heroineMessage: Message,
): boolean {
  const userMessage = findLatestEarlierUserChatMessage(messages, heroineMessage)
  const userMessageTime = userMessage ? toFiniteTime(userMessage.createdAt) : undefined
  const heroineMessageTime = toFiniteTime(heroineMessage.createdAt)
  if (!userMessage || userMessageTime === undefined || heroineMessageTime === undefined) {
    return false
  }

  return actionDecisionLogs.some((decision) => {
    const decisionTime = toFiniteTime(decision.createdAt)
    return (
      decision.phase === 'passive_reply' &&
      decision.action === 'reply_text' &&
      decision.toolName === 'reply' &&
      decision.targetIds.includes(userMessage.id) &&
      decisionTime !== undefined &&
      decisionTime >= userMessageTime &&
      decisionTime <= heroineMessageTime
    )
  })
}

function hasOpenProactiveChatActionDecisionForSession(
  actionDecisionLogs: ActionDecisionLog[],
  candidate: ProactiveCandidate,
  session: ProactiveSession,
): boolean {
  const candidateTime = toFiniteTime(candidate.createdAt)
  const sessionTime = toFiniteTime(session.createdAt)
  if (candidateTime === undefined || sessionTime === undefined) {
    return false
  }

  return actionDecisionLogs.some((decision) => {
    const decisionTime = toFiniteTime(decision.createdAt)
    return (
      decision.phase === 'proactive_open' &&
      decision.action === 'open_proactive_chat' &&
      decision.toolName === 'open_proactive_chat' &&
      decision.targetIds.includes(candidate.id) &&
      decision.targetIds.includes(session.eventId) &&
      decisionTime !== undefined &&
      decisionTime >= candidateTime &&
      decisionTime <= sessionTime
    )
  })
}

function hasContinueProactiveChatActionDecisionForSession(
  actionDecisionLogs: ActionDecisionLog[],
  messages: Message[],
  session: ProactiveSession,
): boolean {
  const pair = findLatestProactiveContinuationPair(messages, session)
  const userMessageTime = pair ? toFiniteTime(pair.userMessage.createdAt) : undefined
  const heroineMessageTime = pair ? toFiniteTime(pair.heroineMessage.createdAt) : undefined
  if (!pair || userMessageTime === undefined || heroineMessageTime === undefined) {
    return false
  }

  return actionDecisionLogs.some((decision) => {
    const decisionTime = toFiniteTime(decision.createdAt)
    return (
      decision.phase === 'proactive_continue' &&
      decision.action === 'continue_proactive_chat' &&
      decision.toolName === 'continue_proactive_chat' &&
      decision.targetIds.includes(session.id) &&
      decision.targetIds.includes(session.eventId) &&
      decisionTime !== undefined &&
      decisionTime >= userMessageTime &&
      decisionTime <= heroineMessageTime
    )
  })
}

function hasShowProactiveTeaserActionDecisionForSession(
  actionDecisionLogs: ActionDecisionLog[],
  candidate: ProactiveCandidate,
  session: ProactiveSession,
): boolean {
  const candidateTime = toFiniteTime(candidate.createdAt)
  const sessionTime = toFiniteTime(session.createdAt)
  if (candidateTime === undefined || sessionTime === undefined) {
    return false
  }

  return actionDecisionLogs.some((decision) => {
    const decisionTime = toFiniteTime(decision.createdAt)
    return (
      decision.phase === 'proactive_tick' &&
      decision.action === 'show_proactive_teaser' &&
      decision.toolName === 'show_proactive_teaser' &&
      decision.targetIds.includes(candidate.id) &&
      decision.targetIds.includes(candidate.eventId) &&
      decisionTime !== undefined &&
      decisionTime >= candidateTime &&
      decisionTime <= sessionTime
    )
  })
}

function promptLogResponseMatchesSessionOpening(log: PromptLog, session: ProactiveSession): boolean {
  const response = log.response
  if (!isRecord(response) || !Array.isArray(response.openingMessages)) {
    return false
  }

  const sessionOpeningTexts = new Set(
    session.openingMessages
      .filter((message) => message.role === 'heroine' && message.source === 'proactive')
      .map((message) => message.text.trim())
      .filter((text) => text.length > 0),
  )
  if (sessionOpeningTexts.size === 0) {
    return false
  }

  return response.openingMessages.some((openingMessage) =>
    isRecord(openingMessage) &&
    typeof openingMessage.text === 'string' &&
    sessionOpeningTexts.has(openingMessage.text.trim())
  )
}

function hasSessionOpeningMessageForEvent(session: ProactiveSession): boolean {
  const sessionTime = toFiniteTime(session.createdAt)
  if (sessionTime === undefined) {
    return false
  }

  return session.openingMessages.some((message) => {
    const messageTime = toFiniteTime(message.createdAt)
    return (
      message.role === 'heroine' &&
      message.source === 'proactive' &&
      message.relatedEventId === session.eventId &&
      messageTime !== undefined &&
      messageTime >= sessionTime
    )
  })
}

function hasTimedProactiveTeaserPromptForCandidate(promptLogs: PromptLog[], candidate: ProactiveCandidate): boolean {
  const candidateTime = toFiniteTime(candidate.createdAt)
  const teaser = candidate.teaser?.trim()
  if (candidateTime === undefined || !teaser) {
    return false
  }
  return promptLogs.some((log) => {
    if (log.kind !== 'proactive_teaser') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime <= candidateTime &&
      promptLogRequestIncludes(log, { candidateId: candidate.id }) &&
      promptLogResponseMatchesTeaser(log, teaser)
    )
  })
}

function promptLogResponseMatchesTeaser(log: PromptLog, teaser: string): boolean {
  const response = log.response
  return isRecord(response) && response.teaser === teaser
}

function hasTimedDayPlanningPromptForEvent(promptLogs: PromptLog[], event: HerDayEvent): boolean {
  return promptLogs.some((log) => log.kind === 'day_planning' && promptLogResponseIncludesEvent(log, event))
}

function promptLogResponseIncludesEvent(log: PromptLog, event: HerDayEvent): boolean {
  const response = log.response
  if (!isRecord(response) || !Array.isArray(response.events)) {
    return false
  }
  return response.events.some((responseEvent) =>
    isRecord(responseEvent) &&
    responseEvent.id === event.id &&
    responseEventMatchesStoredEvent(responseEvent, event)
  )
}

function responseEventMatchesStoredEvent(responseEvent: Record<string, unknown>, event: HerDayEvent): boolean {
  const timeWindow = responseEvent.timeWindow
  return (
    isRecord(timeWindow) &&
    timeWindow.start === event.timeWindow.start &&
    timeWindow.end === event.timeWindow.end &&
    responseEvent.title === event.title &&
    responseEvent.summary === event.summary
  )
}

function hasTimedFeedPostPromptForPost(
  promptLogs: PromptLog[],
  event: HerDayEvent,
  post: FeedPost,
): boolean {
  const eventStart = toFiniteTime(event.timeWindow.start)
  const postTime = toFiniteTime(post.createdAt)
  if (eventStart === undefined || postTime === undefined) {
    return false
  }
  return promptLogs.some((log) => {
    if (log.kind !== 'feed_post') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= eventStart &&
      promptTime <= postTime &&
      promptLogRequestIncludes(log, { eventId: event.id }) &&
      promptLogResponseMatchesText(log, post.text)
    )
  })
}

function hasTimedFeedBackflowPromptForPost(
  promptLogs: PromptLog[],
  post: FeedPost,
  message: Message,
): boolean {
  const postTime = toFiniteTime(post.createdAt)
  const likedTime = post.likedAt ? toFiniteTime(post.likedAt) : undefined
  const messageTime = toFiniteTime(message.createdAt)
  const startTime = likedTime ?? postTime
  if (startTime === undefined || messageTime === undefined) {
    return false
  }
  return promptLogs.some((log) => {
    if (log.kind !== 'feed_backflow') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= startTime &&
      promptTime <= messageTime &&
      promptLogRequestIncludes(log, { feedPostId: post.id, eventId: post.eventId }) &&
      promptLogResponseMatchesText(log, message.text)
    )
  })
}

function hasTimedConversationBackedMemory(
  memory: Memory,
  messagesById: Map<string, Message>,
  promptLogs: PromptLog[],
): boolean {
  const evidenceMessageEntries = memory.evidenceMessageIds
    .map((messageId) => messagesById.get(messageId))
    .filter(isProductConversationMessage)
    .flatMap((message) => {
      const time = toFiniteTime(message.createdAt)
      return time === undefined ? [] : [{ message, time }]
    })
  if (evidenceMessageEntries.length === 0) {
    return false
  }
  const memoryTime = toFiniteTime(memory.lastUsedAt ?? memory.createdAt)
  if (memoryTime === undefined) {
    return false
  }
  const latestEvidenceMessage = evidenceMessageEntries
    .toSorted((left, right) => right.time - left.time)[0]
  return promptLogs.some((log) => {
    if (log.kind !== 'memory_extraction') {
      return false
    }
    const promptTime = toFiniteTime(log.startedAt)
    return (
      promptTime !== undefined &&
      promptTime >= latestEvidenceMessage.time &&
      promptTime <= memoryTime &&
      promptLogRequestIncludesEvidenceMessage(log, latestEvidenceMessage.message.id) &&
      promptLogResponseIncludesMemory(log, memory)
    )
  })
}

function promptLogResponseIncludesMemory(log: PromptLog, memory: Memory): boolean {
  const response = log.response
  if (!isRecord(response) || !Array.isArray(response.memories)) {
    return false
  }

  const expectedSummary = memory.summary.trim()
  if (expectedSummary.length === 0) {
    return false
  }

  return response.memories.some((responseMemory) =>
    isRecord(responseMemory) &&
    responseMemory.kind === memory.kind &&
    typeof responseMemory.summary === 'string' &&
    responseMemory.summary.trim() === expectedSummary
  )
}

function findLatestEarlierUserChatMessage(messages: Message[], heroineMessage: Message): Message | undefined {
  const heroineMessageTime = new Date(heroineMessage.createdAt).getTime()
  if (!Number.isFinite(heroineMessageTime)) {
    return undefined
  }
  return messages
    .filter((message) => message.role === 'user' && message.source === 'chat')
    .filter((message) => {
      const messageTime = toFiniteTime(message.createdAt)
      return messageTime !== undefined && messageTime <= heroineMessageTime
    })
    .toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]
}

function findLatestProactiveContinuationPair(
  messages: Message[],
  session: ProactiveSession,
): { userMessage: Message; heroineMessage: Message } | undefined {
  const sessionTime = toFiniteTime(session.createdAt)
  if (sessionTime === undefined) {
    return undefined
  }

  const heroineMessages = messages
    .filter((message) =>
      message.role === 'heroine' &&
      message.source === 'proactive' &&
      message.relatedEventId === session.eventId
    )
    .map((message) => ({ message, time: toFiniteTime(message.createdAt) }))
    .filter((entry): entry is { message: Message; time: number } =>
      entry.time !== undefined && entry.time > sessionTime
    )
    .toSorted((left, right) => right.time - left.time)

  for (const { message: heroineMessage, time: heroineTime } of heroineMessages) {
    const userMessage = messages
      .filter((message) =>
        message.role === 'user' &&
        message.source === 'proactive' &&
        message.relatedEventId === session.eventId
      )
      .map((message) => ({ message, time: toFiniteTime(message.createdAt) }))
      .filter((entry): entry is { message: Message; time: number } =>
        entry.time !== undefined &&
        entry.time >= sessionTime &&
        entry.time <= heroineTime
      )
      .toSorted((left, right) => right.time - left.time)[0]?.message

    if (userMessage) {
      return { userMessage, heroineMessage }
    }
  }

  return undefined
}

function toFiniteTime(value: string | undefined): number | undefined {
  if (!value) {
    return undefined
  }
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : undefined
}

function promptLogRequestIncludes(log: PromptLog, expected: Record<string, string>): boolean {
  const request = log.request
  if (!isRecord(request)) {
    return false
  }
  return Object.entries(expected).every(([key, value]) => request[key] === value)
}

function promptLogRequestIncludesEvidenceMessage(log: PromptLog, evidenceMessageId: string): boolean {
  const request = log.request
  return (
    isRecord(request) &&
    Array.isArray(request.evidenceMessageIds) &&
    request.evidenceMessageIds.includes(evidenceMessageId)
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasPromptLogTimingEvidence(log: PromptLog): boolean {
  return Boolean(log.finishedAt) && typeof log.durationMs === 'number' && Number.isFinite(log.durationMs)
}

function isUsableDayEvent(event: HerDayEvent): boolean {
  if (event.status === 'dismissed') {
    return false
  }
  const start = new Date(event.timeWindow.start).getTime()
  const end = new Date(event.timeWindow.end).getTime()
  return Number.isFinite(start) && Number.isFinite(end) && start < end
}

function formatPromptLogAuditDetail(
  promptLogCount: number,
  hasCompletePromptLogTiming: boolean,
  hasCompletePromptLogResponseEvidence: boolean,
): string {
  if (promptLogCount === 0) {
    return 'waiting for PromptLog evidence'
  }
  if (!hasCompletePromptLogTiming) {
    return 'waiting for PromptLog timing evidence'
  }
  if (!hasCompletePromptLogResponseEvidence) {
    return 'waiting for structured PromptLog response evidence'
  }
  return `${promptLogCount} prompt log(s) with timing and structured responses`
}

function formatMemoryRelationshipDetail(
  relationship: RelationshipState | undefined,
  memoryCount: number,
  hasMemoryExtractionPrompt: boolean,
  hasConversationBackedMemory: boolean,
): string {
  if (relationship && memoryCount > 0 && hasMemoryExtractionPrompt && hasConversationBackedMemory) {
    return `${relationship.stage} / ${memoryCount} memory item(s) backed by conversation`
  }
  if (relationship && memoryCount > 0 && hasMemoryExtractionPrompt) {
    return 'waiting for conversation-backed memory evidence'
  }
  return 'waiting for relationship update and extracted memory'
}

function formatPresentationLoopDetail(
  messageBoundCount: number,
  usableLive2DCount: number,
  requiresRealLive2DRenderer = false,
  hasRealLive2DRenderer = false,
  hasCurrentLive2DPlanEvidence = false,
): string {
  if (usableLive2DCount > 0 && requiresRealLive2DRenderer && !hasRealLive2DRenderer) {
    return 'waiting for real Live2D renderer evidence'
  }
  if (usableLive2DCount > 0 && requiresRealLive2DRenderer && !hasCurrentLive2DPlanEvidence) {
    return 'waiting for current Live2D plan evidence'
  }
  if (usableLive2DCount > 0) {
    return `recorded ${usableLive2DCount} usable Live2D presentation(s)`
  }
  if (messageBoundCount > 0) {
    return 'waiting for usable Live2D presentation evidence'
  }
  return 'waiting for message-bound ReplyPresentation'
}

function formatPresentationRuntimeDetail(
  messageBoundCount: number,
  usableLive2DCount: number,
  requiresRealLive2DRenderer = false,
  hasRealLive2DRenderer = false,
): string {
  if (usableLive2DCount > 0 && requiresRealLive2DRenderer && !hasRealLive2DRenderer) {
    return 'waiting for real Live2D renderer evidence'
  }
  if (usableLive2DCount > 0) {
    return `recorded ${usableLive2DCount} usable Live2D`
  }
  if (messageBoundCount > 0) {
    return 'waiting for usable Live2D presentation evidence'
  }
  return 'missing message-bound ReplyPresentation'
}

function formatFeedLoopDetail(
  hasFeedPostPrompt: boolean,
  hasFeedBackflowPrompt: boolean,
  hasEventBackedFeedPost: boolean,
  hasEventBackedFeedLike: boolean,
  hasEventBackedFeedBackflow: boolean,
): string {
  if (
    hasFeedPostPrompt &&
    hasFeedBackflowPrompt &&
    hasEventBackedFeedPost &&
    hasEventBackedFeedLike &&
    hasEventBackedFeedBackflow
  ) {
    return 'feed post, user like, and private backflow are event-backed'
  }
  return 'waiting for event-backed feed post, user like, and backflow message evidence'
}

function formatReplyLoopDetail(hasReplyEvidence: boolean, hasPassiveReplyActionDecision: boolean): string {
  if (hasReplyEvidence && hasPassiveReplyActionDecision) {
    return 'user chat produced a bound heroine reply through LocalBrain action decision'
  }
  if (hasReplyEvidence) {
    return 'waiting for passive reply action decision evidence'
  }
  return 'waiting for user-to-heroine chat reply evidence'
}

function formatProactiveLoopDetail(
  hasProactivePath: boolean,
  hasProactiveAIEvidence: boolean,
  hasEventBackedProactiveEvidence: boolean,
  hasOpenedEventBackedProactiveSession: boolean,
  hasProactiveDecision: boolean,
  hasProactiveOpeningAIEvidence: boolean,
  hasShowProactiveTeaserActionDecision: boolean,
  hasOpenProactiveActionDecision: boolean,
  hasContinueProactiveActionDecision: boolean,
  hasProactiveContinuationAIEvidence: boolean,
): string {
  if (hasProactivePath && hasProactiveAIEvidence) {
    return 'scheduler showed a proactive teaser, user opened an AI-backed session, and the session continued'
  }
  if (!hasEventBackedProactiveEvidence) {
    return 'waiting for event-backed proactive decision/candidate/session evidence'
  }
  if (!hasOpenedEventBackedProactiveSession || !hasProactiveOpeningAIEvidence) {
    return 'waiting for event-backed proactive session and AI session evidence'
  }
  if (hasProactiveDecision && hasOpenProactiveActionDecision && !hasShowProactiveTeaserActionDecision) {
    return 'waiting for proactive teaser action decision evidence'
  }
  if (hasProactiveDecision && !hasOpenProactiveActionDecision) {
    return 'waiting for open proactive chat action decision evidence'
  }
  if (hasProactiveDecision && hasShowProactiveTeaserActionDecision && hasOpenProactiveActionDecision && (!hasContinueProactiveActionDecision || !hasProactiveContinuationAIEvidence)) {
    return 'waiting for proactive continuation action decision and reply evidence'
  }
  return 'waiting for proactive decision and prompt/session evidence'
}

export function selectRecentProductPromptLogs(promptLogs: PromptLog[], limit = 5): PromptLog[] {
  return promptLogs
    .toSorted((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())
    .slice(0, limit)
}

export function formatPromptLogDuration(durationMs: number): string {
  return `${Math.max(0, Math.round(durationMs))} ms`
}

function buildPromptEvidenceItem(
  promptLogs: PromptLog[],
  kind: PromptLog['kind'],
  label: string,
): ProductRuntimeEvidenceItem {
  const latest = selectLatestPromptLogForKind(promptLogs, kind)
  if (!latest) {
    return { id: kind, label, detail: 'waiting', tone: 'waiting' }
  }
  if (latest.status === 'ok' && !hasPromptLogTimingEvidence(latest)) {
    return { id: kind, label, detail: 'waiting for PromptLog timing evidence', tone: 'waiting' }
  }
  if (latest.status === 'ok' && !hasPromptLogStructuredResponseEvidence(latest)) {
    return { id: kind, label, detail: 'waiting for structured PromptLog response evidence', tone: 'waiting' }
  }

  return {
    id: kind,
    label,
    detail: formatPromptLogStatusDetail(latest),
    tone: latest.status === 'ok' ? 'ok' : 'error',
  }
}

function selectLatestPromptLogForKind(promptLogs: PromptLog[], kind: PromptLog['kind']): PromptLog | undefined {
  return promptLogs
    .filter((log) => log.kind === kind)
    .toSorted((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())[0]
}

function hasPromptLogStructuredResponseEvidence(log: PromptLog): boolean {
  const response = log.response
  if (!isRecord(response)) {
    return false
  }

  switch (log.kind) {
    case 'reply':
    case 'feed_post':
    case 'feed_backflow':
      return typeof response.text === 'string' && response.text.trim().length > 0
    case 'day_planning':
      return Array.isArray(response.events)
    case 'memory_extraction':
    case 'state_extraction':
      return Array.isArray(response.memories)
    case 'proactive_teaser':
      return typeof response.teaser === 'string' && response.teaser.trim().length > 0
    case 'proactive_session':
      return (
        Array.isArray(response.openingMessages) &&
        response.openingMessages.some((message) =>
          isRecord(message) &&
          typeof message.text === 'string' &&
          message.text.trim().length > 0
        )
      )
    case 'passive_planner':
      return (
        typeof response.action === 'string' &&
        isRecord(response.contextPlan) &&
        Array.isArray(response.contextPlan.allowedSourceIds)
      )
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

function formatVoiceSummary(voice: ReplyPresentation['voice']): string {
  const request = voice.requestId ? ` / req ${voice.requestId}` : ''
  const playback = voice.playback ? ` / ${formatVoicePlaybackEvidence(voice.playback)}` : ''
  return `${voice.status} / ${formatVoiceProviderForEvidence(voice)}${request}${playback}`
}

function formatVoicePlaybackEvidence(playback: NonNullable<ReplyPresentation['voice']['playback']>): string {
  const details = [`playback ${playback.status}`]
  if (playback.status === 'ended') {
    details.push(hasCompletedPlaybackTimingEvidence(playback) ? 'timing recorded' : 'timing missing')
  }
  return details.join(' / ')
}

function formatVoiceProviderForEvidence(voice: ReplyPresentation['voice']): string {
  if (voice.status === 'skipped' && !isRealProductTTSProvider(voice.provider)) {
    return '未配置真实 TTS'
  }
  return voice.provider
}

function presentationVoiceTone(voice: ReplyPresentation['voice']): ProductRuntimeEvidenceItem['tone'] {
  if (
    voice.status === 'failed' ||
    voice.playback?.status === 'failed' ||
    voice.playback?.status === 'blocked'
  ) {
    return 'error'
  }
  if (
    voice.status === 'ready' &&
    isRealProductTTSProvider(voice.provider) &&
    hasVoiceAudioAsset(voice) &&
    (voice.visemes?.length ?? 0) > 0 &&
    hasCompletedPlaybackTimingEvidence(voice.playback)
  ) {
    return 'ok'
  }
  return 'waiting'
}

function formatVoiceLoopDetail(
  ttsMode: 'real' | 'skipped',
  readyRealPresentationCount: number,
  hasReadyNonRealVoice: boolean,
  hasAudioAsset: boolean,
  hasLipSync: boolean,
  hasPlaybackEvidence: boolean,
  hasEndedPlaybackStatus: boolean,
  hasInProgressPlaybackEvidence: boolean,
  failedRealVoice: boolean,
  failedRealPlayback: boolean,
): string {
  if (failedRealVoice) {
    return 'voice synthesis failed'
  }
  if (failedRealPlayback) {
    return 'voice playback failed or blocked'
  }
  if (readyRealPresentationCount > 0 && ttsMode === 'real') {
    if (!hasAudioAsset) {
      return 'waiting for audio asset evidence'
    }
    if (!hasLipSync) {
      return 'waiting for lip-sync viseme evidence'
    }
    if (hasPlaybackEvidence) {
      return 'ready voice with lip sync and playback on latest real presentation'
    }
    if (hasEndedPlaybackStatus) {
      return 'waiting for playback timing evidence'
    }
    return hasInProgressPlaybackEvidence ? 'waiting for completed playback evidence' : 'waiting for playback evidence'
  }
  if (ttsMode === 'real' && hasReadyNonRealVoice) {
    return 'waiting for real TTS provider evidence'
  }
  return ttsMode === 'real' ? 'waiting for real TTS output' : 'waiting for real TTS config'
}

function hasCompletedPlaybackTimingEvidence(playback: ReplyPresentation['voice']['playback']): boolean {
  if (!playback || playback.status !== 'ended') {
    return false
  }
  const startedAt = toFiniteTime(playback.startedAt)
  const endedAt = toFiniteTime(playback.endedAt)
  return startedAt !== undefined && endedAt !== undefined && endedAt >= startedAt
}
