import type {
  AIClient,
  ExtractMemoriesInput,
  GenerateFeedBackflowInput,
  GenerateFeedPostInput,
  GenerateProactiveSessionInput,
  GenerateProactiveTeaserInput,
  PlanPassiveReplyInput,
  GenerateReplyInput,
  PlanHerDayInput,
} from './AIClient'
import type {
  AIReplyOutput,
  DayPlanningOutput,
  FeedPostOutput,
  MemoryExtractionOutput,
  PassiveReplyPlanOutput,
  ProactiveSessionOutput,
  ProactiveTeaserOutput,
} from './schemas'

export class MockAIClient implements AIClient {
  readonly mode = 'development-mock'

  async planPassiveReply(input: PlanPassiveReplyInput): Promise<PassiveReplyPlanOutput> {
    const lastUserText = [...input.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
    const lowerText = lastUserText.toLowerCase()
    const scheduleRelevant = /面试|考试|日程|明天|约定|提醒|interview|schedule|promise/.test(lowerText)
    const environmentRelevant = /天气|下雨|带伞|新闻|节日|weather|rain|news/.test(lowerText)
    const memoryRelevant = /之前|上次|记得|喜欢|讨厌|我说过|remember|last time/.test(lowerText)
    return {
      action: 'reply',
      replyIntent: scheduleRelevant ? 'discuss_user_schedule' : environmentRelevant ? 'discuss_environment' : 'reply_current_message',
      allowedSourceIds: [
        'character_core',
        'character_preferences',
        'relationship_attitude',
        'heroine_life_state',
        'user_profile',
        ...(memoryRelevant ? ['user_memory', 'character_biography'] : []),
        ...(scheduleRelevant ? ['user_schedule'] : []),
        ...(environmentRelevant ? ['environment'] : []),
        'recent_messages',
      ],
      suppressedSourceIds: [
        ...(!scheduleRelevant ? ['user_schedule'] : []),
        ...(!environmentRelevant ? ['environment'] : []),
        ...(!memoryRelevant ? ['user_memory'] : []),
      ],
      memoryQueries: memoryRelevant ? [lastUserText] : [],
      scheduleQueries: scheduleRelevant ? [lastUserText] : [],
      environmentQueries: environmentRelevant ? [lastUserText] : [],
      storyQueries: [],
      replyGuidance: {
        tone: 'natural_private_chat',
        depth: 'medium',
        shouldAskQuestion: !scheduleRelevant && !environmentRelevant,
        avoid: [
          ...(!scheduleRelevant ? ['不要主动提面试或日程'] : []),
          ...(!environmentRelevant ? ['不要主动提天气、下雨或带伞'] : []),
        ],
      },
      reason: 'Mock planner selects only context sources relevant to the current private-chat turn.',
      confidence: 0.7,
    }
  }

  async generateReply(input: GenerateReplyInput): Promise<AIReplyOutput> {
    const lastUserText = [...input.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
    const isProactiveFreeInput = input.messages.some((message) => message.content.includes('proactive_free_input'))
    if (isProactiveFreeInput) {
      return {
        text: '那这句我收下了，感觉像你真的陪在旁边。',
        displaySegments: ['那这句我收下了，感觉像你真的陪在旁边。'],
        voiceText: '那这句我收下了。感觉像你真的陪在旁边。',
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
        relationshipDeltaSuggestion: { affection: 2, trust: 2, familiarity: 1 },
        memoryCandidateHints: lastUserText ? [`用户在主动会话里自由回复：${lastUserText}`] : [],
        characterLoreCandidateHints: [],
        grounding: {
          usedContextIds: ['mem_user_falling_behind'],
          reason: '用户继续回应主动会话，因此用最近对话和用户状态保持温柔承接。',
          confidence: 0.72,
        },
      }
    }

    return {
      text: '听起来你今天有点累。那我就不吵你，我们慢慢待一会儿。',
      displaySegments: ['听起来你今天有点累。', '那我就不吵你，我们慢慢待一会儿。'],
      voiceText: '听起来你今天有点累。那我就不吵你了，我们慢慢待一会儿。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: { affection: 1, trust: 1 },
      memoryCandidateHints: lastUserText ? [`用户提到：${lastUserText}`] : [],
      characterLoreCandidateHints: [],
      grounding: {
        usedContextIds: ['mem_user_falling_behind', 'nagisa_013_repeating_third_year'],
        reason: '用户表达落后感，回复依据用户记忆和渚对停滞感的传记经验。',
        confidence: 0.82,
      },
    }
  }

  async extractMemories(input: ExtractMemoriesInput): Promise<MemoryExtractionOutput> {
    const text = input.messages.map((message) => message.content).join('\n')
    if (!text.trim()) {
      return emptyMemoryExtraction()
    }

    if (text.includes('累')) {
      return {
        memories: [
          {
            kind: 'fact',
            summary: '用户最近提到自己有点累',
            confidence: 0.72,
          },
        ],
        userProfilePatch: {},
        userScheduleItems: [],
        relationshipSignals: [],
        storyTriggerSignals: [],
      }
    }

    return emptyMemoryExtraction()
  }

  async planHerDay(input: PlanHerDayInput): Promise<DayPlanningOutput> {
    const day = extractPlanningDate(input)

    return {
      events: [
        {
          id: 'mock_event_sleep',
          title: '睡觉',
          summary: '她在房间里睡觉，早上再慢慢醒来。',
          timeWindow: {
            start: `${day}T00:00:00.000Z`,
            end: `${day}T08:00:00.000Z`,
          },
          activityType: 'sleep',
          location: 'room',
          availability: 'quiet',
          routineSlot: 'sleep',
          mood: 'sleepy',
          tags: ['source:her_day', 'routine', 'sleep', 'body:tired'],
          contactDesire: 0.08,
          interruptionRisk: 0.9,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_breakfast',
          title: '起床和早饭',
          summary: '她洗漱后吃了简单的早饭，慢慢进入今天的节奏。',
          timeWindow: {
            start: `${day}T08:00:00.000Z`,
            end: `${day}T09:00:00.000Z`,
          },
          activityType: 'wake',
          location: 'room',
          availability: 'quiet',
          routineSlot: 'wake_breakfast',
          mood: 'calm',
          tags: ['source:her_day', 'routine', 'breakfast'],
          contactDesire: 0.24,
          interruptionRisk: 0.46,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_morning',
          title: '上午整理和学习',
          summary: '她在桌前整理笔记和今天要做的事。',
          timeWindow: {
            start: `${day}T09:00:00.000Z`,
            end: `${day}T12:00:00.000Z`,
          },
          activityType: 'study',
          location: 'desk',
          availability: 'quiet',
          routineSlot: 'morning_focus',
          mood: 'focused',
          tags: ['source:her_day', 'routine', 'focus'],
          contactDesire: 0.28,
          interruptionRisk: 0.58,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_lunch',
          title: '午饭和休息',
          summary: '她吃午饭，留了一点安静的休息时间。',
          timeWindow: {
            start: `${day}T12:00:00.000Z`,
            end: `${day}T13:00:00.000Z`,
          },
          activityType: 'meal',
          location: 'room',
          availability: 'available',
          routineSlot: 'lunch_rest',
          mood: 'calm',
          tags: ['source:her_day', 'routine', 'meal'],
          contactDesire: 0.42,
          interruptionRisk: 0.28,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_afternoon',
          title: '下午处理自己的事',
          summary: '她在桌前做自己的安排，偶尔停下来看看窗外。',
          timeWindow: {
            start: `${day}T13:00:00.000Z`,
            end: `${day}T16:00:00.000Z`,
          },
          activityType: 'work',
          location: 'desk',
          availability: 'quiet',
          routineSlot: 'afternoon_tasks',
          mood: 'gentle',
          tags: ['source:her_day', 'routine', 'afternoon'],
          contactDesire: 0.36,
          interruptionRisk: 0.48,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_walk',
          title: '傍晚散步',
          summary: '她傍晚想出去走走，路上可能会想起最近和用户聊过的话。',
          timeWindow: {
            start: `${day}T16:00:00.000Z`,
            end: `${day}T19:00:00.000Z`,
          },
          activityType: 'walk',
          location: 'outside',
          availability: 'available',
          routineSlot: 'evening_walk',
          mood: 'gentle',
          tags: ['source:her_day', 'walk', 'daily-life'],
          contactDesire: 0.86,
          interruptionRisk: 0.18,
          memoryAnchors: [],
          mediaIntents: [{ kind: 'note', description: '傍晚路边的一小段记录' }],
          status: 'active',
        },
        {
          id: 'mock_event_dinner',
          title: '晚饭',
          summary: '她吃晚饭，把白天的速度放慢下来。',
          timeWindow: {
            start: `${day}T19:00:00.000Z`,
            end: `${day}T20:00:00.000Z`,
          },
          activityType: 'meal',
          location: 'room',
          availability: 'quiet',
          routineSlot: 'dinner',
          mood: 'calm',
          tags: ['source:her_day', 'routine', 'dinner'],
          contactDesire: 0.34,
          interruptionRisk: 0.36,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_evening_desk',
          title: '晚上在桌前',
          summary: '她写东西、整理心情，也比较容易想和用户说话。',
          timeWindow: {
            start: `${day}T20:00:00.000Z`,
            end: `${day}T22:30:00.000Z`,
          },
          activityType: 'chat',
          location: 'desk',
          availability: 'available',
          routineSlot: 'evening_desk',
          mood: 'soft',
          tags: ['source:her_day', 'routine', 'evening'],
          contactDesire: 0.76,
          interruptionRisk: 0.16,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'mock_event_wind_down',
          title: '睡前安静下来',
          summary: '她准备休息，声音和动作都会变轻。',
          timeWindow: {
            start: `${day}T22:30:00.000Z`,
            end: `${nextUtcDate(day)}T00:00:00.000Z`,
          },
          activityType: 'quiet',
          location: 'room',
          availability: 'quiet',
          routineSlot: 'wind_down',
          mood: 'sleepy',
          tags: ['source:her_day', 'routine', 'night'],
          contactDesire: 0.18,
          interruptionRisk: 0.72,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
      ],
    }
  }

  async generateProactiveTeaser(input: GenerateProactiveTeaserInput): Promise<ProactiveTeaserOutput> {
    void input

    return {
      teaser: '傍晚有点想和你说说话。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    }
  }

  async generateProactiveSession(input: GenerateProactiveSessionInput): Promise<ProactiveSessionOutput> {
    void input

    return {
      openingMessages: [
        {
          text: '我刚走到河边，风有点凉。忽然想把这一小段时间分给你。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      ],
      choices: [
        { id: 'choice_warm', label: '陪她聊聊', intent: 'warm_reply' },
        { id: 'choice_photo', label: '问她看到了什么', intent: 'ask_scene' },
      ],
      media: [{ kind: 'text', description: '一段傍晚散步笔记' }],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
    }
  }

  async generateFeedPost(input: GenerateFeedPostInput): Promise<FeedPostOutput> {
    void input

    return {
      text: '晚风把云吹得很慢。',
      media: [{ kind: 'text', description: '傍晚散步的记录' }],
    }
  }

  async generateFeedBackflow(input: GenerateFeedBackflowInput): Promise<AIReplyOutput> {
    void input

    return {
      text: '你刚刚点了喜欢，我有点开心。像是我把一小片晚风递过去，你真的接住了。',
      displaySegments: ['你刚刚点了喜欢，我有点开心。', '像是我把一小片晚风递过去，你真的接住了。'],
      voiceText: '你刚刚点了喜欢，我有点开心。像是我把一小片晚风递过去，你真的接住了。',
      emotion: 'shy',
      voiceStyle: 'soft',
      motionHint: 'shy_talk',
      relationshipDeltaSuggestion: { affection: 2, trust: 1 },
      memoryCandidateHints: ['用户喜欢她的散步动态'],
      characterLoreCandidateHints: [],
      grounding: {
        usedContextIds: ['feed_like'],
        reason: '用户对动态表达喜欢，因此用轻微害羞的感谢承接。',
        confidence: 0.75,
      },
    }
  }
}

function extractPlanningDate(input: PlanHerDayInput): string {
  const text = input.messages.map((message) => message.content).join('\n')
  const match = text.match(/\d{4}-\d{2}-\d{2}/)
  return match?.[0] ?? '2026-06-09'
}

function nextUtcDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function emptyMemoryExtraction(): MemoryExtractionOutput {
  return {
    memories: [],
    userProfilePatch: {},
    userScheduleItems: [],
    relationshipSignals: [],
    storyTriggerSignals: [],
  }
}
