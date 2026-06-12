import { z } from 'zod'

const emotionValues = ['neutral', 'smile', 'shy', 'concerned', 'sad', 'playful'] as const
const emotionSchema = z.preprocess((value) => normalizeEmotion(value), z.enum(emotionValues))
const maxReplyMemoryHints = 5
const maxCharacterLoreHints = 5
const maxExtractedMemories = 8
const maxExtractedScheduleItems = 6
const maxRelationshipSignals = 6
const maxStoryTriggerSignals = 6
const maxDayEvents = 18
const maxEventTags = 6
const maxEventMemoryAnchors = 6
const maxEventMediaIntents = 3
const maxProactiveOpeningMessages = 3
const maxProactiveChoices = 4
const maxSessionMedia = 3
const maxPerformanceHints = 4
const maxFeedMedia = 3
const maxIdLength = 80
const maxReplyTextLength = 600
const maxReplyVoiceTextLength = 700
const maxReplyDisplaySegments = 4
const maxReplyDisplaySegmentLength = 220
const maxShortTextLength = 64
const maxMemorySummaryLength = 160
const maxEventTitleLength = 48
const maxEventSummaryLength = 220
const maxEventMoodLength = 48
const maxTagLength = 32
const maxMediaDescriptionLength = 160
const maxProactiveTeaserLength = 180
const maxHeroineLineTextLength = 320
const maxChoiceLabelLength = 40
const maxFeedTextLength = 280
const maxGroundingReasonLength = 220
const maxGroundingContextIds = 8
const maxPlannerSources = 12
const maxPlannerSuppressed = 12
const maxPlannerQueries = 6
const maxPlannerReasonLength = 260
const minRelationshipDeltaSuggestion = -5
const maxRelationshipDeltaSuggestion = 5

const relationshipDeltaValueSchema = z.preprocess(
  (value) => {
    const numericValue = typeof value === 'string' && value.trim() !== '' ? Number(value) : value

    if (typeof numericValue !== 'number' || !Number.isFinite(numericValue)) {
      return numericValue
    }

    return Math.max(
      minRelationshipDeltaSuggestion,
      Math.min(maxRelationshipDeltaSuggestion, numericValue),
    )
  },
  z.number(),
)

export const relationshipDeltaSuggestionSchema = z
  .preprocess(
    (value) => (typeof value === 'number' ? { affection: value } : value),
    z.object({
      affection: relationshipDeltaValueSchema.optional(),
      trust: relationshipDeltaValueSchema.optional(),
      familiarity: relationshipDeltaValueSchema.optional(),
      mood: z.enum(['low', 'calm', 'bright', 'shy', 'upset']).optional(),
    }),
  )
  .default({})

export const aiReplyOutputSchema = z.object({
  text: limitedString(maxReplyTextLength),
  displaySegments: limitedArray(limitedString(maxReplyDisplaySegmentLength), maxReplyDisplaySegments).default([]),
  voiceText: limitedString(maxReplyVoiceTextLength, { allowEmpty: true }).default(''),
  emotion: emotionSchema,
  voiceStyle: limitedString(maxShortTextLength),
  motionHint: limitedString(maxShortTextLength),
  relationshipDeltaSuggestion: relationshipDeltaSuggestionSchema,
  memoryCandidateHints: limitedNonEmptyStringArray(maxMemorySummaryLength, maxReplyMemoryHints).default([]),
  characterLoreCandidateHints: limitedArray(
    z.object({
      summary: limitedString(220),
      relatedBiographyIds: limitedNonEmptyStringArray(maxIdLength, 4).default([]),
      contextIds: limitedNonEmptyStringArray(maxIdLength, 8).default([]),
      confidence: z.preprocess((value) => clampNumber(value, 0, 1), z.number()).catch(0.5).default(0.5),
    }),
    maxCharacterLoreHints,
  ).default([]),
  grounding: z.object({
    usedContextIds: limitedNonEmptyStringArray(maxIdLength, maxGroundingContextIds).default([]),
    reason: limitedString(maxGroundingReasonLength, { allowEmpty: true }).default(''),
    confidence: z.preprocess((value) => clampNumber(value, 0, 1), z.number()).catch(0).default(0),
  }).default({ usedContextIds: [], reason: '', confidence: 0 }),
})

export const passiveReplyPlanOutputSchema = z.object({
  action: z.enum(['reply', 'wait', 'no_action', 'send_image']).catch('reply').default('reply'),
  replyIntent: limitedString(maxShortTextLength, { allowEmpty: true }).default('reply_current_message'),
  allowedSourceIds: limitedNonEmptyStringArray(maxIdLength, maxPlannerSources).default([]),
  suppressedSourceIds: limitedNonEmptyStringArray(maxIdLength, maxPlannerSuppressed).default([]),
  memoryQueries: limitedNonEmptyStringArray(maxMemorySummaryLength, maxPlannerQueries).default([]),
  scheduleQueries: limitedNonEmptyStringArray(maxMemorySummaryLength, maxPlannerQueries).default([]),
  environmentQueries: limitedNonEmptyStringArray(maxMemorySummaryLength, maxPlannerQueries).default([]),
  storyQueries: limitedNonEmptyStringArray(maxMemorySummaryLength, maxPlannerQueries).default([]),
  replyGuidance: z.object({
    tone: limitedString(maxShortTextLength, { allowEmpty: true }).default('natural_private_chat'),
    depth: z.enum(['brief', 'medium', 'deep']).catch('medium').default('medium'),
    shouldAskQuestion: z.boolean().catch(false).default(false),
    avoid: limitedNonEmptyStringArray(maxMemorySummaryLength, maxPlannerQueries).default([]),
  }).default({
    tone: 'natural_private_chat',
    depth: 'medium',
    shouldAskQuestion: false,
    avoid: [],
  }),
  reason: limitedString(maxPlannerReasonLength, { allowEmpty: true }).default(''),
  confidence: z.preprocess((value) => clampNumber(value, 0, 1), z.number()).catch(0.6).default(0.6),
})

export const memoryExtractionOutputSchema = z.object({
  memories: limitedArray(
    z.object({
      kind: z.enum(['preference', 'habit', 'fact', 'relationship', 'promise']),
      summary: limitedString(maxMemorySummaryLength),
      confidence: z.number().min(0).max(1),
    }),
    maxExtractedMemories,
  ).default([]),
  userProfilePatch: z.object({
    summary: limitedString(240, { allowEmpty: true }).optional(),
    interests: limitedNonEmptyStringArray(maxShortTextLength, 8).optional(),
    sensitivities: limitedNonEmptyStringArray(maxShortTextLength, 8).optional(),
    activeHours: z.object({
      startHour: z.preprocess((value) => clampNumber(value, 0, 23), z.number()).catch(0),
      endHour: z.preprocess((value) => clampNumber(value, 0, 23), z.number()).catch(0),
    }).optional(),
    sleepHours: z.object({
      startHour: z.preprocess((value) => clampNumber(value, 0, 23), z.number()).catch(0),
      endHour: z.preprocess((value) => clampNumber(value, 0, 23), z.number()).catch(0),
    }).optional(),
    preferredAddress: limitedString(maxShortTextLength, { allowEmpty: true }).optional(),
    informationPreferences: limitedNonEmptyStringArray(maxShortTextLength, 8).optional(),
    confidence: z.number().min(0).max(1).optional(),
  }).default({}),
  userScheduleItems: limitedArray(
    z.object({
      title: limitedString(maxEventTitleLength),
      summary: limitedString(maxEventSummaryLength),
      timeWindow: z.object({
        start: z.iso.datetime(),
        end: z.iso.datetime(),
      }),
      kind: z.enum(['flight', 'interview', 'exam', 'work', 'promise', 'reminder', 'personal']),
      importance: z.preprocess((value) => clampNumber(value, 0, 1), z.number()).catch(0.5),
      interruptionRisk: z.preprocess((value) => clampNumber(value, 0, 1), z.number()).catch(0.5),
      memoryAnchors: limitedNonEmptyStringArray(maxIdLength, 6).default([]),
      confidence: z.number().min(0).max(1).default(0.7),
    }),
    maxExtractedScheduleItems,
  ).default([]),
  relationshipSignals: limitedArray(
    z.object({
      kind: z.enum(['affection', 'trust', 'familiarity', 'mood']),
      summary: limitedString(maxMemorySummaryLength),
      delta: z.number().min(-5).max(5).optional(),
      mood: z.enum(['low', 'calm', 'bright', 'shy', 'upset']).optional(),
      confidence: z.number().min(0).max(1),
    }),
    maxRelationshipSignals,
  ).default([]),
  storyTriggerSignals: limitedArray(
    z.object({
      storyArcId: limitedString(maxIdLength, { allowEmpty: true }).optional(),
      triggerTags: limitedNonEmptyStringArray(maxTagLength, 6).default([]),
      summary: limitedString(maxMemorySummaryLength),
      confidence: z.number().min(0).max(1),
    }),
    maxStoryTriggerSignals,
  ).default([]),
})

export const proactiveTeaserOutputSchema = z.object({
  teaser: limitedString(maxProactiveTeaserLength),
  emotion: emotionSchema,
  voiceStyle: limitedString(maxShortTextLength),
  motionHint: limitedString(maxShortTextLength),
})

const lenientHeroineLineSchema = z.object({
  text: limitedString(maxHeroineLineTextLength, { allowEmpty: true }),
  emotion: emotionSchema,
  voiceStyle: limitedString(maxShortTextLength),
  motionHint: limitedString(maxShortTextLength),
})

const sessionMediaSchema = z.object({
  kind: z.enum(['image', 'text', 'link']),
  description: limitedString(maxMediaDescriptionLength, { allowEmpty: true }),
  url: z.string().url().optional(),
})
const sessionMediaArraySchema = (maxItems: number) => z.array(sessionMediaSchema)
  .default([])
  .transform((items) => filterDescribedItems(items).slice(0, maxItems))
const eventTagArraySchema = limitedNonEmptyStringArray(maxTagLength, maxEventTags).default([])
const eventMemoryAnchorArraySchema = limitedNonEmptyStringArray(maxIdLength, maxEventMemoryAnchors).default([])
const eventMediaIntentSchema = z.object({
  kind: z.enum(['photo', 'note', 'link']),
  description: limitedString(maxMediaDescriptionLength, { allowEmpty: true }),
})
const eventMediaIntentArraySchema = z.array(eventMediaIntentSchema)
  .default([])
  .transform((items) => filterDescribedItems(items).slice(0, maxEventMediaIntents))
const proactiveChoiceSchema = z.object({
  id: limitedString(maxIdLength, { allowEmpty: true }),
  label: limitedString(maxChoiceLabelLength, { allowEmpty: true }),
  intent: limitedString(maxShortTextLength, { allowEmpty: true }),
})
const proactiveOpeningMessagesSchema = z.array(lenientHeroineLineSchema)
  .transform((lines) => filterHeroineLines(lines).slice(0, maxProactiveOpeningMessages))
  .refine((lines) => lines.length >= 1, { message: 'Expected at least one non-empty opening message' })
const proactiveChoicesSchema = z.array(proactiveChoiceSchema)
  .default([])
  .transform(filterUsableChoices)
  .transform(dedupeById)
  .transform((choices) => choices.slice(0, maxProactiveChoices))

export const proactiveSessionOutputSchema = z.object({
  openingMessages: proactiveOpeningMessagesSchema,
  choices: proactiveChoicesSchema,
  media: sessionMediaArraySchema(maxSessionMedia),
  expressionHints: limitedNonEmptyStringArray(maxShortTextLength, maxPerformanceHints).default([]),
  voiceStyleHints: limitedNonEmptyStringArray(maxShortTextLength, maxPerformanceHints).default([]),
})

export const feedPostOutputSchema = z.object({
  text: limitedString(maxFeedTextLength),
  media: sessionMediaArraySchema(maxFeedMedia),
})

export const herDayEventSchema = z.object({
  id: limitedString(maxIdLength),
  title: limitedString(maxEventTitleLength),
  summary: limitedString(maxEventSummaryLength),
  timeWindow: z.object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
  }),
  activityType: z.enum(['sleep', 'wake', 'meal', 'study', 'work', 'household', 'walk', 'rest', 'hobby', 'social', 'chat', 'quiet', 'other']).optional(),
  location: limitedString(maxShortTextLength, { allowEmpty: true }).optional(),
  availability: z.enum(['available', 'busy', 'quiet']).optional(),
  routineSlot: limitedString(maxShortTextLength, { allowEmpty: true }).optional(),
  mood: limitedString(maxEventMoodLength),
  tags: eventTagArraySchema,
  contactDesire: z.number().min(0).max(1),
  interruptionRisk: z.number().min(0).max(1),
  memoryAnchors: eventMemoryAnchorArraySchema,
  mediaIntents: eventMediaIntentArraySchema,
  status: z.enum(['planned', 'active', 'done', 'dismissed']),
})

export const dayPlanningOutputSchema = z.object({
  events: z.array(herDayEventSchema)
    .default([])
    .transform(filterForwardTimeWindow)
    .transform(dedupeById)
    .transform((events) => events.slice(0, maxDayEvents)),
})

export type AIReplyOutput = z.infer<typeof aiReplyOutputSchema>
export type PassiveReplyPlanOutput = z.infer<typeof passiveReplyPlanOutputSchema>
export type MemoryExtractionOutput = z.infer<typeof memoryExtractionOutputSchema>
export type DayPlanningOutput = z.infer<typeof dayPlanningOutputSchema>
export type ProactiveTeaserOutput = z.infer<typeof proactiveTeaserOutputSchema>
export type ProactiveSessionOutput = z.infer<typeof proactiveSessionOutputSchema>
export type FeedPostOutput = z.infer<typeof feedPostOutputSchema>

function limitedString(maxLength: number, options: { allowEmpty?: boolean } = {}) {
  const schema = options.allowEmpty ? z.string() : z.string().min(1)
  return z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().slice(0, maxLength) : value),
    schema,
  )
}

function clampNumber(value: unknown, min: number, max: number): unknown {
  const numericValue = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof numericValue !== 'number' || !Number.isFinite(numericValue)) {
    return numericValue
  }
  return Math.max(min, Math.min(max, numericValue))
}

function limitedArray<Item extends z.ZodType>(itemSchema: Item, maxItems: number, options: { minItems?: number } = {}) {
  const arraySchema = options.minItems ? z.array(itemSchema).min(options.minItems) : z.array(itemSchema)
  return z.preprocess(
    (value) => (Array.isArray(value) ? value.slice(0, maxItems) : value),
    arraySchema,
  )
}

function limitedNonEmptyStringArray(maxLength: number, maxItems: number) {
  return z.preprocess(
    (value) => (Array.isArray(value) ? value.map((item) => trimString(item, maxLength)).filter(isNonEmptyOrNonString).slice(0, maxItems) : value),
    z.array(z.string()),
  )
}

function dedupeById<Item extends { id: string }>(items: Item[]): Item[] {
  const seen = new Set<string>()
  const uniqueItems: Item[] = []
  for (const item of items) {
    if (seen.has(item.id)) {
      continue
    }
    seen.add(item.id)
    uniqueItems.push(item)
  }
  return uniqueItems
}

function filterDescribedItems<Item extends { description: string }>(items: Item[]): Item[] {
  return items.filter((item) => item.description.length > 0)
}

function filterHeroineLines<Line extends { text: string }>(lines: Line[]): Line[] {
  return lines.filter((line) => line.text.length > 0)
}

function filterUsableChoices<Choice extends { id: string; label: string; intent: string }>(choices: Choice[]): Choice[] {
  return choices.filter((choice) => choice.id.length > 0 && choice.label.length > 0 && choice.intent.length > 0)
}

function filterForwardTimeWindow<DayEvent extends { timeWindow: { start: string; end: string } }>(events: DayEvent[]): DayEvent[] {
  return events.filter((event) => Date.parse(event.timeWindow.end) > Date.parse(event.timeWindow.start))
}

function trimString(value: unknown, maxLength: number): unknown {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : value
}

function isNonEmptyOrNonString(value: unknown): boolean {
  return typeof value !== 'string' || value.length > 0
}

function normalizeEmotion(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value
  }

  const normalized = value.trim().toLowerCase()
  if (isKnownEmotion(normalized)) {
    return normalized
  }

  if (['gentle', 'warm', 'happy', 'bright', 'soft'].includes(normalized)) {
    return 'smile'
  }
  if (['worried', 'worry', 'care', 'caring', 'tired'].includes(normalized)) {
    return 'concerned'
  }
  if (['embarrassed', 'blush', 'bashful'].includes(normalized)) {
    return 'shy'
  }
  if (['cute', 'mischievous', 'teasing'].includes(normalized)) {
    return 'playful'
  }

  return 'neutral'
}

function isKnownEmotion(value: string): value is (typeof emotionValues)[number] {
  return (emotionValues as readonly string[]).includes(value)
}
