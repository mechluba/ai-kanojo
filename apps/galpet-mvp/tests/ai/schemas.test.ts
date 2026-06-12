import { describe, expect, it } from 'vitest'

import {
  aiReplyOutputSchema,
  dayPlanningOutputSchema,
  feedPostOutputSchema,
  memoryExtractionOutputSchema,
  proactiveSessionOutputSchema,
  proactiveTeaserOutputSchema,
} from '../../src/ai/schemas'

describe('AI output schemas', () => {
  it('validates reply output needed by presentation and relationship policy', () => {
    const output = aiReplyOutputSchema.parse({
      text: '那今天就慢一点，我陪你待一会儿。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: { affection: 1, trust: 1 },
      memoryCandidateHints: ['用户今天说自己有点累'],
    })

    expect(output.text).toContain('慢一点')
    expect(output.relationshipDeltaSuggestion.trust).toBe(1)
  })

  it('normalizes common real-model reply drift into local safe enums and relationship objects', () => {
    const output = aiReplyOutputSchema.parse({
      text: '那你先靠过来休息一下。',
      emotion: 'gentle',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: 1,
      memoryCandidateHints: [],
    })

    expect(output.emotion).toBe('smile')
    expect(output.relationshipDeltaSuggestion).toEqual({ affection: 1 })
  })

  it('clamps out-of-range relationship deltas from real-model replies instead of failing the reply', () => {
    const output = aiReplyOutputSchema.parse({
      text: '那我还是会靠近你一点点。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: { affection: 12, trust: -99, familiarity: '7' },
      memoryCandidateHints: [],
    })

    expect(output.relationshipDeltaSuggestion).toEqual({
      affection: 5,
      trust: -5,
      familiarity: 5,
    })
  })

  it('caps reply memory hints from verbose model output instead of saving every suggestion', () => {
    const output = aiReplyOutputSchema.parse({
      text: '我会先记几件真正重要的事。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: {},
      memoryCandidateHints: Array.from({ length: 8 }, (_, index) => `记忆候选 ${index + 1}`),
    })

    expect(output.memoryCandidateHints).toEqual(['记忆候选 1', '记忆候选 2', '记忆候选 3', '记忆候选 4', '记忆候选 5'])
  })

  it('trims and caps reply text and memory hint length before TTS and memory storage', () => {
    const output = aiReplyOutputSchema.parse({
      text: `  ${'回'.repeat(700)}  `,
      emotion: 'smile',
      voiceStyle: ` ${'soft'.repeat(30)} `,
      motionHint: ` ${'soft_talk'.repeat(20)} `,
      relationshipDeltaSuggestion: {},
      memoryCandidateHints: [`  ${'记'.repeat(240)}  `],
    })

    expect(output.text).toHaveLength(600)
    expect(output.text.startsWith('回')).toBe(true)
    expect(output.voiceStyle).toHaveLength(64)
    expect(output.motionHint).toHaveLength(64)
    expect(output.memoryCandidateHints[0]).toHaveLength(160)
    expect(output.memoryCandidateHints[0]?.startsWith('记')).toBe(true)
  })

  it('filters blank reply memory hints after trimming instead of failing the reply', () => {
    const output = aiReplyOutputSchema.parse({
      text: '我会记住真正有用的部分。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: {},
      memoryCandidateHints: [' 用户喜欢雨天散步 ', ' ', '\n'],
    })

    expect(output.memoryCandidateHints).toEqual(['用户喜欢雨天散步'])
  })

  it('normalizes reply grounding so memory lab can show the model-reported reason', () => {
    const output = aiReplyOutputSchema.parse({
      text: '我会先陪你在这里停一下。',
      emotion: 'concerned',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
      relationshipDeltaSuggestion: {},
      memoryCandidateHints: [],
      grounding: {
        usedContextIds: ['mem_user_falling_behind', 'nagisa_013_repeating_third_year', ''],
        reason: `  ${'因为她把用户的落后感和自己的留级经历做了轻量连接。'.repeat(10)}  `,
        confidence: 1.4,
      },
    })

    expect(output.grounding).toEqual({
      usedContextIds: ['mem_user_falling_behind', 'nagisa_013_repeating_third_year'],
      reason: expect.stringContaining('落后感'),
      confidence: 1,
    })
    expect(output.grounding.reason.length).toBeLessThanOrEqual(220)
  })

  it('validates memory extraction output as structured memory candidates', () => {
    const output = memoryExtractionOutputSchema.parse({
      memories: [
        {
          kind: 'preference',
          summary: '用户喜欢雨天散步',
          confidence: 0.82,
        },
      ],
    })

    expect(output.memories[0]).toEqual({
      kind: 'preference',
      summary: '用户喜欢雨天散步',
      confidence: 0.82,
    })
  })

  it('caps extracted memory candidates from verbose model output', () => {
    const output = memoryExtractionOutputSchema.parse({
      memories: Array.from({ length: 12 }, (_, index) => ({
        kind: 'fact',
        summary: `结构化记忆 ${index + 1}`,
        confidence: 0.7,
      })),
    })

    expect(output.memories).toHaveLength(8)
    expect(output.memories.at(-1)?.summary).toBe('结构化记忆 8')
  })

  it('defaults omitted optional memory extraction arrays to empty results', () => {
    const output = memoryExtractionOutputSchema.parse({})

    expect(output.memories).toEqual([])
  })

  it('validates day planning as event objects rather than route scripts', () => {
    const output = dayPlanningOutputSchema.parse({
      events: [
        {
          id: 'event_1',
          title: '傍晚散步',
          summary: '她想在傍晚出门走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          memoryAnchors: [],
          mediaIntents: [{ kind: 'note', description: '晚风的颜色' }],
          status: 'planned',
        },
      ],
    })

    expect(output.events[0].id).toBe('event_1')
  })

  it('defaults omitted day planning arrays to empty product-safe collections', () => {
    const emptyPlan = dayPlanningOutputSchema.parse({})
    const eventWithoutHints = dayPlanningOutputSchema.parse({
      events: [
        {
          id: 'event_no_hints',
          title: '傍晚散步',
          summary: '她想在傍晚出门走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          status: 'planned',
        },
      ],
    })

    expect(emptyPlan.events).toEqual([])
    expect(eventWithoutHints.events[0]).toMatchObject({
      tags: [],
      memoryAnchors: [],
      mediaIntents: [],
    })
  })

  it('caps day planning events and nested event hint arrays from verbose model output', () => {
    const output = dayPlanningOutputSchema.parse({
      events: Array.from({ length: 24 }, (_, index) => ({
        id: `event_${index + 1}`,
        title: `事件 ${index + 1}`,
        summary: '她今天可能经历的一件事。',
        timeWindow: {
          start: '2026-06-09T16:30:00.000Z',
          end: '2026-06-09T18:00:00.000Z',
        },
        mood: 'gentle',
        tags: Array.from({ length: 10 }, (_tag, tagIndex) => `tag_${tagIndex + 1}`),
        contactDesire: 0.8,
        interruptionRisk: 0.2,
        memoryAnchors: Array.from({ length: 10 }, (_anchor, anchorIndex) => `mem_${anchorIndex + 1}`),
        mediaIntents: Array.from({ length: 5 }, (_intent, intentIndex) => ({
          kind: 'note',
          description: `媒体提示 ${intentIndex + 1}`,
        })),
        status: 'planned',
      })),
    })

    expect(output.events).toHaveLength(18)
    expect(output.events[0].tags).toHaveLength(6)
    expect(output.events[0].memoryAnchors).toHaveLength(6)
    expect(output.events[0].mediaIntents).toHaveLength(3)
  })

  it('deduplicates day planning events by model-provided id before storage', () => {
    const output = dayPlanningOutputSchema.parse({
      events: [
        {
          id: 'event_duplicate',
          title: '第一条事件',
          summary: '第一条应该保留。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'event_duplicate',
          title: '重复事件',
          summary: '重复 id 不应该覆盖第一条。',
          timeWindow: {
            start: '2026-06-09T19:30:00.000Z',
            end: '2026-06-09T20:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['duplicate'],
          contactDesire: 0.9,
          interruptionRisk: 0.1,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
        {
          id: 'event_unique',
          title: '另一条事件',
          summary: '不同 id 可以保留。',
          timeWindow: {
            start: '2026-06-09T20:30:00.000Z',
            end: '2026-06-09T21:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['note'],
          contactDesire: 0.5,
          interruptionRisk: 0.2,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
      ],
    })

    expect(output.events.map((event) => event.id)).toEqual(['event_duplicate', 'event_unique'])
    expect(output.events[0].title).toBe('第一条事件')
  })

  it('drops day planning events with non-forward time windows before proactive evaluation', () => {
    const output = dayPlanningOutputSchema.parse({
      events: [
        {
          id: 'event_valid',
          title: '有效事件',
          summary: '这个事件可以进入主动判断。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['walk'],
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'event_reversed',
          title: '倒置时间',
          summary: '结束时间早于开始时间。',
          timeWindow: {
            start: '2026-06-09T20:00:00.000Z',
            end: '2026-06-09T19:30:00.000Z',
          },
          mood: 'gentle',
          tags: ['bad'],
          contactDesire: 0.9,
          interruptionRisk: 0.1,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'planned',
        },
        {
          id: 'event_zero_length',
          title: '零长度时间',
          summary: '开始和结束相同。',
          timeWindow: {
            start: '2026-06-09T21:00:00.000Z',
            end: '2026-06-09T21:00:00.000Z',
          },
          mood: 'gentle',
          tags: ['bad'],
          contactDesire: 0.9,
          interruptionRisk: 0.1,
          memoryAnchors: [],
          mediaIntents: [],
          status: 'active',
        },
      ],
    })

    expect(output.events.map((event) => event.id)).toEqual(['event_valid'])
  })

  it('trims and caps day event text fields before storage and display', () => {
    const output = dayPlanningOutputSchema.parse({
      events: [
        {
          id: `  event_${'x'.repeat(120)}  `,
          title: `  ${'标题'.repeat(40)}  `,
          summary: `  ${'摘要'.repeat(160)}  `,
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: `  ${'gentle'.repeat(20)}  `,
          tags: [`  ${'tag'.repeat(30)}  `],
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          memoryAnchors: [`  ${'mem'.repeat(40)}  `],
          mediaIntents: [{ kind: 'note', description: `  ${'媒体'.repeat(120)}  ` }],
          status: 'planned',
        },
      ],
    })

    const event = output.events[0]
    expect(event.id).toHaveLength(80)
    expect(event.title).toHaveLength(48)
    expect(event.summary).toHaveLength(220)
    expect(event.mood).toHaveLength(48)
    expect(event.tags[0]).toHaveLength(32)
    expect(event.memoryAnchors[0]).toHaveLength(80)
    expect(event.mediaIntents[0]?.description).toHaveLength(160)
    expect(event.title.startsWith('标题')).toBe(true)
  })

  it('filters blank day event hints after trimming instead of failing the whole plan', () => {
    const output = dayPlanningOutputSchema.parse({
      events: [
        {
          id: 'event_blank_hints',
          title: '傍晚散步',
          summary: '她想在傍晚出门走走。',
          timeWindow: {
            start: '2026-06-09T16:30:00.000Z',
            end: '2026-06-09T18:00:00.000Z',
          },
          mood: 'gentle',
          tags: [' walk ', ' ', '\n'],
          contactDesire: 0.8,
          interruptionRisk: 0.2,
          memoryAnchors: [' mem_sleep ', ' ', '\t'],
          mediaIntents: [
            { kind: 'note', description: ' ' },
            { kind: 'note', description: ' 一页散步笔记 ' },
          ],
          status: 'planned',
        },
      ],
    })

    expect(output.events[0].tags).toEqual(['walk'])
    expect(output.events[0].memoryAnchors).toEqual(['mem_sleep'])
    expect(output.events[0].mediaIntents).toEqual([{ kind: 'note', description: '一页散步笔记' }])
  })

  it('validates proactive teaser output as AI language, not UI copy', () => {
    const output = proactiveTeaserOutputSchema.parse({
      teaser: '刚刚路过一条很安静的小路，突然有点想给你看。',
      emotion: 'smile',
      voiceStyle: 'soft',
      motionHint: 'soft_talk',
    })

    expect(output.teaser).toContain('想给你看')
  })

  it('validates proactive sessions with opening lines, choices, media, and performance hints', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: [
        {
          text: '我刚走到河边，风有点凉。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      ],
      choices: [{ id: 'choice_1', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [{ kind: 'text', description: '一段散步笔记' }],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
    })

    expect(output.openingMessages[0].text).toContain('河边')
  })

  it('caps proactive session arrays from verbose model output', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: Array.from({ length: 6 }, (_, index) => ({
        text: `开场 ${index + 1}`,
        emotion: 'smile',
        voiceStyle: 'soft',
        motionHint: 'soft_talk',
      })),
      choices: Array.from({ length: 7 }, (_, index) => ({
        id: `choice_${index + 1}`,
        label: `选择 ${index + 1}`,
        intent: `intent_${index + 1}`,
      })),
      media: Array.from({ length: 5 }, (_, index) => ({
        kind: 'text',
        description: `媒体 ${index + 1}`,
      })),
      expressionHints: Array.from({ length: 7 }, (_, index) => `expression_${index + 1}`),
      voiceStyleHints: Array.from({ length: 7 }, (_, index) => `voice_${index + 1}`),
    })

    expect(output.openingMessages).toHaveLength(3)
    expect(output.choices).toHaveLength(4)
    expect(output.media).toHaveLength(3)
    expect(output.expressionHints).toHaveLength(4)
    expect(output.voiceStyleHints).toHaveLength(4)
  })

  it('deduplicates proactive choices by model-provided id before rendering and reply routing', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: [
        {
          text: '我想和你说这个。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      ],
      choices: [
        { id: 'choice_same', label: '陪她聊聊', intent: 'warm_reply' },
        { id: 'choice_same', label: '重复按钮', intent: 'duplicate_reply' },
        { id: 'choice_other', label: '问她看到了什么', intent: 'ask_scene' },
      ],
      media: [],
      expressionHints: [],
      voiceStyleHints: [],
    })

    expect(output.choices.map((choice) => choice.id)).toEqual(['choice_same', 'choice_other'])
    expect(output.choices[0].label).toBe('陪她聊聊')
  })

  it('trims and caps proactive session text fields before rendering and TTS', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: [
        {
          text: `  ${'开场'.repeat(260)}  `,
          emotion: 'smile',
          voiceStyle: ` ${'soft'.repeat(30)} `,
          motionHint: ` ${'soft_talk'.repeat(20)} `,
        },
      ],
      choices: [
        {
          id: `  choice_${'x'.repeat(120)}  `,
          label: `  ${'选择'.repeat(40)}  `,
          intent: `  ${'intent'.repeat(40)}  `,
        },
      ],
      media: [{ kind: 'text', description: `  ${'媒体'.repeat(120)}  ` }],
      expressionHints: [`  ${'smile'.repeat(30)}  `],
      voiceStyleHints: [`  ${'soft'.repeat(30)}  `],
    })

    expect(output.openingMessages[0]?.text).toHaveLength(320)
    expect(output.openingMessages[0]?.voiceStyle).toHaveLength(64)
    expect(output.openingMessages[0]?.motionHint).toHaveLength(64)
    expect(output.choices[0]?.id).toHaveLength(80)
    expect(output.choices[0]?.label).toHaveLength(40)
    expect(output.choices[0]?.intent).toHaveLength(64)
    expect(output.media[0]?.description).toHaveLength(160)
    expect(output.expressionHints[0]).toHaveLength(64)
    expect(output.voiceStyleHints[0]).toHaveLength(64)
  })

  it('filters blank proactive session optional items after trimming', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: [
        {
          text: ' ',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
        {
          text: ' 我刚刚走到河边。 ',
          emotion: 'smile',
          voiceStyle: ' soft ',
          motionHint: ' soft_talk ',
        },
      ],
      choices: [
        { id: ' ', label: '空 id', intent: 'warm_reply' },
        { id: 'choice_valid', label: ' 陪她聊聊 ', intent: ' warm_reply ' },
        { id: 'choice_blank_label', label: ' ', intent: 'ask_scene' },
      ],
      media: [
        { kind: 'text', description: ' ' },
        { kind: 'text', description: ' 一段散步笔记 ' },
      ],
      expressionHints: [' smile ', ' ', '\n'],
      voiceStyleHints: [' soft ', ' ', '\t'],
    })

    expect(output.openingMessages).toMatchObject([
      { text: '我刚刚走到河边。', voiceStyle: 'soft', motionHint: 'soft_talk' },
    ])
    expect(output.choices).toEqual([{ id: 'choice_valid', label: '陪她聊聊', intent: 'warm_reply' }])
    expect(output.media).toEqual([{ kind: 'text', description: '一段散步笔记' }])
    expect(output.expressionHints).toEqual(['smile'])
    expect(output.voiceStyleHints).toEqual(['soft'])
  })

  it('defaults omitted proactive session optional arrays while keeping opening messages required', () => {
    const output = proactiveSessionOutputSchema.parse({
      openingMessages: [
        {
          text: '我刚刚走到河边。',
          emotion: 'smile',
          voiceStyle: 'soft',
          motionHint: 'soft_talk',
        },
      ],
    })

    expect(output.choices).toEqual([])
    expect(output.media).toEqual([])
    expect(output.expressionHints).toEqual([])
    expect(output.voiceStyleHints).toEqual([])
    expect(() => proactiveSessionOutputSchema.parse({})).toThrow()
  })

  it('validates feed posts generated from day events', () => {
    const output = feedPostOutputSchema.parse({
      text: '晚风把云吹得很慢。',
      media: [{ kind: 'text', description: '傍晚散步的记录' }],
    })

    expect(output.text).toContain('晚风')
  })

  it('defaults omitted feed media to an empty list while keeping feed text required', () => {
    const output = feedPostOutputSchema.parse({
      text: '晚风把云吹得很慢。',
    })

    expect(output.media).toEqual([])
    expect(() => feedPostOutputSchema.parse({ media: [] })).toThrow()
  })

  it('caps feed media suggestions from verbose model output', () => {
    const output = feedPostOutputSchema.parse({
      text: '今天的动态只保留必要素材。',
      media: Array.from({ length: 6 }, (_, index) => ({
        kind: 'text',
        description: `动态素材 ${index + 1}`,
      })),
    })

    expect(output.media).toHaveLength(3)
    expect(output.media.at(-1)?.description).toBe('动态素材 3')
  })

  it('trims and caps feed post text and media descriptions before display', () => {
    const output = feedPostOutputSchema.parse({
      text: `  ${'动态'.repeat(180)}  `,
      media: [{ kind: 'text', description: `  ${'素材'.repeat(120)}  ` }],
    })

    expect(output.text).toHaveLength(280)
    expect(output.media[0]?.description).toHaveLength(160)
    expect(output.text.startsWith('动态')).toBe(true)
  })
})
