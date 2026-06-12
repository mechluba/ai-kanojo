import { describe, expect, it } from 'vitest'

import { InMemoryStorageAdapter } from '../../src/storage/InMemoryStorageAdapter'
import { createDefaultRelationshipState } from '../../src/domain/types'

describe('InMemoryStorageAdapter', () => {
  it('persists messages, memories, relationship state, user profile, schedules, story arcs, environment signals, character lore candidates, day events, candidates, sessions, feed posts, presentations, prompt logs, proactive decision logs, and action decision logs', async () => {
    const storage = new InMemoryStorageAdapter()

    await storage.messages.save({
      id: 'msg_user_1',
      role: 'user',
      source: 'chat',
      text: '今天有点累',
      createdAt: '2026-06-09T08:00:00.000Z',
    })
    await storage.memories.save({
      id: 'mem_1',
      kind: 'habit',
      summary: '用户最近晚上容易累',
      evidenceMessageIds: ['msg_user_1'],
      confidence: 0.74,
      createdAt: '2026-06-09T08:00:01.000Z',
    })
    await storage.relationship.save(createDefaultRelationshipState('2026-06-09T08:00:02.000Z'))
    await storage.userProfiles.save({
      id: 'user_profile_main',
      summary: '用户在重要节点前容易紧张。',
      interests: ['AI 产品'],
      sensitivities: ['被催促'],
      informationPreferences: ['科技新闻'],
      updatedAt: '2026-06-09T08:00:02.000Z',
    })
    await storage.userScheduleItems.save({
      id: 'user_schedule_interview',
      title: '明天面试',
      summary: '用户明天上午有面试。',
      timeWindow: {
        start: '2026-06-10T09:30:00.000Z',
        end: '2026-06-10T10:30:00.000Z',
      },
      kind: 'interview',
      importance: 0.9,
      interruptionRisk: 0.8,
      status: 'planned',
      memoryAnchors: ['mem_1'],
    })
    await storage.storyArcs.save({
      id: 'story_origin_family',
      title: '原生家庭深聊',
      summary: '关系足够后才允许触发。',
      status: 'locked',
      requiredStage: 'close',
      triggerTags: ['family'],
      relatedBiographyIds: ['nagisa_019_discovering_old_guilt'],
      discussedMemoryIds: [],
      updatedAt: '2026-06-09T08:00:02.000Z',
    })
    await storage.environmentSignals.save({
      id: 'env_rain_tomorrow',
      kind: 'weather',
      title: '明天小雨',
      summary: '明天上午可能下雨。',
      startsAt: '2026-06-10T07:00:00.000Z',
      relevance: 0.8,
      tags: ['rain'],
    })
    await storage.characterLoreCandidates.save({
      id: 'lore_1',
      summary: '她小时候错过过幼儿园的合唱练习，所以会记得迟到带来的局促感。',
      originalReplyText: '我小时候也有过类似的感觉。',
      relatedBiographyIds: ['nagisa_004_kindergarten_group_games'],
      contextIds: ['nagisa_004_kindergarten_group_games'],
      confidence: 0.68,
      status: 'candidate',
      createdAt: '2026-06-09T08:00:02.000Z',
      updatedAt: '2026-06-09T08:00:02.000Z',
    })
    await storage.herDayEvents.save({
      id: 'event_1',
      title: '傍晚散步',
      summary: '她傍晚想出去走走，也许会想起用户最近说累。',
      timeWindow: {
        start: '2026-06-09T17:00:00.000Z',
        end: '2026-06-09T18:00:00.000Z',
      },
      mood: 'gentle',
      tags: ['walk', 'care'],
      contactDesire: 0.82,
      interruptionRisk: 0.25,
      memoryAnchors: ['mem_1'],
      mediaIntents: [{ kind: 'note', description: '路边看到的夕阳颜色' }],
      status: 'planned',
    })
    await storage.heroineLifeStates.save({
      id: 'life_state_current',
      currentActivity: '傍晚散步',
      location: 'outside',
      mood: 'gentle',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_1',
      contextIds: ['event_1', 'mem_1'],
      mediaIntents: [{ kind: 'note', description: '路边看到的夕阳颜色' }],
      enteredAt: '2026-06-09T17:00:00.000Z',
      updatedAt: '2026-06-09T17:10:00.000Z',
      transitionReason: 'day_event_started',
      origin: 'ai_generated',
    })
    await storage.heroineLifeStateHistory.save({
      id: 'life_state_history_1',
      currentActivity: '傍晚散步',
      location: 'outside',
      mood: 'gentle',
      energy: 'normal',
      bodyState: 'okay',
      availability: 'available',
      activeEventId: 'event_1',
      contextIds: ['event_1', 'mem_1'],
      mediaIntents: [{ kind: 'note', description: '路边看到的夕阳颜色' }],
      enteredAt: '2026-06-09T17:00:00.000Z',
      updatedAt: '2026-06-09T17:10:00.000Z',
      transitionReason: 'day_event_started',
      origin: 'ai_generated',
    })
    await storage.touchReactionDecks.save({
      id: 'touch_deck_1',
      basedOnLifeStateId: 'life_state_current',
      basedOnRelationshipStage: 'friend',
      validFrom: '2026-06-09T17:00:00.000Z',
      validUntil: '2026-06-09T18:00:00.000Z',
      scene: 'outside',
      hotspots: [{
        id: 'hand',
        label: '轻点她的手边',
        target: 'body',
        minRelationshipStage: 'friend',
        enabled: true,
        contextIds: ['life_state_current'],
      }],
      reactions: [{
        id: 'touch_reaction_1',
        hotspotId: 'hand',
        gesture: 'tap',
        minRelationshipStage: 'friend',
        outcome: 'accept',
        responseText: '她轻轻停了一下。',
        expression: 'shy',
        motionHint: 'shy_talk',
        voiceStyle: 'soft',
        hapticPattern: 'light_tick',
        relationshipDeltaSuggestion: { trust: 1 },
        cooldownMs: 30000,
        contextIds: ['life_state_current'],
      }],
      createdAt: '2026-06-09T17:00:00.000Z',
      origin: 'runtime_chat',
    })
    await storage.touchInputLogs.save({
      id: 'touch_log_1',
      deckId: 'touch_deck_1',
      hotspotId: 'hand',
      gesture: 'tap',
      outcome: 'accept',
      reason: '关系阶段允许轻触手边。',
      relationshipStage: 'friend',
      lifeStateId: 'life_state_current',
      reactionPlanId: 'touch_reaction_1',
      hapticPattern: 'light_tick',
      createdAt: '2026-06-09T17:01:00.000Z',
      origin: 'runtime_chat',
    })
    await storage.proactiveCandidates.save({
      id: 'candidate_1',
      eventId: 'event_1',
      score: 0.77,
      reason: '事件联系欲望较高且打扰风险低',
      risk: 0.25,
      status: 'candidate',
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.proactiveSessions.save({
      id: 'session_1',
      candidateId: 'candidate_1',
      eventId: 'event_1',
      openingMessages: [],
      choices: [{ id: 'choice_1', label: '陪她聊聊', intent: 'warm_reply' }],
      media: [{ kind: 'text', description: '一小段散步笔记' }],
      expressionHints: ['smile'],
      voiceStyleHints: ['soft'],
      createdAt: '2026-06-09T16:56:00.000Z',
    })
    await storage.feedPosts.save({
      id: 'feed_1',
      eventId: 'event_1',
      text: '晚风刚刚好。',
      media: [],
      liked: false,
      createdAt: '2026-06-09T18:10:00.000Z',
    })
    await storage.replyPresentations.save({
      id: 'presentation_1',
      messageId: 'msg_user_1',
      text: '那今天就别太勉强自己。',
      voice: { provider: 'null', status: 'skipped' },
      live2d: {
        expression: 'concerned',
        enterMotion: 'concern_in',
        speakingMotion: 'soft_talk',
        exitMotion: 'idle',
      },
    })
    await storage.promptLogs.save({
      id: 'prompt_1',
      kind: 'reply',
      request: { messages: 1 },
      response: { text: '那今天就别太勉强自己。' },
      status: 'ok',
      startedAt: '2026-06-09T08:00:03.000Z',
      finishedAt: '2026-06-09T08:00:04.000Z',
    })
    await storage.proactiveDecisionLogs.save({
      id: 'decision_1',
      reason: 'candidate_ready',
      candidateIds: ['candidate_1'],
      bestCandidateId: 'candidate_1',
      diagnostics: {
        reason: 'candidate_ready',
        summary: 'candidate ready for proactive contact',
        eventCount: 1,
        eligibleEventCount: 1,
        quietHoursBlocked: false,
        recentCandidateCount: 0,
        recentIgnoredCount: 0,
        candidateEvaluations: [],
      },
      createdAt: '2026-06-09T16:55:00.000Z',
    })
    await storage.actionDecisionLogs.save({
      id: 'action_decision_1',
      phase: 'proactive_tick',
      action: 'show_proactive_teaser',
      toolName: 'show_proactive_teaser',
      reason: 'candidate ready for proactive contact',
      targetIds: ['candidate_1', 'event_1'],
      arguments: { candidateId: 'candidate_1' },
      factors: [
        {
          factorId: 'proactive_reason',
          label: '主动判断结果',
          value: 'candidate_ready',
          reason: 'candidate ready for proactive contact',
          outcome: 'pass',
        },
      ],
      createdAt: '2026-06-09T16:55:00.000Z',
    })

    expect(await storage.messages.list()).toHaveLength(1)
    expect(await storage.memories.list()).toHaveLength(1)
    expect(await storage.relationship.get()).toMatchObject({ stage: 'stranger' })
    expect(await storage.userProfiles.list()).toMatchObject([{ id: 'user_profile_main' }])
    expect(await storage.userScheduleItems.list()).toMatchObject([{ id: 'user_schedule_interview' }])
    expect(await storage.storyArcs.list()).toMatchObject([{ id: 'story_origin_family' }])
    expect(await storage.environmentSignals.list()).toMatchObject([{ id: 'env_rain_tomorrow' }])
    expect(await storage.characterLoreCandidates.list()).toMatchObject([{ id: 'lore_1', status: 'candidate' }])
    expect(await storage.heroineLifeStates.list()).toMatchObject([{ id: 'life_state_current', currentActivity: '傍晚散步' }])
    expect(await storage.heroineLifeStateHistory.list()).toMatchObject([{ id: 'life_state_history_1', currentActivity: '傍晚散步' }])
    expect(await storage.touchReactionDecks.list()).toMatchObject([{ id: 'touch_deck_1', scene: 'outside' }])
    expect(await storage.touchInputLogs.list()).toMatchObject([{ id: 'touch_log_1', outcome: 'accept' }])
    expect(await storage.herDayEvents.list()).toHaveLength(1)
    expect(await storage.proactiveCandidates.list()).toHaveLength(1)
    expect(await storage.proactiveSessions.list()).toHaveLength(1)
    expect(await storage.feedPosts.list()).toHaveLength(1)
    expect(await storage.replyPresentations.list()).toHaveLength(1)
    expect(await storage.promptLogs.list()).toHaveLength(1)
    expect(await storage.proactiveDecisionLogs.list()).toHaveLength(1)
    expect(await storage.actionDecisionLogs.list()).toMatchObject([
      { id: 'action_decision_1', action: 'show_proactive_teaser', toolName: 'show_proactive_teaser' },
    ])
  })
})
