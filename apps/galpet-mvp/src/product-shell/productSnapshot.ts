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
import type { InAppPromptView } from '../platform/PlatformAdapter'
import type { ProductShellRuntime } from './productRuntime'

export type ProductSnapshot = {
  messages: Message[]
  events: HerDayEvent[]
  candidates: ProactiveCandidate[]
  sessions: ProactiveSession[]
  decisions: ProactiveDecisionLog[]
  actionDecisionLogs: ActionDecisionLog[]
  presentations: ReplyPresentation[]
  promptLogs: PromptLog[]
  feedPosts: FeedPost[]
  memories: Memory[]
  relationship?: RelationshipState
  prompt?: InAppPromptView
  activeSession?: ProactiveSession
}

export const emptyProductSnapshot: ProductSnapshot = {
  messages: [],
  events: [],
  candidates: [],
  sessions: [],
  decisions: [],
  actionDecisionLogs: [],
  presentations: [],
  promptLogs: [],
  feedPosts: [],
  memories: [],
}

export async function loadProductSnapshot(runtime: ProductShellRuntime, storage = runtime.storage): Promise<ProductSnapshot> {
  const [messages, events, candidates, sessions, decisions, actionDecisionLogs, presentations, promptLogs, feedPosts, memories, relationship] = await Promise.all([
    storage.messages.list(),
    storage.herDayEvents.list(),
    storage.proactiveCandidates.list(),
    storage.proactiveSessions.list(),
    storage.proactiveDecisionLogs.list(),
    storage.actionDecisionLogs.list(),
    storage.replyPresentations.list(),
    storage.promptLogs.list(),
    storage.feedPosts.list(),
    storage.memories.list(),
    storage.relationship.get(),
  ])
  const sortedSessions = sessions.toSorted(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
  )
  const messageTimeById = new Map(messages.map((message) => [message.id, new Date(message.createdAt).getTime()]))
  const activeSession = sortedSessions.find((session) => session.status !== 'ended')
  const prompt = runtime.platform.selectInAppPrompt({
    events,
    candidates,
    heroineName: runtime.summary.persona.name,
  })

  return {
    messages: messages.toSorted((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()),
    events: events.toSorted((left, right) => new Date(left.timeWindow.start).getTime() - new Date(right.timeWindow.start).getTime()),
    candidates: candidates.toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    sessions: sortedSessions,
    decisions: decisions.toSorted((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()),
    actionDecisionLogs: actionDecisionLogs.toSorted((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()),
    presentations: presentations.toSorted(
      (left, right) => (messageTimeById.get(left.messageId) ?? 0) - (messageTimeById.get(right.messageId) ?? 0),
    ),
    promptLogs: promptLogs.toSorted((left, right) => new Date(left.startedAt).getTime() - new Date(right.startedAt).getTime()),
    feedPosts: feedPosts.toSorted((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    memories: memories.toSorted((left, right) => getMemoryTime(right) - getMemoryTime(left)),
    relationship,
    prompt,
    activeSession,
  }
}

function getMemoryTime(memory: Memory): number {
  return new Date(memory.lastUsedAt ?? memory.createdAt).getTime()
}
