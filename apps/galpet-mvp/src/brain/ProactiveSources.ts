import { createId } from '../domain/ids'
import type {
  EnvironmentSignal,
  HerDayEvent,
  HeroineLifeState,
  Memory,
  Message,
  ProactiveSourceRun,
  RelationshipState,
  StoryArcState,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'

export type ProactiveSourceCollectInput = {
  now: string
  relationship: RelationshipState
  memories: Memory[]
  recentMessages: Message[]
  userProfile?: UserProfile
  userSchedule: UserScheduleItem[]
  storyArcs: StoryArcState[]
  environmentSignals: EnvironmentSignal[]
  heroineLifeState?: HeroineLifeState
}

export type ProactiveSourceCollectResult = {
  events: HerDayEvent[]
  runs: ProactiveSourceRun[]
}

export type ProactiveSourceOutput = {
  sourceId: string
  sourceLabel: string
  inputIds: string[]
  events: HerDayEvent[]
}

export type ProactiveSource = {
  id: string
  label: string
  collect(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'>
}

export type ProactiveSourceCollectOptions = {
  sources?: ProactiveSource[]
  includeDefaultSources?: boolean
}

export const defaultProactiveSources: ProactiveSource[] = [
  { id: 'user_schedule', label: '用户日程', collect: collectUserScheduleEvents },
  { id: 'promise', label: '约定提醒', collect: collectPromiseEvents },
  { id: 'weather', label: '天气', collect: collectWeatherEvents },
  { id: 'news', label: '新闻/兴趣源', collect: collectNewsEvents },
  { id: 'holiday', label: '节日/纪念日', collect: collectHolidayEvents },
  { id: 'social_circle', label: '朋友圈/社交动态', collect: collectSocialCircleEvents },
  { id: 'media_intent', label: '自拍/图片意图', collect: collectMediaIntentEvents },
  { id: 'story_arc', label: '好感度剧情', collect: collectStoryArcEvents },
  { id: 'recent_chat', label: '最近聊天后续', collect: collectRecentChatEvents },
]

export function collectProactiveSourceEvents(
  input: ProactiveSourceCollectInput,
  options?: ProactiveSourceCollectOptions,
): ProactiveSourceCollectResult {
  const sources = [
    ...(options?.includeDefaultSources === false ? [] : defaultProactiveSources),
    ...(options?.sources ?? []),
  ]
  const outputs = sources.map((source) => runProactiveSource(source, input))
  const runs: ProactiveSourceRun[] = outputs.map(({ output, error }) => ({
    id: createId('source_run'),
    sourceId: output.sourceId,
    sourceLabel: output.sourceLabel,
    status: error ? 'error' : 'ok',
    startedAt: input.now,
    finishedAt: input.now,
    durationMs: 0,
    inputIds: output.inputIds,
    outputCandidateIds: output.events.map((event) => event.id),
    ...(error ? { error } : {}),
  }))
  return {
    events: outputs.flatMap(({ output }) => output.events),
    runs,
  }
}

function runProactiveSource(
  source: ProactiveSource,
  input: ProactiveSourceCollectInput,
): { output: ProactiveSourceOutput; error?: string } {
  try {
    const output = source.collect(input)
    return {
      output: {
        sourceId: source.id,
        sourceLabel: source.label,
        inputIds: output.inputIds,
        events: output.events,
      },
    }
  } catch (error) {
    return {
      output: {
        sourceId: source.id,
        sourceLabel: source.label,
        inputIds: [],
        events: [],
      },
      error: error instanceof Error ? error.message : 'proactive source failed',
    }
  }
}

function collectUserScheduleEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const events = input.userSchedule
    .filter((item) => item.status === 'planned' || item.status === 'active')
    .filter((item) => Date.parse(item.timeWindow.end) >= Date.parse(input.now))
    .slice(0, 3)
    .map((item) => makeSourceEvent({
      now: input.now,
      sourceId: 'user_schedule',
      sourceLabel: '用户日程',
      id: `event_user_schedule_${item.id}`,
      title: `提醒：${item.title}`,
      summary: item.summary,
      contactDesire: clamp01(0.42 + item.importance * 0.48),
      interruptionRisk: clamp01(item.interruptionRisk * 0.5),
      contextIds: [item.id, ...item.memoryAnchors],
      tags: ['source:user_schedule', item.kind],
    }))
  return { inputIds: input.userSchedule.map((item) => item.id), events }
}

function collectPromiseEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const promiseMemories = input.memories.filter((memory) => memory.kind === 'promise').slice(0, 3)
  const events = promiseMemories.map((memory) => makeSourceEvent({
    now: input.now,
    sourceId: 'promise',
    sourceLabel: '约定提醒',
    id: `event_promise_${memory.id}`,
    title: '约定提醒',
    summary: memory.summary,
    contactDesire: clamp01(0.78 * memory.confidence),
    interruptionRisk: 0.22,
    contextIds: [memory.id],
    tags: ['source:promise', 'promise'],
  }))
  return { inputIds: promiseMemories.map((memory) => memory.id), events }
}

function collectWeatherEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const weatherSignals = input.environmentSignals
    .filter((signal) => signal.kind === 'weather')
    .filter((signal) => signal.relevance >= 0.55 || signal.tags.includes('rain'))
    .slice(0, 2)
  const events = weatherSignals.map((signal) => makeSourceEvent({
    now: input.now,
    sourceId: 'weather',
    sourceLabel: '天气',
    id: `event_weather_${signal.id}`,
    title: signal.title,
    summary: signal.summary,
    contactDesire: clamp01(0.35 + signal.relevance * 0.55),
    interruptionRisk: 0.14,
    contextIds: [signal.id],
    tags: ['source:weather', ...signal.tags],
    mediaIntents: signal.tags.includes('rain') ? [{ kind: 'note', description: '提醒用户出门带伞' }] : [],
  }))
  return { inputIds: weatherSignals.map((signal) => signal.id), events }
}

function collectNewsEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const interests = [
    ...(input.userProfile?.interests ?? []),
    ...(input.userProfile?.informationPreferences ?? []),
  ].join(' ').toLowerCase()
  const signals = input.environmentSignals
    .filter((signal) => signal.kind === 'news' || signal.kind === 'trend')
    .filter((signal) => isSignalRelevantToInterest(signal, interests))
    .slice(0, 3)
  const events = signals.map((signal) => makeSourceEvent({
    now: input.now,
    sourceId: 'news',
    sourceLabel: '新闻/兴趣源',
    id: `event_news_${signal.id}`,
    title: signal.title,
    summary: signal.summary,
    contactDesire: clamp01(0.24 + signal.relevance * 0.45),
    interruptionRisk: 0.28,
    contextIds: [signal.id],
    tags: ['source:news', ...signal.tags],
    mediaIntents: [{ kind: 'link', description: signal.title }],
  }))
  return { inputIds: signals.map((signal) => signal.id), events }
}

function collectHolidayEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const signals = input.environmentSignals
    .filter((signal) => signal.kind === 'holiday')
    .filter((signal) => signal.relevance >= 0.5)
    .slice(0, 3)
  const events = signals.map((signal) => makeSourceEvent({
    now: input.now,
    sourceId: 'holiday',
    sourceLabel: '节日/纪念日',
    id: `event_holiday_${signal.id}`,
    title: signal.title,
    summary: signal.summary,
    contactDesire: clamp01(0.34 + signal.relevance * 0.5),
    interruptionRisk: 0.2,
    contextIds: [signal.id],
    tags: ['source:holiday', ...signal.tags],
    mediaIntents: signal.tags.includes('photo') ? [{ kind: 'photo', description: `${signal.title} 相关的小照片` }] : [],
  }))
  return { inputIds: signals.map((signal) => signal.id), events }
}

function collectSocialCircleEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const signals = input.environmentSignals
    .filter((signal) => signal.kind === 'local_event' || signal.kind === 'trend')
    .filter((signal) => signal.tags.includes('social') || signal.tags.includes('friend') || signal.tags.includes('circle'))
    .filter((signal) => signal.relevance >= 0.45)
    .slice(0, 3)
  const events = signals.map((signal) => makeSourceEvent({
    now: input.now,
    sourceId: 'social_circle',
    sourceLabel: '朋友圈/社交动态',
    id: `event_social_${signal.id}`,
    title: signal.title,
    summary: signal.summary,
    contactDesire: clamp01(0.3 + signal.relevance * 0.42),
    interruptionRisk: 0.26,
    contextIds: [signal.id],
    tags: ['source:social_circle', ...signal.tags],
    mediaIntents: signal.tags.includes('photo') ? [{ kind: 'photo', description: signal.title }] : [],
  }))
  return { inputIds: signals.map((signal) => signal.id), events }
}

function collectMediaIntentEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const state = input.heroineLifeState
  if (!state || state.mediaIntents.length === 0 || state.availability === 'busy') {
    return { inputIds: state ? [state.id] : [], events: [] }
  }
  const photoIntent = state.mediaIntents.find((intent) => intent.kind === 'photo')
  if (!photoIntent) {
    return { inputIds: [state.id], events: [] }
  }
  return {
    inputIds: [state.id, ...state.contextIds],
    events: [makeSourceEvent({
      now: input.now,
      sourceId: 'media_intent',
      sourceLabel: '自拍/图片意图',
      id: `event_media_intent_${state.id}`,
      title: '想发一张现在的照片',
      summary: `${state.currentActivity}；${photoIntent.description}`,
      contactDesire: state.availability === 'available' ? 0.72 : 0.48,
      interruptionRisk: state.availability === 'available' ? 0.18 : 0.36,
      contextIds: [state.id, ...state.contextIds],
      tags: ['source:media_intent', 'selfie', `location:${state.location}`, `mood:${state.mood}`],
      mediaIntents: [photoIntent],
    })],
  }
}

function collectStoryArcEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const events = input.storyArcs
    .filter((story) => story.status === 'available' || story.status === 'active')
    .filter((story) => story.discussedMemoryIds.length === 0)
    .slice(0, 2)
    .map((story) => makeSourceEvent({
      now: input.now,
      sourceId: 'story_arc',
      sourceLabel: '好感度剧情',
      id: `event_story_${story.id}`,
      title: story.title,
      summary: story.summary,
      contactDesire: 0.72,
      interruptionRisk: input.relationship.stage === 'close' ? 0.18 : 0.7,
      contextIds: [story.id, ...story.relatedBiographyIds],
      tags: ['source:story_arc', `stage:${story.requiredStage}`, ...story.triggerTags],
    }))
  return { inputIds: input.storyArcs.map((story) => story.id), events }
}

function collectRecentChatEvents(input: ProactiveSourceCollectInput): Pick<ProactiveSourceOutput, 'inputIds' | 'events'> {
  const latestUser = [...input.recentMessages].reverse().find((message) => message.role === 'user')
  const events = latestUser
    ? [makeSourceEvent({
        now: input.now,
        sourceId: 'recent_chat',
        sourceLabel: '最近聊天后续',
        id: `event_recent_chat_${latestUser.id}`,
        title: '延续刚才的话题',
        summary: latestUser.text,
        contactDesire: 0.46,
        interruptionRisk: 0.24,
        contextIds: [latestUser.id, ...(latestUser.relatedMemoryIds ?? [])],
        tags: ['source:recent_chat'],
      })]
    : []
  return { inputIds: latestUser ? [latestUser.id] : [], events }
}

function makeSourceEvent(input: {
  now: string
  sourceId: string
  sourceLabel: string
  id: string
  title: string
  summary: string
  contactDesire: number
  interruptionRisk: number
  contextIds: string[]
  tags: string[]
  mediaIntents?: HerDayEvent['mediaIntents']
}): HerDayEvent {
  const nowMs = Date.parse(input.now)
  return {
    id: input.id,
    title: input.title.slice(0, 80),
    summary: input.summary.slice(0, 280),
    timeWindow: {
      start: new Date(nowMs - 5 * 60 * 1000).toISOString(),
      end: new Date(nowMs + 60 * 60 * 1000).toISOString(),
    },
    mood: 'attentive',
    tags: uniqueStrings(input.tags),
    contactDesire: clamp01(input.contactDesire),
    interruptionRisk: clamp01(input.interruptionRisk),
    memoryAnchors: uniqueStrings(input.contextIds).slice(0, 8),
    mediaIntents: input.mediaIntents ?? [],
    status: 'active',
    origin: input.sourceId === 'weather' || input.sourceId === 'news' ? 'external_api' : 'ai_generated',
    originDetail: `ProactiveSource ${input.sourceLabel}`,
    createdBy: `ProactiveSource.${input.sourceId}`,
  }
}

function isSignalRelevantToInterest(signal: EnvironmentSignal, interests: string): boolean {
  if (!interests.trim()) {
    return signal.relevance >= 0.7
  }
  const haystack = `${signal.title} ${signal.summary} ${signal.tags.join(' ')}`.toLowerCase()
  return signal.relevance >= 0.72 || interests.split(/\s+/).some((word) => word.length > 1 && haystack.includes(word))
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  return Math.max(0, Math.min(1, Math.round(value * 1000) / 1000))
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}
