import { describe, expect, it } from 'vitest'

import { ContextBuilder, defaultReplyContextSources, type ReplyContextSource } from '../../src/brain/ContextBuilder'
import {
  createDefaultRelationshipState,
  type EnvironmentSignal,
  type HerDayEvent,
  type HeroineLifeState,
  type Memory,
  type Message,
  type StoryArcState,
  type UserProfile,
  type UserScheduleItem,
} from '../../src/domain/types'

describe('ContextBuilder', () => {
  it('builds reply context with local state and preserves stored message roles', () => {
    const builder = new ContextBuilder()
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      affection: 42,
      trust: 37,
      familiarity: 18,
      stage: 'acquaintance' as const,
    }
    const memories: Memory[] = [
      {
        id: 'mem_sleep_1',
        kind: 'habit',
        summary: '用户最近睡得很晚',
        evidenceMessageIds: ['msg_user_1'],
        confidence: 0.82,
        createdAt: '2026-06-09T07:50:00.000Z',
      },
    ]
    const dayEvents: HerDayEvent[] = [
      {
        id: 'event_library_1',
        title: '午后图书馆',
        summary: '她整理考试笔记。',
        timeWindow: {
          start: '2026-06-09T14:00:00.000Z',
          end: '2026-06-09T16:00:00.000Z',
        },
        mood: 'focused',
        tags: ['study'],
        contactDesire: 0.36,
        interruptionRisk: 0.4,
        memoryAnchors: ['mem_sleep_1'],
        mediaIntents: [{ kind: 'note', description: '一页整理好的笔记' }],
        status: 'active',
      },
    ]
    const messages: Message[] = [
      {
        id: 'msg_system_1',
        role: 'system',
        source: 'debug',
        text: 'debug guardrail context',
        createdAt: '2026-06-09T08:00:00.000Z',
      },
      {
        id: 'msg_user_1',
        role: 'user',
        source: 'chat',
        text: '你今天复习顺利吗？',
        createdAt: '2026-06-09T08:10:00.000Z',
      },
      {
        id: 'msg_heroine_1',
        role: 'heroine',
        source: 'chat',
        text: '我在整理笔记。',
        createdAt: '2026-06-09T08:10:20.000Z',
      },
    ]

    const built = builder.buildReplyMessages(messages, relationship, {
      now: '2026-06-09T08:11:00.000Z',
      memories,
      dayEvents,
    })

    expect(built[0]).toEqual({
      role: 'system',
      content: 'relationship stage=acquaintance, affection=42, trust=37, heroine=海子姐',
    })
    const localContext = JSON.parse(built[1]?.content ?? '{}')
    expect(localContext).toMatchObject({
      task: 'Reply as GalPet heroine using current local context',
      now: '2026-06-09T08:11:00.000Z',
      relationship: {
        stage: 'acquaintance',
        affection: 42,
        trust: 37,
        familiarity: 18,
      },
      memories: [{ id: 'mem_sleep_1', summary: '用户最近睡得很晚' }],
      dayEvents: [{ id: 'event_library_1', title: '午后图书馆', status: 'active' }],
    })
    expect(built.slice(2)).toEqual([
      { role: 'system', content: 'debug guardrail context' },
      { role: 'user', content: '你今天复习顺利吗？' },
      { role: 'assistant', content: '我在整理笔记。' },
    ])
  })

  it('injects the configured heroine persona into reply and day-planning context', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const persona = {
      name: '海子姐',
      profile: '住在手机里的 AI galgame 女主，重视真实日常和长期关系。',
      speakingStyle: '自然、亲近、带一点克制的调侃，不像客服助手。',
    }

    const replyContext = JSON.parse(
      builder.buildReplyMessages([], relationship, {
        now: '2026-06-09T09:00:00.000Z',
        persona,
      })[1]?.content ?? '{}',
    )
    const planningContext = JSON.parse(
      builder.buildDayPlanningMessages(relationship, '2026-06-09T09:00:00.000Z', [], [], { persona })[0]?.content ?? '{}',
    )

    expect(replyContext.persona).toEqual(persona)
    expect(planningContext.lifePlanning.personaCore).toEqual(persona)
    expect(planningContext.persona).toBeUndefined()
  })

  it('builds day planning from human-like life planning layers instead of full character memory', () => {
    const builder = new ContextBuilder()
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      stage: 'friend' as const,
      affection: 36,
      trust: 30,
      familiarity: 18,
    }
    const persona = {
      name: '古河渚',
      profile: '体弱但努力维持普通生活的少女。',
      speakingStyle: '温柔、慢一点。',
      biography: Array.from({ length: 24 }, (_, index) => ({
        id: `bio_${index}`,
        title: `Biography ${index}`,
        summary: index < 6 ? `生活规律相关经历 ${index}` : `深层传记 ${index}`,
        revealGate: 'friend' as const,
        cuePhrases: [],
        tags: index < 6 ? ['biography', 'daily-life', 'routine'] : ['deep-biography', 'future'],
      })),
      interests: ['戏剧部', '学校生活', '团子歌', '家里的面包店'],
      likes: ['被耐心等待', '小小的鼓励'],
      dislikes: ['被催促'],
      relationshipAttitudes: {
        friend: '会更认真承接用户情绪，也可以提到自己害怕落后的经历。',
      },
    }
    const environmentSignals: EnvironmentSignal[] = Array.from({ length: 6 }, (_, index) => ({
      id: `env_${index}`,
      kind: index === 0 ? 'weather' : 'news',
      title: `环境 ${index}`,
      summary: `摘要-${'很长'.repeat(200)}`,
      startsAt: `2026-06-09T0${index}:00:00.000Z`,
      endsAt: `2026-06-09T1${index}:00:00.000Z`,
      relevance: 0.9 - index * 0.1,
      tags: ['daily'],
    }))
    const recentMessages: Message[] = Array.from({ length: 8 }, (_, index) => ({
      id: `msg_${index}`,
      role: index % 2 === 0 ? 'user' : 'heroine',
      source: 'chat',
      text: `消息-${index}-${'很长'.repeat(400)}`,
      createdAt: `2026-06-09T08:0${index}:00.000Z`,
    }))

    const planningContext = JSON.parse(
      builder.buildDayPlanningMessages(
        relationship,
        '2026-06-09T09:00:00.000Z',
        [],
        recentMessages,
        { persona, environmentSignals },
      )[0]?.content ?? '{}',
    )

    expect(planningContext.task).toBe('Plan GalPet heroine day events from life-planning inputs')
    expect(planningContext.persona).toBeUndefined()
    expect(planningContext.characterBiography).toBeUndefined()
    expect(planningContext.lifePlanning.personaCore).toEqual({
      name: '古河渚',
      profile: '体弱但努力维持普通生活的少女。',
      speakingStyle: '温柔、慢一点。',
    })
    expect(planningContext.lifePlanning.routineTemplate.interests).toEqual(['戏剧部', '学校生活', '团子歌', '家里的面包店'])
    expect(planningContext.lifePlanning.biographyPlanningHints).toHaveLength(5)
    expect(planningContext.lifePlanning.biographyPlanningHints.map((item: { id: string }) => item.id)).not.toContain('bio_6')
    expect(planningContext.environmentSignals).toHaveLength(3)
    expect(planningContext.environmentSignals[0].summary.length).toBeLessThanOrEqual(160)
    expect(planningContext.recentRelationship.recentMessages).toHaveLength(4)
    expect(planningContext.recentRelationship.recentMessages[0].text.length).toBeLessThanOrEqual(360)
    expect(JSON.stringify(planningContext).length).toBeLessThan(7000)
  })

  it('returns a layer trace that mirrors the reply prompt layers', () => {
    const builder = new ContextBuilder()
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      stage: 'friend' as const,
      affection: 46,
      trust: 33,
      familiarity: 21,
    }
    const persona = {
      name: '古河渚',
      profile: '身体弱但努力生活的少女。',
      speakingStyle: '温柔、慢一点、不会突然强势。',
      oocGuards: ['不要越过关系阶段直接倾诉深层创伤'],
      biography: [
        {
          id: 'nagisa_public_home',
          title: 'Small Family House',
          summary: '她在热闹的小家庭里长大。',
          revealGate: 'acquaintance' as const,
          tags: ['family'],
        },
        {
          id: 'nagisa_close_guilt',
          title: 'Parents Sacrifice',
          summary: '她害怕自己的幸福让别人付出代价。',
          revealGate: 'close' as const,
          tags: ['deep-biography'],
        },
      ],
    }
    const memories: Memory[] = [
      {
        id: 'mem_user_interview',
        kind: 'promise',
        summary: '用户明天要面试，希望被轻轻提醒。',
        evidenceMessageIds: ['msg_user_1'],
        confidence: 0.86,
        createdAt: '2026-06-09T07:50:00.000Z',
      },
    ]
    const dayEvents: HerDayEvent[] = [
      {
        id: 'event_evening_note',
        title: '傍晚写便签',
        summary: '她想把明天面试的小鼓励写下来。',
        timeWindow: {
          start: '2026-06-09T16:00:00.000Z',
          end: '2026-06-09T17:00:00.000Z',
        },
        mood: 'gentle',
        tags: ['encouragement'],
        contactDesire: 0.76,
        interruptionRisk: 0.18,
        memoryAnchors: ['mem_user_interview'],
        mediaIntents: [],
        status: 'active',
      },
    ]
    const messages: Message[] = [
      {
        id: 'msg_user_1',
        role: 'user',
        source: 'chat',
        text: '明天面试，有点害怕。',
        createdAt: '2026-06-09T08:10:00.000Z',
      },
    ]

    const built = builder.buildReplyContext(messages, relationship, {
      now: '2026-06-09T08:11:00.000Z',
      memories,
      dayEvents,
      persona,
    })
    const promptContext = JSON.parse(built.messages[1]?.content ?? '{}')

    expect(promptContext.characterBiography).toMatchObject([{ id: 'nagisa_public_home' }])
    expect(promptContext.characterBiography.map((event: { id: string }) => event.id)).not.toContain('nagisa_close_guilt')
    expect(built.trace).toMatchObject({
      action: 'reply',
      persona: { name: '古河渚' },
      relationship: { stage: 'friend', affection: 46, trust: 33 },
      oocGuards: ['不要越过关系阶段直接倾诉深层创伤'],
      characterBiography: [{ id: 'nagisa_public_home' }],
      userMemories: [{ id: 'mem_user_interview' }],
      dayEvents: [{ id: 'event_evening_note' }],
      recentMessages: [{ id: 'msg_user_1', role: 'user' }],
    })
    expect(built.trace.userMemories.map((memory) => memory.id)).toEqual(
      promptContext.memories.map((memory: { id: string }) => memory.id),
    )
    expect(builder.buildReplyMessages(messages, relationship, {
      now: '2026-06-09T08:11:00.000Z',
      memories,
      dayEvents,
      persona,
    })).toEqual(
      built.messages,
    )
  })

  it('collects extensible context layers for profile, schedule, story, and environment sources', () => {
    const builder = new ContextBuilder()
    const relationship = {
      ...createDefaultRelationshipState('2026-06-09T08:00:00.000Z'),
      stage: 'friend' as const,
      affection: 48,
      trust: 38,
      familiarity: 27,
    }
    const persona = {
      name: '古河渚',
      profile: '身体弱但努力生活的少女。',
      speakingStyle: '温柔、慢一点。',
      interests: ['戏剧部', '古老的团子歌'],
      likes: ['被耐心等待', '家庭面包店的热闹'],
      dislikes: ['被催促', '突然逼问深层创伤'],
      relationshipAttitudes: {
        friend: '会更愿意分享日常，但仍然不会把最深的愧疚一次说完。',
      },
      informationSources: ['学校公告', '小镇天气'],
      oocGuards: ['不要越过关系阶段直接倾诉深层创伤'],
    }
    const userProfile: UserProfile = {
      id: 'user_profile_main',
      displayName: '陆顾君',
      summary: '用户做事容易觉得自己落后，但会认真准备重要节点。',
      interests: ['AI 产品', '游戏'],
      sensitivities: ['被比较进度'],
      activeHours: { startHour: 9, endHour: 23 },
      sleepHours: { startHour: 1, endHour: 8 },
      preferredAddress: '你',
      informationPreferences: ['科技新闻', '游戏新闻'],
      updatedAt: '2026-06-09T08:00:00.000Z',
      origin: 'scenario_seed',
    }
    const userSchedule: UserScheduleItem[] = [
      {
        id: 'user_schedule_interview',
        title: '明天面试',
        summary: '用户明天上午有面试，今晚需要早点休息。',
        timeWindow: {
          start: '2026-06-10T09:30:00.000Z',
          end: '2026-06-10T10:30:00.000Z',
        },
        kind: 'interview',
        importance: 0.92,
        interruptionRisk: 0.78,
        status: 'planned',
        memoryAnchors: ['mem_user_interview'],
        origin: 'user_edit',
      },
    ]
    const storyArcs: StoryArcState[] = [
      {
        id: 'story_origin_family',
        title: '原生家庭深聊',
        summary: '关系足够后才允许谈到她对家庭亏欠的理解。',
        status: 'locked',
        requiredStage: 'close',
        triggerTags: ['family', 'guilt'],
        relatedBiographyIds: ['nagisa_019_discovering_old_guilt'],
        discussedMemoryIds: [],
        updatedAt: '2026-06-09T08:00:00.000Z',
        origin: 'scenario_seed',
      },
    ]
    const environmentSignals: EnvironmentSignal[] = [
      {
        id: 'env_rain_tomorrow',
        kind: 'weather',
        title: '明天小雨',
        summary: '明天上午可能下雨，适合提醒用户带伞。',
        startsAt: '2026-06-10T07:00:00.000Z',
        endsAt: '2026-06-10T12:00:00.000Z',
        relevance: 0.81,
        tags: ['weather', 'rain'],
        origin: 'external_api',
        sourceRunId: 'external_run_weather',
      },
    ]

    const built = builder.buildReplyContext([], relationship, {
      now: '2026-06-09T20:00:00.000Z',
      persona,
      userProfile,
      userSchedule,
      storyArcs,
      environmentSignals,
      heroineLifeState: {
        id: 'life_state_current',
        currentActivity: '在甜品店试新品',
        location: 'dessert_shop',
        mood: 'bright',
        energy: 'normal',
        bodyState: 'okay',
        availability: 'available',
        activeEventId: 'event_dessert',
        contextIds: ['event_dessert', 'env_rain_tomorrow'],
        mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
        enteredAt: '2026-06-09T19:40:00.000Z',
        updatedAt: '2026-06-09T20:00:00.000Z',
        transitionReason: 'day_event_started',
        origin: 'ai_generated',
      } satisfies HeroineLifeState,
    })
    const promptContext = JSON.parse(built.messages[1]?.content ?? '{}')

    expect(built.trace.contextLayers.map((layer) => layer.sourceId)).toEqual([
      'character_core',
      'character_preferences',
      'relationship_attitude',
      'heroine_life_state',
      'story_state',
      'user_profile',
      'environment',
      'user_schedule',
      'user_memory',
      'character_biography',
      'her_day',
      'recent_messages',
    ])
    expect(promptContext.contextLayers).toEqual(built.trace.contextLayers)
    expect(promptContext.heroineLifeState).toMatchObject({
      id: 'life_state_current',
      currentActivity: '在甜品店试新品',
      location: 'dessert_shop',
      mediaIntents: [{ kind: 'photo', description: '草莓芭菲旁边的近景自拍' }],
      origin: 'ai_generated',
    })
    expect(built.trace.contextLayers.find((layer) => layer.sourceId === 'heroine_life_state')).toMatchObject({
      label: '角色生活状态',
      dataOrigin: 'ai_generated',
      items: [expect.objectContaining({ id: 'life_state_current', kind: 'heroine_life_state' })],
    })
    expect(promptContext.userProfile).toMatchObject({ id: 'user_profile_main', preferredAddress: '你' })
    expect(promptContext.userSchedule).toMatchObject([{ id: 'user_schedule_interview', kind: 'interview', origin: 'user_edit' }])
    expect(promptContext.storyArcs).toMatchObject([{ id: 'story_origin_family', status: 'locked', origin: 'scenario_seed' }])
    expect(promptContext.environmentSignals).toMatchObject([{ id: 'env_rain_tomorrow', kind: 'weather', origin: 'external_api', sourceRunId: 'external_run_weather' }])
    expect(built.trace.contextLayers.find((layer) => layer.sourceId === 'environment')).toMatchObject({
      dataOrigin: 'external_api',
      items: [{ id: 'env_rain_tomorrow', origin: 'external_api', sourceRunId: 'external_run_weather' }],
    })
    expect(built.trace.contextLayers.find((layer) => layer.sourceId === 'relationship_attitude')).toMatchObject({
      includedInPrompt: true,
      priority: 90,
      items: [{ id: 'relationship_attitude_friend' }],
    })
  })

  it('allows reply context sources to be registered without editing the core builder', () => {
    const customSource: ReplyContextSource = {
      id: 'custom_world_state',
      label: '自定义世界状态',
      collect() {
        return {
          sourceId: 'custom_world_state',
          label: '自定义世界状态',
          reason: '测试新上下文来源可以通过 registry 进入 prompt。',
          priority: 61,
          tokenBudget: 120,
          dataOrigin: 'user_edit',
          includedInPrompt: true,
          items: [{
            id: 'custom_world_state_001',
            kind: 'custom',
            title: '自定义事项',
            summary: '用户正在验证可插拔上下文来源。',
            origin: 'user_edit',
          }],
        }
      },
    }
    const builder = new ContextBuilder({
      replyContextSources: [...defaultReplyContextSources, customSource],
    })
    const built = builder.buildReplyContext([
      makeMessage({ id: 'msg_user_context_source', text: '我们测试一下新的上下文来源。' }),
    ], createDefaultRelationshipState('2026-06-09T08:00:00.000Z'), {
      now: '2026-06-09T08:01:00.000Z',
    })

    expect(built.trace.contextLayers).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceId: 'custom_world_state',
        items: [expect.objectContaining({ id: 'custom_world_state_001' })],
      }),
    ]))
    expect(built.messages[1]?.content).toContain('custom_world_state_001')
  })

  it('limits day planning context to the most recent memories and messages', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const memories: Memory[] = Array.from({ length: 14 }, (_, index) => ({
      id: `mem_${index}`,
      kind: 'fact',
      summary: `memory ${index}`,
      evidenceMessageIds: [`msg_${index}`],
      confidence: 0.7,
      createdAt: '2026-06-09T08:00:00.000Z',
    }))
    const recentMessages: Message[] = Array.from({ length: 14 }, (_, index) => ({
      id: `msg_${index}`,
      role: index % 2 === 0 ? 'user' : 'heroine',
      source: 'chat',
      text: `message ${index}`,
      createdAt: '2026-06-09T08:00:00.000Z',
    }))

    const built = builder.buildDayPlanningMessages(
      relationship,
      '2026-06-09T09:00:00.000Z',
      memories,
      recentMessages,
    )

    const planningContext = JSON.parse(built[0]?.content ?? '{}')
    expect(planningContext.recentRelationship.memories).toHaveLength(6)
    expect(planningContext.recentRelationship.memories[0]).toMatchObject({ id: 'mem_8' })
    expect(planningContext.recentRelationship.memories[5]).toMatchObject({ id: 'mem_13' })
    expect(planningContext.recentRelationship.recentMessages).toHaveLength(4)
    expect(planningContext.recentRelationship.recentMessages[0]).toMatchObject({ id: 'msg_10' })
    expect(planningContext.recentRelationship.recentMessages[3]).toMatchObject({ id: 'msg_13' })
  })

  it('limits reply context to recent messages while keeping local memory and day-event caps', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const messages: Message[] = Array.from({ length: 20 }, (_, index) => ({
      id: `msg_${index}`,
      role: index % 2 === 0 ? 'user' : 'heroine',
      source: 'chat',
      text: `message ${index}`,
      createdAt: `2026-06-09T08:${String(index).padStart(2, '0')}:00.000Z`,
    }))
    const memories: Memory[] = Array.from({ length: 14 }, (_, index) => ({
      id: `mem_${index}`,
      kind: 'fact',
      summary: `memory ${index}`,
      evidenceMessageIds: [`msg_${index}`],
      confidence: 0.7,
      createdAt: '2026-06-09T08:00:00.000Z',
    }))
    const dayEvents: HerDayEvent[] = Array.from({ length: 10 }, (_, index) => ({
      id: `event_${index}`,
      title: `事件 ${index}`,
      summary: `她今天的事件 ${index}`,
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: [],
      contactDesire: 0.5,
      interruptionRisk: 0.2,
      memoryAnchors: [],
      mediaIntents: [],
      status: 'active',
    }))

    const built = builder.buildReplyMessages(messages, relationship, {
      now: '2026-06-09T09:00:00.000Z',
      memories,
      dayEvents,
    })

    const localContext = JSON.parse(built[1]?.content ?? '{}')
    expect(localContext.memories).toHaveLength(12)
    expect(localContext.memories[0]).toMatchObject({ id: 'mem_2' })
    expect(localContext.dayEvents).toHaveLength(8)
    expect(localContext.dayEvents[0]).toMatchObject({ id: 'event_2' })
    expect(built.slice(2).map((message) => message.content)).toEqual(
      Array.from({ length: 16 }, (_, index) => `message ${index + 4}`),
    )
  })

  it('selects recent reply context by timestamps when storage returns unsorted lists', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const unsortedMessages: Message[] = [
      makeMessage(19),
      makeMessage(2),
      makeMessage(18),
      makeMessage(0),
      makeMessage(17),
      makeMessage(1),
      makeMessage(16),
      makeMessage(15),
      makeMessage(14),
      makeMessage(13),
      makeMessage(12),
      makeMessage(11),
      makeMessage(10),
      makeMessage(9),
      makeMessage(8),
      makeMessage(7),
      makeMessage(6),
      makeMessage(5),
      makeMessage(4),
      makeMessage(3),
    ]
    const unsortedMemories: Memory[] = [
      makeMemory(13, { lastUsedAt: '2026-06-09T08:13:00.000Z' }),
      makeMemory(0, { lastUsedAt: '2026-06-09T08:00:00.000Z' }),
      makeMemory(12, { lastUsedAt: '2026-06-09T08:12:00.000Z' }),
      makeMemory(1, { lastUsedAt: '2026-06-09T08:01:00.000Z' }),
      makeMemory(11, { lastUsedAt: '2026-06-09T08:11:00.000Z' }),
      makeMemory(10, { lastUsedAt: '2026-06-09T08:10:00.000Z' }),
      makeMemory(9, { lastUsedAt: '2026-06-09T08:09:00.000Z' }),
      makeMemory(8, { lastUsedAt: '2026-06-09T08:08:00.000Z' }),
      makeMemory(7, { lastUsedAt: '2026-06-09T08:07:00.000Z' }),
      makeMemory(6, { lastUsedAt: '2026-06-09T08:06:00.000Z' }),
      makeMemory(5, { lastUsedAt: '2026-06-09T08:05:00.000Z' }),
      makeMemory(4, { lastUsedAt: '2026-06-09T08:04:00.000Z' }),
      makeMemory(3, { lastUsedAt: '2026-06-09T08:03:00.000Z' }),
      makeMemory(2, { lastUsedAt: '2026-06-09T08:02:00.000Z' }),
    ]
    const unsortedEvents: HerDayEvent[] = [
      makeDayEvent(9),
      makeDayEvent(0),
      makeDayEvent(8),
      makeDayEvent(1),
      makeDayEvent(7),
      makeDayEvent(2),
      makeDayEvent(6),
      makeDayEvent(3),
      makeDayEvent(5),
      makeDayEvent(4),
    ]

    const built = builder.buildReplyMessages(unsortedMessages, relationship, {
      now: '2026-06-09T09:00:00.000Z',
      memories: unsortedMemories,
      dayEvents: unsortedEvents,
    })

    const localContext = JSON.parse(built[1]?.content ?? '{}')
    expect(built.slice(2).map((message) => message.content)).toEqual(
      Array.from({ length: 16 }, (_, index) => `message ${index + 4}`),
    )
    expect(localContext.memories.map((memory: { id: string }) => memory.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => `mem_${index + 2}`),
    )
    expect(localContext.dayEvents.map((event: { id: string }) => event.id)).toEqual(
      Array.from({ length: 8 }, (_, index) => `event_${index + 2}`),
    )
  })

  it('selects recent day-planning context by timestamps when storage returns unsorted lists', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const unsortedMemories = [
      makeMemory(13),
      makeMemory(0),
      makeMemory(12),
      makeMemory(1),
      makeMemory(11),
      makeMemory(10),
      makeMemory(9),
      makeMemory(8),
      makeMemory(7),
      makeMemory(6),
      makeMemory(5),
      makeMemory(4),
      makeMemory(3),
      makeMemory(2),
    ]
    const unsortedMessages = [
      makeMessage(13),
      makeMessage(0),
      makeMessage(12),
      makeMessage(1),
      makeMessage(11),
      makeMessage(10),
      makeMessage(9),
      makeMessage(8),
      makeMessage(7),
      makeMessage(6),
      makeMessage(5),
      makeMessage(4),
      makeMessage(3),
      makeMessage(2),
    ]

    const built = builder.buildDayPlanningMessages(
      relationship,
      '2026-06-09T09:00:00.000Z',
      unsortedMemories,
      unsortedMessages,
    )

    const planningContext = JSON.parse(built[0]?.content ?? '{}')
    expect(planningContext.recentRelationship.memories.map((memory: { id: string }) => memory.id)).toEqual(
      Array.from({ length: 6 }, (_, index) => `mem_${index + 8}`),
    )
    expect(planningContext.recentRelationship.recentMessages.map((message: { id: string }) => message.id)).toEqual(
      Array.from({ length: 4 }, (_, index) => `msg_${index + 10}`),
    )
  })

  it('caps long message text before sending stored history to reply and day-planning prompts', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const longText = `开头-${'很长'.repeat(800)}`
    const messages: Message[] = [
      {
        id: 'msg_long_user',
        role: 'user',
        source: 'chat',
        text: longText,
        createdAt: '2026-06-09T08:00:00.000Z',
      },
    ]

    const replyContext = builder.buildReplyMessages(messages, relationship)
    const dayPlanningContext = JSON.parse(
      builder.buildDayPlanningMessages(
        relationship,
        '2026-06-09T09:00:00.000Z',
        [],
        messages,
      )[0]?.content ?? '{}',
    )

    expect(replyContext[2]?.content).toHaveLength(1000)
    expect(replyContext[2]?.content.startsWith('开头-')).toBe(true)
    expect(dayPlanningContext.recentRelationship.recentMessages[0].text).toHaveLength(360)
    expect(dayPlanningContext.recentRelationship.recentMessages[0].text.startsWith('开头-')).toBe(true)
  })

  it('caps legacy memory and day-event fields before sending local context to prompts', () => {
    const builder = new ContextBuilder()
    const relationship = createDefaultRelationshipState('2026-06-09T08:00:00.000Z')
    const legacyMemory: Memory = {
      id: 'mem_legacy',
      kind: 'fact',
      summary: `记忆-${'很长'.repeat(300)}`,
      evidenceMessageIds: Array.from({ length: 20 }, (_, index) => `msg_evidence_${index}`),
      confidence: 0.7,
      createdAt: '2026-06-09T08:00:00.000Z',
    }
    const legacyEvent: HerDayEvent = {
      id: 'event_legacy',
      title: `标题-${'很长'.repeat(80)}`,
      summary: `事件-${'很长'.repeat(300)}`,
      timeWindow: {
        start: '2026-06-09T16:30:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: Array.from({ length: 20 }, (_, index) => `tag_${index}`),
      contactDesire: 0.5,
      interruptionRisk: 0.2,
      memoryAnchors: Array.from({ length: 20 }, (_, index) => `mem_anchor_${index}`),
      mediaIntents: [],
      status: 'active',
    }

    const replyContext = JSON.parse(
      builder.buildReplyMessages([], relationship, {
        memories: [legacyMemory],
        dayEvents: [legacyEvent],
      })[1]?.content ?? '{}',
    )
    const dayPlanningContext = JSON.parse(
      builder.buildDayPlanningMessages(
        relationship,
        '2026-06-09T09:00:00.000Z',
        [legacyMemory],
        [],
      )[0]?.content ?? '{}',
    )

    expect(replyContext.memories[0].summary).toHaveLength(240)
    expect(replyContext.memories[0].summary.startsWith('记忆-')).toBe(true)
    expect(replyContext.memories[0].evidenceMessageIds).toEqual(
      Array.from({ length: 6 }, (_, index) => `msg_evidence_${index}`),
    )
    expect(replyContext.dayEvents[0].title).toHaveLength(80)
    expect(replyContext.dayEvents[0].summary).toHaveLength(280)
    expect(replyContext.dayEvents[0].tags).toEqual(Array.from({ length: 6 }, (_, index) => `tag_${index}`))
    expect(replyContext.dayEvents[0].memoryAnchors).toEqual(
      Array.from({ length: 6 }, (_, index) => `mem_anchor_${index}`),
    )
    expect(dayPlanningContext.recentRelationship.memories[0].summary).toHaveLength(160)
    expect(dayPlanningContext.recentRelationship.memories[0].evidenceMessageIds).toEqual(
      Array.from({ length: 6 }, (_, index) => `msg_evidence_${index}`),
    )
  })
})

function makeMessage(index: number): Message {
  return {
    id: `msg_${index}`,
    role: index % 2 === 0 ? 'user' : 'heroine',
    source: 'chat',
    text: `message ${index}`,
    createdAt: `2026-06-09T08:${String(index).padStart(2, '0')}:00.000Z`,
  }
}

function makeMemory(index: number, overrides: Partial<Memory> = {}): Memory {
  return {
    id: `mem_${index}`,
    kind: 'fact',
    summary: `memory ${index}`,
    evidenceMessageIds: [`msg_${index}`],
    confidence: 0.7,
    createdAt: `2026-06-09T08:${String(index).padStart(2, '0')}:00.000Z`,
    ...overrides,
  }
}

function makeDayEvent(index: number): HerDayEvent {
  return {
    id: `event_${index}`,
    title: `事件 ${index}`,
    summary: `她今天的事件 ${index}`,
    timeWindow: {
      start: `2026-06-09T${String(index).padStart(2, '0')}:00:00.000Z`,
      end: `2026-06-09T${String(index + 1).padStart(2, '0')}:00:00.000Z`,
    },
    mood: 'gentle',
    tags: [],
    contactDesire: 0.5,
    interruptionRisk: 0.2,
    memoryAnchors: [],
    mediaIntents: [],
    status: 'active',
  }
}
