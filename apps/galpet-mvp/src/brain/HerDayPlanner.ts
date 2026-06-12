import type { AIClient } from '../ai/AIClient'
import type { DayPlanningOutput } from '../ai/schemas'
import type {
  CharacterLoreCandidate,
  EnvironmentSignal,
  HerDayEvent,
  HeroinePersona,
  Memory,
  Message,
  RelationshipState,
  StoryArcState,
  UserProfile,
  UserScheduleItem,
} from '../domain/types'
import { ContextBuilder } from './ContextBuilder'

export type HerDayPlanningInput = {
  relationship: RelationshipState
  memories: Memory[]
  recentMessages: Message[]
  now: string
  persona?: HeroinePersona
  userProfile?: UserProfile
  userSchedule?: UserScheduleItem[]
  storyArcs?: StoryArcState[]
  environmentSignals?: EnvironmentSignal[]
  characterLoreCandidates?: CharacterLoreCandidate[]
}

export class HerDayPlanner {
  private readonly ai: AIClient
  private readonly contextBuilder: ContextBuilder

  constructor(ai: AIClient, contextBuilder = new ContextBuilder()) {
    this.ai = ai
    this.contextBuilder = contextBuilder
  }

  async plan(input: HerDayPlanningInput): Promise<DayPlanningOutput> {
    const rawPlan = await this.ai.planHerDay({
      systemPrompt: dayPlanningSystemPrompt,
      messages: this.contextBuilder.buildDayPlanningMessages(
        input.relationship,
        input.now,
        input.memories,
        input.recentMessages,
        {
          persona: input.persona,
          userProfile: input.userProfile,
          userSchedule: input.userSchedule,
          storyArcs: input.storyArcs,
          environmentSignals: input.environmentSignals,
          characterLoreCandidates: input.characterLoreCandidates,
        },
      ),
    })
    return normalizeDayPlanningOutput(rawPlan, input.now)
  }
}

const dayPlanningSystemPrompt = [
  'Generate her day as a complete local-day life timeline of HerDayEvent objects. Do not generate route scripts or UI dialogue.',
  'Return one JSON object only, with no markdown and no extra prose.',
  'Schema contract:',
  '{"events":[{"id":"event_unique_id","title":"事件标题","summary":"事件摘要","timeWindow":{"start":"2026-06-09T19:30:00.000Z","end":"2026-06-09T21:30:00.000Z"},"activityType":"hobby","location":"room","availability":"available","routineSlot":"evening_hobby","mood":"gentle","tags":["source:her_day","daily"],"contactDesire":0.8,"interruptionRisk":0.2,"memoryAnchors":[],"mediaIntents":[{"kind":"note","description":"可分享的内容"}],"status":"active"}]}',
  'The events must cover the whole calendar day from 00:00 to 24:00 for the date of now, ordered, non-overlapping, and with no large gaps. Example shape: 00:00-08:00 sleep, 08:00-09:00 wake and breakfast, 09:00-12:00 morning routine.',
  'Every event describes what she is doing in her own life. It is not a notification, news item, weather alert, user calendar item, route script, or reply draft.',
  'External weather, news, holidays, social trends, and information-circle items are planning context only. Do not create HerDayEvent entries with source:news, source:weather, source:holiday, source:social_circle, source:user_schedule, or source:promise.',
  'contactDesire and interruptionRisk must be numbers between 0 and 1.',
  'status must be exactly one of: planned, active, done, dismissed.',
  'activityType must be one of: sleep, wake, meal, study, work, household, walk, rest, hobby, social, chat, quiet, other.',
  'availability must be one of: available, busy, quiet.',
  'mediaIntents.kind must be exactly one of: photo, note, link.',
  'If an event needs a minimum relationship stage before she should proactively contact the user, add a tag like stage:acquaintance, stage:friend, or stage:close.',
  'Use supplied lifePlanning.fixedCommitments, lifePlanning.bodyAndEnergy, lifePlanning.routineTemplate, lifePlanning.relationshipBoundary, recentRelationship, storyBoundaries, and environmentSignals only to adjust her routine, mood, contactDesire, interruptionRisk, and mediaIntents.',
  'lifePlanning.biographyPlanningHints and lifePlanning.characterLore are only lightweight hints for believable routines; do not retell biography or invent dramatic backstory during day planning.',
  'Day events should use source:her_day; external/news/user schedule candidates are produced by separate proactive sources.',
].join('\n')

const dayMs = 24 * 60 * 60 * 1000
const blockedPlanningSourceTags = new Set([
  'source:news',
  'source:weather',
  'source:holiday',
  'source:social_circle',
  'source:user_schedule',
  'source:promise',
  'source:recent_chat',
  'source:story_arc',
  'source:media_intent',
])

type RoutineTemplate = {
  id: string
  title: string
  summary: string
  startMinute: number
  endMinute: number
  activityType: NonNullable<HerDayEvent['activityType']>
  location: string
  availability: NonNullable<HerDayEvent['availability']>
  mood: string
  contactDesire: number
  interruptionRisk: number
  tags: string[]
}

const defaultRoutineTemplates: RoutineTemplate[] = [
  {
    id: 'sleep',
    title: '睡觉',
    summary: '她在房间里休息，尽量不被打扰。',
    startMinute: 0,
    endMinute: 8 * 60,
    activityType: 'sleep',
    location: 'room',
    availability: 'quiet',
    mood: 'sleepy',
    contactDesire: 0.08,
    interruptionRisk: 0.9,
    tags: ['source:her_day', 'routine', 'sleep', 'body:tired'],
  },
  {
    id: 'wake_breakfast',
    title: '起床和早饭',
    summary: '她慢慢起床，洗漱后吃一点简单的早饭。',
    startMinute: 8 * 60,
    endMinute: 9 * 60,
    activityType: 'wake',
    location: 'room',
    availability: 'quiet',
    mood: 'calm',
    contactDesire: 0.24,
    interruptionRisk: 0.46,
    tags: ['source:her_day', 'routine', 'breakfast'],
  },
  {
    id: 'morning_focus',
    title: '上午整理和学习',
    summary: '她在桌前整理今天要做的事，也会看一点学习资料。',
    startMinute: 9 * 60,
    endMinute: 12 * 60,
    activityType: 'study',
    location: 'desk',
    availability: 'quiet',
    mood: 'focused',
    contactDesire: 0.28,
    interruptionRisk: 0.58,
    tags: ['source:her_day', 'routine', 'focus'],
  },
  {
    id: 'lunch_rest',
    title: '午饭和休息',
    summary: '她吃午饭，给自己留一点安静的缓冲时间。',
    startMinute: 12 * 60,
    endMinute: 13 * 60,
    activityType: 'meal',
    location: 'room',
    availability: 'available',
    mood: 'calm',
    contactDesire: 0.42,
    interruptionRisk: 0.28,
    tags: ['source:her_day', 'routine', 'meal'],
  },
  {
    id: 'afternoon_tasks',
    title: '下午的事情',
    summary: '她处理自己的安排，偶尔会停下来想想最近的对话。',
    startMinute: 13 * 60,
    endMinute: 16 * 60,
    activityType: 'work',
    location: 'desk',
    availability: 'quiet',
    mood: 'gentle',
    contactDesire: 0.36,
    interruptionRisk: 0.48,
    tags: ['source:her_day', 'routine', 'afternoon'],
  },
  {
    id: 'evening_walk',
    title: '傍晚散步',
    summary: '她出门走一小段路，看看天色和街边的声音。',
    startMinute: 16 * 60,
    endMinute: 19 * 60,
    activityType: 'walk',
    location: 'outside',
    availability: 'available',
    mood: 'gentle',
    contactDesire: 0.72,
    interruptionRisk: 0.18,
    tags: ['source:her_day', 'routine', 'walk'],
  },
  {
    id: 'dinner',
    title: '晚饭',
    summary: '她吃晚饭，把白天的节奏放慢一点。',
    startMinute: 19 * 60,
    endMinute: 20 * 60,
    activityType: 'meal',
    location: 'room',
    availability: 'quiet',
    mood: 'calm',
    contactDesire: 0.34,
    interruptionRisk: 0.36,
    tags: ['source:her_day', 'routine', 'dinner'],
  },
  {
    id: 'evening_desk',
    title: '晚上在桌前',
    summary: '她在桌前写东西、整理心情，也比较容易想和用户说话。',
    startMinute: 20 * 60,
    endMinute: 22 * 60 + 30,
    activityType: 'chat',
    location: 'desk',
    availability: 'available',
    mood: 'soft',
    contactDesire: 0.76,
    interruptionRisk: 0.16,
    tags: ['source:her_day', 'routine', 'evening'],
  },
  {
    id: 'wind_down',
    title: '睡前安静下来',
    summary: '她准备休息，声音和动作都会变轻。',
    startMinute: 22 * 60 + 30,
    endMinute: 24 * 60,
    activityType: 'quiet',
    location: 'room',
    availability: 'quiet',
    mood: 'sleepy',
    contactDesire: 0.18,
    interruptionRisk: 0.72,
    tags: ['source:her_day', 'routine', 'night'],
  },
]

function normalizeDayPlanningOutput(plan: DayPlanningOutput, now: string): DayPlanningOutput {
  const dayStart = getPlanningDayStart(now)
  const dayEnd = dayStart + dayMs
  const aiEvents = plan.events
    .filter(isOwnLifeScheduleEvent)
    .map((event) => clampEventToDay(sanitizeOwnLifeEvent(event, now), dayStart, dayEnd))
    .filter((event): event is HerDayEvent => Boolean(event))
    .sort((left, right) => Date.parse(left.timeWindow.start) - Date.parse(right.timeWindow.start))

  const timeline: HerDayEvent[] = []
  let cursor = dayStart
  for (const event of aiEvents) {
    const start = Date.parse(event.timeWindow.start)
    const end = Date.parse(event.timeWindow.end)
    if (start > cursor) {
      timeline.push(...makeRoutineEventsForGap(cursor, start, now))
    }
    if (end > cursor) {
      const adjustedEvent = start < cursor
        ? { ...event, timeWindow: { ...event.timeWindow, start: new Date(cursor).toISOString() } }
        : event
      timeline.push(adjustedEvent)
      cursor = Math.max(cursor, end)
    }
  }
  if (cursor < dayEnd) {
    timeline.push(...makeRoutineEventsForGap(cursor, dayEnd, now))
  }

  return { events: timeline.map((event) => applyRuntimeStatus(event, now)) }
}

function isOwnLifeScheduleEvent(event: HerDayEvent): boolean {
  const sourceTags = event.tags.filter((tag) => tag.startsWith('source:'))
  return sourceTags.every((tag) => tag === 'source:her_day') && !event.tags.some((tag) => blockedPlanningSourceTags.has(tag))
}

function sanitizeOwnLifeEvent(event: HerDayEvent, now: string): HerDayEvent {
  return {
    ...event,
    tags: uniqueStrings(['source:her_day', ...event.tags.filter((tag) => !tag.startsWith('source:'))]),
    activityType: event.activityType ?? inferActivityType(event),
    location: event.location || inferLocation(event),
    availability: event.availability ?? inferAvailability(event),
    routineSlot: event.routineSlot || makeRoutineSlotId(event.timeWindow.start),
    status: event.status === 'dismissed' ? 'dismissed' : getTemporalStatus(event.timeWindow.start, event.timeWindow.end, now),
  }
}

function clampEventToDay(event: HerDayEvent, dayStart: number, dayEnd: number): HerDayEvent | undefined {
  const start = Math.max(Date.parse(event.timeWindow.start), dayStart)
  const end = Math.min(Date.parse(event.timeWindow.end), dayEnd)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return undefined
  }
  return {
    ...event,
    timeWindow: {
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    },
  }
}

function makeRoutineEventsForGap(gapStart: number, gapEnd: number, now: string): HerDayEvent[] {
  const dayStart = getPlanningDayStart(new Date(gapStart).toISOString())
  const routineEvents: Array<HerDayEvent | undefined> = defaultRoutineTemplates
    .map((template): HerDayEvent | undefined => {
      const start = Math.max(gapStart, dayStart + template.startMinute * 60 * 1000)
      const end = Math.min(gapEnd, dayStart + template.endMinute * 60 * 1000)
      if (end <= start) {
        return undefined
      }
      const startLabel = formatTimeId(start)
      const endLabel = formatTimeId(end)
      return {
        id: `routine_${template.id}_${startLabel}_${endLabel}`,
        title: template.title,
        summary: template.summary,
        timeWindow: {
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
        },
        activityType: template.activityType,
        location: template.location,
        availability: template.availability,
        routineSlot: template.id,
        mood: template.mood,
        tags: template.tags,
        contactDesire: template.contactDesire,
        interruptionRisk: template.interruptionRisk,
        memoryAnchors: [],
        mediaIntents: [],
        status: getTemporalStatus(new Date(start).toISOString(), new Date(end).toISOString(), now),
      }
    })
  return routineEvents.filter((event): event is HerDayEvent => Boolean(event))
}

function getPlanningDayStart(now: string): number {
  return Date.parse(`${now.slice(0, 10)}T00:00:00.000Z`)
}

function getTemporalStatus(start: string, end: string, now: string): HerDayEvent['status'] {
  const nowMs = Date.parse(now)
  if (Date.parse(start) <= nowMs && Date.parse(end) > nowMs) {
    return 'active'
  }
  return 'planned'
}

function applyRuntimeStatus(event: HerDayEvent, now: string): HerDayEvent {
  return {
    ...event,
    status: event.status === 'dismissed' ? event.status : getTemporalStatus(event.timeWindow.start, event.timeWindow.end, now),
  }
}

function inferActivityType(event: HerDayEvent): NonNullable<HerDayEvent['activityType']> {
  const text = `${event.title} ${event.summary} ${event.tags.join(' ')}`
  if (/睡|休息|sleep/i.test(text)) return 'sleep'
  if (/起床|早餐|早饭|洗漱/.test(text)) return 'wake'
  if (/午饭|晚饭|吃|meal|breakfast|lunch|dinner/i.test(text)) return 'meal'
  if (/学习|复习|笔记|study/i.test(text)) return 'study'
  if (/散步|出门|公园|walk/i.test(text)) return 'walk'
  if (/聊天|回消息|说话/.test(text)) return 'chat'
  return 'other'
}

function inferLocation(event: HerDayEvent): string {
  const locationTag = event.tags.find((tag) => tag.startsWith('location:'))
  if (locationTag) {
    return locationTag.slice('location:'.length)
  }
  const text = `${event.title} ${event.summary}`
  if (/甜品店|咖啡|cafe/i.test(text)) return 'dessert_shop'
  if (/学校|教室|社团|戏剧部/.test(text)) return 'school'
  if (/散步|公园|街|外面/.test(text)) return 'outside'
  if (/桌|写|学习|复习/.test(text)) return 'desk'
  return 'room'
}

function inferAvailability(event: HerDayEvent): NonNullable<HerDayEvent['availability']> {
  if (event.interruptionRisk >= 0.72) return 'busy'
  if (event.contactDesire >= 0.55 && event.interruptionRisk <= 0.45) return 'available'
  return 'quiet'
}

function makeRoutineSlotId(timestamp: string): string {
  const date = new Date(timestamp)
  const hour = date.getUTCHours().toString().padStart(2, '0')
  const minute = date.getUTCMinutes().toString().padStart(2, '0')
  return `slot_${hour}${minute}`
}

function formatTimeId(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getUTCHours().toString().padStart(2, '0')}${date.getUTCMinutes().toString().padStart(2, '0')}`
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}
