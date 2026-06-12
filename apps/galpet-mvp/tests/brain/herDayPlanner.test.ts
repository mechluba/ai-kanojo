import { describe, expect, it } from 'vitest'

import type { AIClient, PlanHerDayInput } from '../../src/ai/AIClient'
import { HerDayPlanner } from '../../src/brain/HerDayPlanner'
import { createDefaultRelationshipState, type Memory, type Message } from '../../src/domain/types'

describe('HerDayPlanner', () => {
  it('plans her day with relationship, memory, recent-message, and current-time context', async () => {
    let capturedInput: PlanHerDayInput | undefined
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay(input) {
        capturedInput = input
        return {
          events: [
            {
              id: 'event_library_1',
              title: '图书馆自习',
              summary: '她下午去图书馆整理笔记。',
              timeWindow: {
                start: '2026-06-09T14:00:00.000Z',
                end: '2026-06-09T16:00:00.000Z',
              },
              mood: 'calm',
              tags: ['study'],
              contactDesire: 0.62,
              interruptionRisk: 0.2,
              memoryAnchors: ['memory_exam'],
              mediaIntents: [{ kind: 'note', description: '一页整理好的笔记' }],
              status: 'planned',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const planner = new HerDayPlanner(ai)
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 22,
      trust: 18,
      stage: 'friend' as const,
    }
    const memories: Memory[] = [
      {
        id: 'memory_exam',
        kind: 'promise',
        summary: '用户记得她这周有考试',
        evidenceMessageIds: ['msg_user_1'],
        confidence: 0.91,
        createdAt: '2026-06-09T08:05:00.000Z',
      },
    ]
    const recentMessages: Message[] = [
      {
        id: 'msg_user_1',
        role: 'user',
        source: 'chat',
        text: '你今天复习顺利吗？',
        createdAt: '2026-06-09T08:10:00.000Z',
      },
    ]

    const plan = await planner.plan({
      relationship,
      memories,
      recentMessages,
      now: '2026-06-09T09:00:00.000Z',
    })

    expect(plan.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'event_library_1', title: '图书馆自习' }),
    ]))
    expect(plan.events[0]?.timeWindow.start).toBe('2026-06-09T00:00:00.000Z')
    expect(plan.events.at(-1)?.timeWindow.end).toBe('2026-06-10T00:00:00.000Z')
    expect(capturedInput?.systemPrompt).toContain('HerDayEvent objects')
    expect(capturedInput?.systemPrompt).toContain('Do not generate route scripts or UI dialogue')
    expect(capturedInput?.systemPrompt).toContain('lifePlanning.fixedCommitments')
    expect(capturedInput?.systemPrompt).toContain('biographyPlanningHints')
    expect(capturedInput?.systemPrompt).not.toContain('Use supplied userSchedule, environmentSignals, memories, biography')
    const planningContext = JSON.parse(capturedInput?.messages[0]?.content ?? '{}')
    expect(planningContext).toMatchObject({
      task: 'Plan GalPet heroine day events from life-planning inputs',
      now: '2026-06-09T09:00:00.000Z',
      relationship: {
        stage: 'friend',
        affection: 22,
        trust: 18,
      },
      recentRelationship: {
        memories: [{ id: 'memory_exam', summary: '用户记得她这周有考试' }],
        recentMessages: [{ id: 'msg_user_1', text: '你今天复习顺利吗？' }],
      },
      output: 'Return JSON only. Generate her own daily life timeline; do not create news/weather/user-schedule entries as her day events.',
    })
    expect(planningContext.lifePlanning).toMatchObject({
      bodyAndEnergy: expect.any(Object),
      routineTemplate: expect.any(Object),
      relationshipBoundary: expect.objectContaining({ stage: 'friend' }),
      personaCore: expect.objectContaining({ name: '海子姐' }),
    })
    expect(planningContext.persona).toBeUndefined()
  })

  it('normalizes AI output into a full daily life timeline without news or weather source events', async () => {
    const ai: AIClient = {
      async generateReply() {
        throw new Error('not needed')
      },
      async planHerDay() {
        return {
          events: [
            {
              id: 'event_news_ai',
              title: '看看 AI 新闻',
              summary: '外部新闻应该留在信息圈，不应该成为她的一天日程。',
              timeWindow: {
                start: '2026-06-09T10:00:00.000Z',
                end: '2026-06-09T11:00:00.000Z',
              },
              mood: 'curious',
              tags: ['source:news', 'tech'],
              contactDesire: 0.7,
              interruptionRisk: 0.2,
              memoryAnchors: [],
              mediaIntents: [{ kind: 'link', description: 'AI 新闻链接' }],
              status: 'planned',
            },
            {
              id: 'event_lunch',
              title: '午饭和休息',
              summary: '她给自己做了简单午饭，之后在桌前休息。',
              timeWindow: {
                start: '2026-06-09T12:00:00.000Z',
                end: '2026-06-09T13:00:00.000Z',
              },
              mood: 'calm',
              tags: ['source:her_day', 'meal'],
              contactDesire: 0.46,
              interruptionRisk: 0.24,
              memoryAnchors: [],
              mediaIntents: [],
              status: 'planned',
            },
          ],
        }
      },
      async generateProactiveTeaser() {
        throw new Error('not needed')
      },
      async generateProactiveSession() {
        throw new Error('not needed')
      },
      async generateFeedPost() {
        throw new Error('not needed')
      },
      async generateFeedBackflow() {
        throw new Error('not needed')
      },
    }
    const planner = new HerDayPlanner(ai)

    const plan = await planner.plan({
      relationship: createDefaultRelationshipState('2026-06-09T09:00:00.000Z'),
      memories: [],
      recentMessages: [],
      now: '2026-06-09T09:00:00.000Z',
    })

    expect(plan.events[0]?.timeWindow.start).toBe('2026-06-09T00:00:00.000Z')
    expect(plan.events.at(-1)?.timeWindow.end).toBe('2026-06-10T00:00:00.000Z')
    expect(hasNoGapsOrOverlaps(plan.events.map((event) => event.timeWindow))).toBe(true)
    expect(plan.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'event_lunch',
        title: '午饭和休息',
      }),
    ]))
    expect(plan.events.some((event) => event.id === 'event_news_ai')).toBe(false)
    expect(plan.events.flatMap((event) => event.tags)).not.toEqual(expect.arrayContaining(['source:news', 'source:weather']))
  })
})

function hasNoGapsOrOverlaps(windows: Array<{ start: string; end: string }>): boolean {
  return windows.every((window, index) => {
    if (Date.parse(window.end) <= Date.parse(window.start)) {
      return false
    }
    if (index === 0) {
      return true
    }
    return Date.parse(window.start) === Date.parse(windows[index - 1].end)
  })
}
