import { describe, expect, it } from 'vitest'

import { collectProactiveSourceEvents } from '../../src/brain/ProactiveSources'
import { createDefaultRelationshipState, type EnvironmentSignal, type HeroineLifeState, type Memory, type UserScheduleItem } from '../../src/domain/types'

describe('ProactiveSources', () => {
  it('creates auditable proactive events from user schedule, promises, weather, news, story arcs, and recent chat', () => {
    const now = '2026-06-11T02:30:00.000Z'
    const userSchedule: UserScheduleItem[] = [{
      id: 'schedule_interview',
      title: '上午面试',
      summary: '用户上午有重要面试。',
      timeWindow: { start: '2026-06-11T03:30:00.000Z', end: '2026-06-11T04:30:00.000Z' },
      kind: 'interview',
      importance: 0.9,
      interruptionRisk: 0.7,
      status: 'planned',
      memoryAnchors: ['mem_interview'],
      origin: 'user_edit',
    }]
    const memories: Memory[] = [{
      id: 'mem_promise',
      kind: 'promise',
      summary: '用户答应今晚整理材料。',
      evidenceMessageIds: ['msg_1'],
      confidence: 0.82,
      createdAt: now,
      origin: 'memory_extraction',
    }]
    const environmentSignals: EnvironmentSignal[] = [
      {
        id: 'env_weather_rain',
        kind: 'weather',
        title: '上海有雨',
        summary: '当前有降水。',
        startsAt: now,
        relevance: 0.88,
        tags: ['weather', 'rain'],
        origin: 'external_api',
      },
      {
        id: 'env_holiday_tanabata',
        kind: 'holiday',
        title: '七夕',
        summary: '适合发一点温柔但不越界的问候。',
        startsAt: now,
        relevance: 0.82,
        tags: ['holiday', 'romance'],
        origin: 'external_api',
      },
      {
        id: 'env_social_friend_cafe',
        kind: 'local_event',
        title: '朋友动态：甜品店新品',
        summary: '她的信息圈里有人提到附近甜品店出了草莓芭菲。',
        startsAt: now,
        relevance: 0.76,
        tags: ['social', 'dessert', 'photo'],
        origin: 'scenario_seed',
      },
      {
        id: 'env_news_ai',
        kind: 'news',
        title: 'AI 产品新闻',
        summary: '新的 AI 产品发布。',
        startsAt: now,
        relevance: 0.7,
        tags: ['news', 'tech'],
        origin: 'external_api',
      },
    ]
    const heroineLifeState: HeroineLifeState = {
      id: 'life_state_current',
      currentActivity: '在甜品店试新品',
      location: 'dessert_shop',
      mood: 'bright',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_cafe_photo',
      contextIds: ['event_cafe_photo'],
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      enteredAt: now,
      updatedAt: now,
      transitionReason: 'day_event_started',
      origin: 'ai_generated',
    }

    const result = collectProactiveSourceEvents({
      now,
      relationship: { ...createDefaultRelationshipState(now), stage: 'close' },
      memories,
      recentMessages: [{ id: 'msg_recent', role: 'user', source: 'chat', text: '我有点紧张。', createdAt: now }],
      userProfile: {
        id: 'profile',
        summary: '用户关注 AI 产品。',
        interests: ['AI 产品'],
        sensitivities: [],
        informationPreferences: ['科技新闻'],
        updatedAt: now,
      },
      userSchedule,
      storyArcs: [{
        id: 'story_origin_family',
        title: '原生家庭深聊',
        summary: '关系足够时可以聊。',
        status: 'available',
        requiredStage: 'close',
        triggerTags: ['family'],
        relatedBiographyIds: ['bio_family'],
        discussedMemoryIds: [],
        updatedAt: now,
      }],
      environmentSignals,
      heroineLifeState,
    })

    expect(result.runs.map((run) => run.sourceId)).toEqual(expect.arrayContaining([
      'user_schedule',
      'promise',
      'weather',
      'news',
      'holiday',
      'social_circle',
      'media_intent',
      'story_arc',
      'recent_chat',
    ]))
    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'event_user_schedule_schedule_interview', tags: expect.arrayContaining(['source:user_schedule']) }),
      expect.objectContaining({ id: 'event_promise_mem_promise', tags: expect.arrayContaining(['source:promise']) }),
      expect.objectContaining({ id: 'event_weather_env_weather_rain', origin: 'external_api', tags: expect.arrayContaining(['source:weather']) }),
      expect.objectContaining({ id: 'event_news_env_news_ai', origin: 'external_api', tags: expect.arrayContaining(['source:news']) }),
      expect.objectContaining({ id: 'event_holiday_env_holiday_tanabata', tags: expect.arrayContaining(['source:holiday']) }),
      expect.objectContaining({ id: 'event_social_env_social_friend_cafe', tags: expect.arrayContaining(['source:social_circle', 'social']) }),
      expect.objectContaining({
        id: 'event_media_intent_life_state_current',
        tags: expect.arrayContaining(['source:media_intent', 'selfie']),
        mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
        memoryAnchors: ['life_state_current', 'event_cafe_photo'],
      }),
      expect.objectContaining({ id: 'event_story_story_origin_family', tags: expect.arrayContaining(['source:story_arc', 'stage:close']) }),
      expect.objectContaining({ id: 'event_recent_chat_msg_recent', tags: expect.arrayContaining(['source:recent_chat']) }),
    ]))
  })

  it('runs registered custom proactive sources and records their source runs', () => {
    const now = '2026-06-11T02:30:00.000Z'

    const result = collectProactiveSourceEvents({
      now,
      relationship: { ...createDefaultRelationshipState(now), stage: 'friend' },
      memories: [],
      recentMessages: [],
      userSchedule: [],
      storyArcs: [],
      environmentSignals: [],
    }, {
      sources: [
        {
          id: 'festival',
          label: '节日事件',
          collect(input) {
            return {
              inputIds: [],
              events: [{
                id: 'event_festival_demo',
                title: '今天是小镇夏日祭',
                summary: '她想在夏日祭开始前问问用户要不要听她说说摊位。',
                timeWindow: {
                  start: input.now,
                  end: '2026-06-11T04:30:00.000Z',
                },
                mood: 'playful',
                tags: ['source:festival', 'festival'],
                contactDesire: 0.77,
                interruptionRisk: 0.16,
                memoryAnchors: [],
                mediaIntents: [{ kind: 'note', description: '夏日祭摊位' }],
                status: 'active',
                origin: 'ai_generated',
              }],
            }
          },
        },
      ],
    })

    expect(result.runs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceId: 'festival',
        sourceLabel: '节日事件',
        outputCandidateIds: ['event_festival_demo'],
      }),
    ]))
    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'event_festival_demo',
        tags: expect.arrayContaining(['source:festival']),
      }),
    ]))
  })
})
